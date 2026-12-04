resource "kubernetes_deployment_v1" "app" {
  for_each = local.apps

  # Images arrive as variables, which Checkov cannot follow; variable validation requires digests.
  # checkov:skip=CKV_K8S_43:digest enforced by variable validation
  # checkov:skip=CKV_K8S_14:digest enforced by variable validation

  # The operator only instruments pods admitted after the Instrumentation exists. The API offers
  # every model the new worker image holds, so it waits for the workers to run that image, and it
  # expects the schema its migrations leave, so it waits for them to be applied.
  depends_on = [
    kubernetes_manifest.instrumentation,
    terraform_data.worker_rollout,
    kubernetes_job_v1.migrate,
  ]

  metadata {
    name      = local.app_names[each.key]
    namespace = local.namespace
  }

  spec {
    replicas = each.value.replicas

    selector {
      match_labels = { app = local.app_names[each.key] }
    }

    template {
      metadata {
        labels = { app = local.app_names[each.key] }

        annotations = {
          "instrumentation.opentelemetry.io/inject-nodejs" = "true"
        }
      }

      spec {
        automount_service_account_token = false
        enable_service_links            = false

        image_pull_secrets {
          name = kubernetes_secret_v1.registry.metadata[0].name
        }

        # The operator's init container inherits the user, so it is set as a number.
        security_context {
          run_as_non_root = true
          run_as_user     = 1000
          run_as_group    = 1000

          seccomp_profile {
            type = "RuntimeDefault"
          }
        }

        container {
          name              = each.key
          image             = each.value.image
          image_pull_policy = "Always"

          port {
            name           = "http"
            container_port = each.value.port
          }

          env {
            name  = "PORT"
            value = tostring(each.value.port)
          }
          env {
            name  = "SENTRY_DSN"
            value = data.sentry_key.app[each.key].dsn["public"]
          }
          env {
            name  = "APP_VERSION"
            value = var.release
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
                  name = env.value.secret
                  key  = env.value.key
                }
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
            requests = { cpu = "50m", memory = "192Mi" }
            limits   = { cpu = "1", memory = "512Mi" }
          }

          startup_probe {
            http_get {
              path = each.value.health_path
              port = "http"
            }
            period_seconds    = 2
            failure_threshold = 60
          }

          readiness_probe {
            http_get {
              path = each.value.health_path
              port = "http"
            }
          }

          liveness_probe {
            http_get {
              path = each.value.health_path
              port = "http"
            }
            period_seconds = 30
          }

          dynamic "volume_mount" {
            for_each = each.value.writable

            content {
              name       = "writable-${volume_mount.key}"
              mount_path = volume_mount.value
            }
          }
        }

        dynamic "volume" {
          for_each = each.value.writable

          content {
            name = "writable-${volume.key}"

            empty_dir {
              size_limit = "256Mi"
            }
          }
        }
      }
    }
  }
}
