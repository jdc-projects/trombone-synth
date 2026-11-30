resource "kubernetes_namespace_v1" "app" {
  metadata {
    name = local.name
  }
}

resource "kubernetes_secret_v1" "registry" {
  metadata {
    name      = "ghcr"
    namespace = local.namespace
  }

  type = "kubernetes.io/dockerconfigjson"

  data = {
    ".dockerconfigjson" = jsonencode({
      auths = {
        "ghcr.io" = {
          auth = base64encode("token:${var.ghcr_pull_token}")
        }
      }
    })
  }
}

resource "kubernetes_secret_v1" "runpod" {
  metadata {
    name      = "runpod"
    namespace = local.namespace
  }

  data = {
    "runtime-api-key" = var.runpod_runtime_api_key
  }
}
