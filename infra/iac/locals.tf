locals {
  name = "trombone-synth"
  # Each inference worker's vCPUs, and PyTorch's threads to match.
  worker_vcpus = 4
  domain       = "${local.name}.${var.server_base_domain}"
  routes       = { for route in jsondecode(file("${path.module}/../routing/routes.json")) : route.name => route }

  apps = {
    web = {
      image         = var.web_image
      port          = 3000
      health_path   = "/"
      writable      = ["/tmp", "/repo/apps/web/.next/cache"]
      sentry_target = "javascript-nextjs"
      secret_env    = {}
      env           = {}
    }
    api = {
      image         = var.api_image
      port          = 3001
      health_path   = "/api/v1/health"
      writable      = ["/tmp"]
      sentry_target = "node-nestjs"
      # Environment variable to key of the runpod secret.
      # checkov:skip=CKV_SECRET_6:names a key of the Kubernetes secret, not a secret
      secret_env = { RUNPOD_RUNTIME_API_KEY = "runtime-api-key" }
      env        = { RUNPOD_ENDPOINT_URL = "https://api.runpod.ai/v2/${runpod_serverless_endpoint.worker.id}" }
    }
  }

  # Resource names also used as selectors and Prometheus job names.
  app_names = { for app in keys(local.apps) : app => "${local.name}-${app}" }
  namespace = kubernetes_namespace_v1.app.metadata[0].name
}
