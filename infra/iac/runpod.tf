# The inference endpoint: docs/specs/architecture/inference.md#endpoint-settings.

# Runpod pulls the worker image from the private GitHub registry with this.
resource "runpod_registry" "ghcr" {
  name     = local.name
  username = "token"
  password = var.ghcr_pull_token
}

resource "runpod_serverless_endpoint" "worker" {
  # Runpod names each endpoint's hidden template after it, and the CPU endpoint's outlived it, so
  # the GPU endpoint takes a name of its own. Replacing the endpoint again needs a new name too.
  name          = "${local.name}-gpu-worker"
  endpoint_type = "QUEUE"

  # Set on the endpoint itself: Runpod applies a template once and keeps no link to it, so a new
  # image there would never reach the workers.
  image    = var.worker_image
  registry = runpod_registry.ghcr.id
  disk     = 10
  env = {
    SENTRY_DSN  = data.sentry_key.worker.dsn["public"]
    APP_VERSION = var.release
    # A worker placed without a usable GPU refuses to start rather than render on the CPU.
    TROMBONE_DEVICE = "cuda"
  }

  # docs/decisions/0017-gpu-inference.md: the 16 GB tier, with the 24 GB tier when it has no
  # capacity, on hosts whose driver runs the locked CUDA 13.2 build (as for training).
  gpu_pools        = ["AMPERE_16", "AMPERE_24"]
  gpu_count        = 1
  min_cuda_version = "13.2"

  # Never any active workers; at most two, which bounds spend.
  workers_min  = 0
  workers_max  = 2
  idle_timeout = 30
  # Milliseconds.
  timeout       = 120000
  flashboot     = "FLASHBOOT"
  scaling_type  = "QUEUE_DELAY"
  scaling_value = 4

  lifecycle {
    postcondition {
      condition     = self.workers_min == 0
      error_message = "The endpoint must never have active workers."
    }
  }
}

# Runpod replaces workers gradually, and until it is done the old ones still take requests. The app
# depends on this, so it is not updated to offer what only the new image can render until every
# worker runs it: docs/specs/architecture/inference.md#deploying-a-new-image. The script reads
# RUNPOD_DEPLOY_API_KEY from the environment or .env.
resource "terraform_data" "worker_rollout" {
  triggers_replace = [runpod_serverless_endpoint.worker.id, runpod_serverless_endpoint.worker.image]

  provisioner "local-exec" {
    working_dir = "${path.module}/../.."
    command     = "npm run --silent runpod:rollout -- \"$ENDPOINT\" \"$IMAGE\""
    environment = {
      ENDPOINT = runpod_serverless_endpoint.worker.id
      IMAGE    = runpod_serverless_endpoint.worker.image
    }
  }
}

resource "sentry_project" "worker" {
  organization = local.sentry_organization
  teams        = [sentry_team.app.slug]
  name         = "${local.name}-worker"
  slug         = "${local.name}-worker"
  platform     = "python"
}

data "sentry_key" "worker" {
  organization = local.sentry_organization
  project      = sentry_project.worker.slug
  first        = true
}
