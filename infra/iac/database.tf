# Postgres for the listening test's vote totals, on the homelab's pattern for every app's
# database (iac/*/postgres.tf there): a CloudNativePG cluster on a volume the nightly Velero backup
# snapshots while the cluster is hibernated, its own resource left out of Velero, and a pod
# monitor. CloudNativePG generates the credentials; the API and the migration job read them from
# its secret, so they never pass through OpenTofu or the repository.

locals {
  database_name      = "${local.name}-db"
  database_instances = 2
  # What CloudNativePG generates: <cluster>-app, whose `uri` is the connection string.
  database_secret = "${local.database_name}-app"
}

resource "kubernetes_manifest" "database" {
  manifest = {
    apiVersion = "postgresql.cnpg.io/v1"
    kind       = "Cluster"

    metadata = {
      name      = local.database_name
      namespace = local.namespace

      labels = {
        "velero.io/exclude-from-backup" = "true"
      }

      # The nightly backup turns it on and off again. A deploy wakes the database, as the
      # migration job and the API need it.
      annotations = {
        "cnpg.io/hibernation" = "off"
      }
    }

    spec = {
      # Pinned in infra/images/pinned.dockerfile, where Dependabot keeps it current.
      imageName = regex("(?m)^FROM (\\S+) AS database$", file("${path.module}/../images/pinned.dockerfile"))[0]

      instances = local.database_instances

      monitoring = {
        enablePodMonitor = true
      }

      postgresql = {
        parameters = {
          shared_buffers = "128MB"
        }
      }

      bootstrap = {
        initdb = {
          database = "trombone_synth"
          owner    = "trombone_synth"
        }
      }

      storage = {
        # Backed up: the votes cannot be rebuilt.
        storageClass = "openebs-zfs-localpv-random"
        # Totals only: a row per pair of sources per passage.
        size = "1Gi"

        pvcTemplate = {
          accessModes = ["ReadWriteOnce"]
        }
      }

      # For snapshots taken on demand, such as before a restore (docs/runbooks/database-restore.md).
      backup = {
        volumeSnapshot = {
          className = "openebs-zfs-localpv"
        }
      }

      resources = {
        requests = { cpu = "50m", memory = "256Mi" }
        # Far above the average use: the limit is enforced every 100 ms, and the instance manager and
        # Postgres's processes burst together for a few milliseconds. 500m throttled 5-7% of periods.
        limits = { cpu = "2", memory = "512Mi" }
      }

      primaryUpdateStrategy = "unsupervised"
      primaryUpdateMethod   = "switchover"

      logLevel = "info"
    }
  }

  field_manager {
    force_conflicts = true
  }

  # The nightly backup hibernates the cluster by its annotation, and the operator fills in the rest.
  computed_fields = [
    "metadata.labels",
    "metadata.annotations",
    "spec.postgresql.parameters",
    "spec.monitoring",
  ]

  wait {
    fields = {
      "status.phase"                                       = "Cluster in healthy state"
      "status.readyInstances"                              = local.database_instances
      "status.healthyPVC[${local.database_instances - 1}]" = "*"
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Applies the API image's migrations before the API that expects them is rolled out. A new image
# gives the job a new name, so each runs once; a failed migration fails the deploy and leaves the
# running API alone.
resource "kubernetes_job_v1" "migrate" {
  # The image arrives as a variable, which Checkov cannot follow; variable validation requires a digest.
  # checkov:skip=CKV_K8S_43:digest enforced by variable validation
  # checkov:skip=CKV_K8S_14:digest enforced by variable validation

  depends_on = [kubernetes_manifest.database]

  metadata {
    name      = "${local.name}-migrate-${substr(sha256(var.api_image), 0, 8)}"
    namespace = local.namespace
  }

  wait_for_completion = true

  timeouts {
    create = "10m"
  }

  spec {
    backoff_limit = 3

    template {
      metadata {
        labels = { app = "${local.name}-migrate" }
      }

      spec {
        automount_service_account_token = false
        enable_service_links            = false
        restart_policy                  = "Never"

        image_pull_secrets {
          name = kubernetes_secret_v1.registry.metadata[0].name
        }

        security_context {
          run_as_non_root = true
          run_as_user     = 1000
          run_as_group    = 1000

          seccomp_profile {
            type = "RuntimeDefault"
          }
        }

        container {
          name              = "migrate"
          image             = var.api_image
          image_pull_policy = "Always"
          # `prisma migrate deploy`, from the API's folder, where its config and migrations are.
          command = ["node", "/repo/node_modules/prisma/build/index.js", "migrate", "deploy"]

          env {
            name = "DATABASE_URL"

            value_from {
              secret_key_ref {
                name = local.database_secret
                key  = "uri"
              }
            }
          }

          security_context {
            allow_privilege_escalation = false
            read_only_root_filesystem  = true
            run_as_non_root            = true
            run_as_user                = 1000

            capabilities {
              drop = ["ALL"]
            }
          }

          resources {
            requests = { cpu = "50m", memory = "128Mi" }
            limits   = { cpu = "1", memory = "512Mi" }
          }

          volume_mount {
            name       = "tmp"
            mount_path = "/tmp"
          }
        }

        volume {
          name = "tmp"

          empty_dir {
            size_limit = "64Mi"
          }
        }
      }
    }
  }
}

# Only the API, the listening pool job (which records the renders it keeps), the migration job, the
# cluster's own instances (replication), the operator and Prometheus (the pod monitor's exporter)
# reach the database, or the copy a restore makes.
locals {
  database_clusters = [local.database_name, "${local.database_name}-restore"]
}

resource "kubernetes_network_policy_v1" "database" {
  metadata {
    name      = local.database_name
    namespace = local.namespace
  }

  spec {
    pod_selector {
      match_expressions {
        key      = "cnpg.io/cluster"
        operator = "In"
        values   = local.database_clusters
      }
    }

    policy_types = ["Ingress"]

    ingress {
      from {
        pod_selector {
          match_labels = { app = local.app_names["api"] }
        }
      }
      from {
        pod_selector {
          match_labels = { app = local.listening_pool }
        }
      }
      from {
        pod_selector {
          match_labels = { app = "${local.name}-migrate" }
        }
      }
      from {
        pod_selector {
          match_expressions {
            key      = "cnpg.io/cluster"
            operator = "In"
            values   = local.database_clusters
          }
        }
      }

      ports {
        port     = 5432
        protocol = "TCP"
      }
    }

    # Each instance's liveness probe asks its peers' status endpoints whether it is isolated, and
    # falls back to the API server only when they do not answer. Without this, an API server slow
    # under load fails the primary's liveness and forces a failover.
    ingress {
      from {
        pod_selector {
          match_expressions {
            key      = "cnpg.io/cluster"
            operator = "In"
            values   = local.database_clusters
          }
        }
      }

      ports {
        port     = 8000
        protocol = "TCP"
      }
    }

    ingress {
      from {
        namespace_selector {
          match_labels = { "kubernetes.io/metadata.name" = "cloudnative-pg" }
        }
      }

      ports {
        port     = 5432
        protocol = "TCP"
      }
      ports {
        port     = 8000
        protocol = "TCP"
      }
    }

    ingress {
      from {
        namespace_selector {
          match_labels = { "kubernetes.io/metadata.name" = "prometheus" }
        }
      }

      ports {
        port     = 9187
        protocol = "TCP"
      }
    }
  }
}
