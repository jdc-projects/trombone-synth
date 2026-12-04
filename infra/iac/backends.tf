# Valkey holds render jobs and the limits on them, shared by every API replica; RustFS keeps
# finished renders. Both serve the API alone, and both are pinned once, in the local stack's
# compose file, so the cluster runs what development and the tests run.

resource "random_password" "valkey" {
  length  = 32
  special = false
}

resource "random_password" "storage_access_key" {
  length  = 20
  special = false
}

resource "random_password" "storage_secret_key" {
  length  = 40
  special = false
}

resource "kubernetes_secret_v1" "backends" {
  metadata {
    name      = "backends"
    namespace = local.namespace
  }

  data = {
    # Valkey reads its password from its configuration, never from its command line.
    "valkey.conf"        = "requirepass ${random_password.valkey.result}\n"
    "valkey-password"    = random_password.valkey.result
    "storage-access-key" = random_password.storage_access_key.result
    "storage-secret-key" = random_password.storage_secret_key.result
  }
}

resource "kubernetes_persistent_volume_claim_v1" "backend" {
  for_each = local.backends

  metadata {
    name      = local.backend_names[each.key]
    namespace = local.namespace
  }

  spec {
    access_modes = ["ReadWriteOnce"]
    # The cluster has no default class. Neither is backed up: both are rebuilt by using the app.
    storage_class_name = each.value.storage_class

    resources {
      requests = { storage = each.value.volume }
    }
  }
}

resource "kubernetes_deployment_v1" "backend" {
  for_each = local.backends

  # Images come from the compose file, which Checkov cannot follow; both are pinned by digest there.
  # checkov:skip=CKV_K8S_43:digest pinned in infra/compose.yaml
  # checkov:skip=CKV_K8S_14:digest pinned in infra/compose.yaml

  metadata {
    name      = local.backend_names[each.key]
    namespace = local.namespace
  }

  spec {
    # One pod owns the volume: the old one stops before the new one starts.
    replicas = 1

    strategy {
      type = "Recreate"
    }

    selector {
      match_labels = { app = local.backend_names[each.key] }
    }

    template {
      metadata {
        labels = { app = local.backend_names[each.key] }
      }

      spec {
        automount_service_account_token = false
        enable_service_links            = false

        security_context {
          run_as_non_root = true
          run_as_user     = each.value.user
          run_as_group    = each.value.group
          fs_group        = each.value.group

          seccomp_profile {
            type = "RuntimeDefault"
          }
        }

        container {
          name              = each.key
          image             = each.value.image
          image_pull_policy = "Always"
          args              = each.value.args

          port {
            name           = each.key
            container_port = each.value.port
          }

          dynamic "env" {
            for_each = each.value.env

            content {
              name  = env.key
              value = env.value
            }
          }

          dynamic "env" {
            for_each = each.value.secret_env

            content {
              name = env.key

              value_from {
                secret_key_ref {
                  name = kubernetes_secret_v1.backends.metadata[0].name
                  key  = env.value
                }
              }
            }
          }

          security_context {
            allow_privilege_escalation = false
            read_only_root_filesystem  = true
            run_as_non_root            = true
            run_as_user                = each.value.user

            capabilities {
              drop = ["ALL"]
            }
          }

          resources {
            requests = { cpu = "20m", memory = "64Mi" }
            limits   = { cpu = "500m", memory = each.value.memory }
          }

          readiness_probe {
            dynamic "http_get" {
              for_each = each.value.health_path == null ? [] : [each.value.health_path]

              content {
                path = http_get.value
                port = each.key
              }
            }

            dynamic "tcp_socket" {
              for_each = each.value.health_path == null ? [each.key] : []

              content {
                port = tcp_socket.value
              }
            }
          }

          liveness_probe {
            dynamic "http_get" {
              for_each = each.value.health_path == null ? [] : [each.value.health_path]

              content {
                path = http_get.value
                port = each.key
              }
            }

            dynamic "tcp_socket" {
              for_each = each.value.health_path == null ? [each.key] : []

              content {
                port = tcp_socket.value
              }
            }

            period_seconds = 30
          }

          volume_mount {
            name       = "data"
            mount_path = "/data"
          }

          dynamic "volume_mount" {
            for_each = each.value.scratch

            content {
              name       = "scratch-${volume_mount.key}"
              mount_path = volume_mount.value
            }
          }

          dynamic "volume_mount" {
            for_each = each.value.config == null ? [] : [each.value.config]

            content {
              name       = "config"
              mount_path = volume_mount.value.path
              sub_path   = volume_mount.value.key
              read_only  = true
            }
          }
        }

        volume {
          name = "data"

          persistent_volume_claim {
            claim_name = kubernetes_persistent_volume_claim_v1.backend[each.key].metadata[0].name
          }
        }

        dynamic "volume" {
          for_each = each.value.scratch

          content {
            name = "scratch-${volume.key}"

            empty_dir {
              size_limit = "64Mi"
            }
          }
        }

        dynamic "volume" {
          for_each = each.value.config == null ? [] : [each.value.config]

          content {
            name = "config"

            secret {
              secret_name = kubernetes_secret_v1.backends.metadata[0].name
            }
          }
        }
      }
    }
  }
}

resource "kubernetes_service_v1" "backend" {
  for_each = local.backends

  metadata {
    name      = local.backend_names[each.key]
    namespace = local.namespace
  }

  spec {
    selector = { app = local.backend_names[each.key] }

    port {
      name        = each.key
      port        = each.value.port
      target_port = each.key
    }
  }
}

# Only the API, and the job that builds the listening test's pool, reach them.
resource "kubernetes_network_policy_v1" "backend" {
  for_each = local.backends

  metadata {
    name      = local.backend_names[each.key]
    namespace = local.namespace
  }

  spec {
    pod_selector {
      match_labels = { app = local.backend_names[each.key] }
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

      ports {
        port     = each.value.port
        protocol = "TCP"
      }
    }
  }
}
