# The inference endpoint: docs/specs/architecture/inference.md#endpoint-settings.

# Runpod pulls the worker image from the private GitHub registry with this.
resource "runpod_registry" "ghcr" {
  name     = local.name
  username = "token"
  password = var.ghcr_pull_token
}

resource "runpod_serverless_endpoint" "worker" {
  name          = "${local.name}-worker"
  endpoint_type = "QUEUE"

  # Set on the endpoint itself: Runpod applies a template once and keeps no link to it, so a new
  # image there would never reach the workers.
  image    = var.worker_image
  registry = runpod_registry.ghcr.id
  disk     = 10
  env = {
    SENTRY_DSN  = data.sentry_key.worker.dsn["public"]
    APP_VERSION = var.release
  }

  # CPU until the benchmark settles docs/decisions/0011-inference-hardware.md.
  cpu = [
    { cpu_type_id = "cpu5c", vcpu_count = 4 },
    { cpu_type_id = "cpu3c", vcpu_count = 4 },
  ]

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
