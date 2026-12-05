# Builds the listening test's pool of clips for the deployed models, from the API's image. A new
# API or worker image gives the job a new name, so it runs once for each; it does nothing when the
# pool those models make is already built. The deploy does not wait for it: until the pool is
# there, the listening test says it is not ready. Each failed attempt reports to Sentry, and the
# cluster's KubeJobFailed alert reports a job that fails after its retries.
locals {
  listening_pool = "${local.name}-listening-pool"
  # The API's settings, less the database, which the pool does not use. Not the release: it changes
  # with every commit, and a job's pod template cannot change under the same name.
  listening_pool_env        = merge(local.apps.api.env, { for name, value in local.reporting_env : name => value if name != "APP_VERSION" })
  listening_pool_secret_env = { for name, ref in local.apps.api.secret_env : name => ref if name != "DATABASE_URL" }
}

resource "kubernetes_job_v1" "listening_pool" {
  # The image arrives as a variable, which Checkov cannot follow; variable validation requires a digest.
  # checkov:skip=CKV_K8S_43:digest enforced by variable validation
  # checkov:skip=CKV_K8S_14:digest enforced by variable validation

  # It renders on the endpoint, so only once the workers run the new image, and keeps its renders
  # where the new API looks for them.
  depends_on = [
    terraform_data.worker_rollout,
    kubernetes_deployment_v1.app,
  ]

  metadata {
    name      = "${local.listening_pool}-${substr(sha256("${var.api_image} ${var.worker_image}"), 0, 8)}"
    namespace = local.namespace
    labels    = { app = local.listening_pool }
  }

  wait_for_completion = false

  spec {
    backoff_limit = 2
    # About fifty renders and a few hundred clips; a cold endpoint takes minutes to start.
    active_deadline_seconds = 3600

    template {
      metadata {
        labels = { app = local.listening_pool }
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
          name              = "listening-pool"
          image             = var.api_image
          image_pull_policy = "Always"
          command           = ["node", "--enable-source-maps", "dist/listening/build-main.js"]

          dynamic "env" {
            for_each = local.listening_pool_env

            content {
              name  = env.key
              value = env.value
            }
          }

          dynamic "env" {
            for_each = local.listening_pool_secret_env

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

          # Each tune's renders and every clip are held in memory until they are stored.
          resources {
            requests = { cpu = "250m", memory = "512Mi" }
            limits   = { cpu = "2", memory = "1536Mi" }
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
