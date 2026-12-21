locals {
  name   = "trombone-synth"
  domain = "${local.name}.${var.server_base_domain}"
  routes = { for route in jsondecode(file("${path.module}/../routing/routes.json")) : route.name => route }

  apps = {
    web = {
      image       = var.web_image
      replicas    = 1
      port        = 3000
      health_path = "/health"
      writable    = ["/tmp", "/repo/apps/web/.next/cache"]
      secret_env  = {}
      env         = {}
    }
    api = {
      image = var.api_image
      # Its state is in Valkey (valkey.tf), RustFS (backends.tf) and Postgres (database.tf), so more than one
      # can serve.
      replicas    = 2
      port        = 3001
      health_path = "/api/v1/health"
      writable    = ["/tmp"]
      # Environment variable to the secret and key it is read from.
      # checkov:skip=CKV_SECRET_6:names keys of Kubernetes secrets, not secrets
      secret_env = {
        RUNPOD_RUNTIME_API_KEY = { secret = kubernetes_secret_v1.runpod.metadata[0].name, key = "runtime-api-key" }
        VALKEY_PASSWORD        = { secret = module.valkey.credentials_secret_name, key = module.valkey.credentials_secret_key }
        STORAGE_ACCESS_KEY     = { secret = kubernetes_secret_v1.backends.metadata[0].name, key = "storage-access-key" }
        STORAGE_SECRET_KEY     = { secret = kubernetes_secret_v1.backends.metadata[0].name, key = "storage-secret-key" }
        DATABASE_URL           = { secret = module.database.credentials_secret_name, key = "uri" }
      }
      env = {
        RUNPOD_ENDPOINT_URL = "https://api.runpod.ai/v2/${runpod_serverless_endpoint.worker.id}"
        # Part of a kept render's name, so a new worker never serves an old one's audio.
        WORKER_IMAGE = var.worker_image
        VALKEY_URL   = "redis://${module.valkey.host}:6379"
        STORAGE_URL  = "http://${local.backend_names["storage"]}:${local.backends["storage"].port}"
      }
    }
  }

  # The images the local stack runs, pinned by digest there.
  compose = yamldecode(file("${path.module}/../compose.yaml"))

  backends = {
    storage = {
      image       = local.compose.services.storage.image
      args        = []
      port        = 9000
      health_path = "/health"
      user        = 10001
      group       = 10001
      memory      = "512Mi"
      # The cap on what renders and the listening test's clips keep: years of renders.
      volume = "10Gi"
      # Whole files of a few hundred kilobytes, as the homelab's Sentry RustFS keeps.
      storage_class = "openebs-zfs-localpv-bulk-no-backup"
      scratch       = ["/tmp", "/logs"]
      config        = null
      env           = { RUSTFS_CONSOLE_ENABLE = "false" }
      # Environment variable to key of the backends secret.
      secret_env = {
        RUSTFS_ACCESS_KEY = "storage-access-key"
        # checkov:skip=CKV_SECRET_6:names a key of the Kubernetes secret, not a secret
        RUSTFS_SECRET_KEY = "storage-secret-key"
      }
    }
  }

  # Resource names also used as selectors and Prometheus job names.
  app_names     = { for app in keys(local.apps) : app => "${local.name}-${app}" }
  backend_names = { for backend in keys(local.backends) : backend => "${local.name}-${backend}" }
  namespace     = kubernetes_namespace_v1.app.metadata[0].name
}
