# The inference endpoint: docs/specs/architecture/inference.md#endpoint-settings.

# Names the credential below. As the endpoint is created before the old one is deleted, so is what it
# depends on, and a new token means a new credential, which must not share the old one's name.
resource "random_id" "registry" {
  byte_length = 3
  keepers     = { token = sha256(var.ghcr_pull_token) }

  lifecycle {
    create_before_destroy = true
  }
}

# Runpod pulls the worker image from the private GitHub registry with this.
resource "runpod_registry" "ghcr" {
  name     = "${local.name}-${random_id.registry.hex}"
  username = "token"
  password = var.ghcr_pull_token
}

# Names an endpoint. Two may run the same image while one replaces the other, when a deploy that
# failed is followed by one of the image before it.
resource "random_id" "worker" {
  byte_length = 3
  keepers     = { image = var.worker_image }

  lifecycle {
    create_before_destroy = true
  }
}

# Each worker image has its own endpoint, as Runpod can stop part way through replacing an endpoint's
# workers: docs/decisions/0025-endpoint-per-image.md. OpenTofu creates the new one, checks it, moves
# the app to it and only then deletes the old one, on a later apply if this one fails before that.
resource "runpod_serverless_endpoint" "worker" {
  # Runpod names each endpoint's hidden template after it, and one can outlive its endpoint, so no
  # name is used twice.
  name          = "${local.name}-worker-${random_id.worker.hex}"
  endpoint_type = "QUEUE"

  # Set on the endpoint itself: Runpod applies a template once and keeps no link to it, so a new
  # image there would never reach the workers.
  image    = var.worker_image
  registry = runpod_registry.ghcr.id
  disk     = 10
  # Not the collector's address: it is inside the cluster, which the worker cannot reach. Its release
  # is its image, not the commit: any change here replaces every worker, so nothing here may change
  # with each commit.
  env = merge({ for name, value in local.reporting_env : name => value if name != "OTEL_EXPORTER_OTLP_ENDPOINT" }, {
    APP_VERSION = "worker@${substr(split("@sha256:", var.worker_image)[1], 0, 12)}"
    # A worker placed without a usable GPU refuses to start rather than render on the CPU.
    TROMBONE_DEVICE = "cuda"
  })

  # docs/decisions/0017-gpu-inference.md: the 16 GB tier, with the 24 GB tier when it has no
  # capacity, on hosts whose driver runs the locked CUDA 13.2 build (as for training).
  gpu_pools        = ["AMPERE_16", "AMPERE_24"]
  gpu_count        = 1
  min_cuda_version = "13.2"

  # Never any active workers; at most two, which bounds spend (four while a deploy replaces it).
  workers_min  = 0
  workers_max  = 2
  idle_timeout = 30
  # Milliseconds.
  timeout       = 120000
  flashboot     = "FLASHBOOT"
  scaling_type  = "QUEUE_DELAY"
  scaling_value = 4

  lifecycle {
    create_before_destroy = true
    replace_triggered_by  = [random_id.worker]

    postcondition {
      condition     = self.workers_min == 0
      error_message = "The endpoint must never have active workers."
    }
  }
}

# The app moves to a new endpoint only once it has rendered with every deployed model:
# docs/specs/architecture/inference.md#deploying-a-new-image. Both scripts read
# RUNPOD_DEPLOY_API_KEY and RUNPOD_RUNTIME_API_KEY from the environment or .env.
resource "terraform_data" "worker_check" {
  triggers_replace = [runpod_serverless_endpoint.worker.id]

  provisioner "local-exec" {
    working_dir = "${path.module}/../.."
    command     = "npm run --silent runpod:endpoint -- check \"$ENDPOINT\""
    environment = { ENDPOINT = runpod_serverless_endpoint.worker.id }
  }
}

# The API as the cluster runs it. A rollout that failed leaves old replicas on the old endpoint, and
# the provider does not wait for it again when the same release is deployed again, so the old
# endpoint is kept until this finds every replica updated.
data "kubernetes_resource" "api" {
  api_version = "apps/v1"
  kind        = "Deployment"
  depends_on  = [kubernetes_deployment_v1.app]

  metadata {
    name      = local.app_names["api"]
    namespace = local.namespace
  }

  lifecycle {
    postcondition {
      condition = (
        try(self.object.status.observedGeneration, 0) >= self.object.metadata.generation &&
        try(self.object.status.updatedReplicas, 0) == self.object.spec.replicas &&
        try(self.object.status.availableReplicas, 0) == self.object.spec.replicas &&
        try(self.object.status.replicas, 0) == self.object.spec.replicas
      )
      error_message = "The API's rollout is not complete, so old replicas may still use the old worker endpoint."
    }
  }
}

# Deleting an endpoint cancels its jobs. OpenTofu deletes the old one only after everything that
# depends on the new one, so this holds it back until the old one's renders are done.
resource "terraform_data" "worker_drain" {
  triggers_replace = [runpod_serverless_endpoint.worker.id]
  depends_on       = [data.kubernetes_resource.api, kubernetes_job_v1.listening_pool]

  provisioner "local-exec" {
    working_dir = "${path.module}/../.."
    command     = "npm run --silent runpod:endpoint -- drain \"$ENDPOINT\" \"$PREFIX\""
    environment = {
      ENDPOINT = runpod_serverless_endpoint.worker.id
      PREFIX   = "${local.name}-"
    }
  }
}
