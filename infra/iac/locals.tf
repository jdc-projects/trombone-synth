locals {
  name   = "trombone-synth"
  domain = "${local.name}.${var.server_base_domain}"
  routes = { for route in jsondecode(file("${path.module}/../routing/routes.json")) : route.name => route }

  apps = {
    web = {
      image         = var.web_image
      replicas      = 1
      port          = 3000
      health_path   = "/"
      writable      = ["/tmp", "/repo/apps/web/.next/cache"]
      sentry_target = "javascript-nextjs"
      secret_env    = {}
      env           = {}
    }
    api = {
      image = var.api_image
      # Its state is in Valkey, RustFS (backends.tf) and Postgres (database.tf), so more than one
      # can serve.
      replicas      = 2
      port          = 3001
      health_path   = "/api/v1/health"
      writable      = ["/tmp"]
      sentry_target = "node-nestjs"
      # Environment variable to the secret and key it is read from.
      # checkov:skip=CKV_SECRET_6:names keys of Kubernetes secrets, not secrets
      secret_env = {
        RUNPOD_RUNTIME_API_KEY = { secret = kubernetes_secret_v1.runpod.metadata[0].name, key = "runtime-api-key" }
        VALKEY_PASSWORD        = { secret = kubernetes_secret_v1.backends.metadata[0].name, key = "valkey-password" }
        STORAGE_ACCESS_KEY     = { secret = kubernetes_secret_v1.backends.metadata[0].name, key = "storage-access-key" }
        STORAGE_SECRET_KEY     = { secret = kubernetes_secret_v1.backends.metadata[0].name, key = "storage-secret-key" }
        DATABASE_URL           = { secret = local.database_secret, key = "uri" }
      }
      env = {
        RUNPOD_ENDPOINT_URL = "https://api.runpod.ai/v2/${runpod_serverless_endpoint.worker.id}"
        # Part of a kept render's name, so a new worker never serves an old one's audio.
        WORKER_IMAGE = var.worker_image
        VALKEY_URL   = "redis://${local.backend_names["valkey"]}:${local.backends["valkey"].port}"
        STORAGE_URL  = "http://${local.backend_names["storage"]}:${local.backends["storage"].port}"
      }
    }
  }

  # The images the local stack runs, pinned by digest there.
  compose = yamldecode(file("${path.module}/../compose.yaml"))

  backends = {
    valkey = {
      image = local.compose.services.valkey.image
      # Appending every write to disk keeps render jobs through a restart.
      args        = ["valkey-server", "/etc/valkey/valkey.conf", "--appendonly", "yes", "--dir", "/data"]
      port        = 6379
      health_path = null
      user        = 999
      group       = 1000
      memory      = "256Mi"
      volume      = "1Gi"
      # Small appends to its log.
      storage_class = "openebs-zfs-localpv-random-no-backup"
      scratch       = []
      config        = { path = "/etc/valkey/valkey.conf", key = "valkey.conf" }
      env           = {}
      secret_env    = {}
    }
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
