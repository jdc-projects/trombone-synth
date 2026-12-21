# Postgres for the listening test's vote totals, from the homelab's shared module: a CloudNativePG
# cluster on a backed-up volume, its own resource left out of Velero, and a pod monitor.
# CloudNativePG generates the credentials; the API and the migration job read them from its secret,
# so they never pass through OpenTofu or the repository.
locals {
  # A local, not the module's output, so the network policy and alerts never wait on the cluster.
  database_name = "${local.name}-db"
}

module "database" {
  source = "git::https://github.com/jdc-projects/homelab.git//iac/modules/postgres?ref=b84f0b2b0a70be71b9b3f50a0bf5dfb14aa3a2e9"

  namespace = local.namespace
  name      = local.database_name
  database  = "trombone_synth"
  # Pinned in infra/images/pinned.dockerfile, where Dependabot keeps it current.
  image = regex("(?m)^FROM (\\S+) AS database$", file("${path.module}/../images/pinned.dockerfile"))[0]

  do_generate_credentials = false

  parameters = {
    shared_buffers = "128MB"
  }

  # Totals only: a row per pair of sources per passage.
  size = "1Gi"

  resources = {
    requests = { cpu = "50m", memory = "256Mi" }
    # Far above the average use: the limit is enforced every 100 ms, and the instance manager and
    # Postgres's processes burst together for a few milliseconds. 500m throttled 5-7% of periods.
    limits = { cpu = "2", memory = "512Mi" }
  }
}

moved {
  from = kubernetes_manifest.database
  to   = module.database.kubernetes_manifest.cluster
}

# Applies the API image's migrations before the API that expects them is rolled out. A new image
# gives the job a new name, so each runs once; a failed migration fails the deploy and leaves the
# running API alone.
resource "kubernetes_job_v1" "migrate" {
  # The image arrives as a variable, which Checkov cannot follow; variable validation requires a digest.
  # checkov:skip=CKV_K8S_43:digest enforced by variable validation
  # checkov:skip=CKV_K8S_14:digest enforced by variable validation

  depends_on = [module.database]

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
                name = module.database.credentials_secret_name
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
