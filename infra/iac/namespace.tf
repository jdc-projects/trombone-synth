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
