provider "kubernetes" {
  config_path = var.kubeconfig_path
}

provider "helm" {
  kubernetes = {
    config_path = var.kubeconfig_path
  }
}

# The ingress module needs this provider even though basic auth creates nothing in Keycloak,
# so it is given no credentials and never logs in.
provider "keycloak" {
  url           = "https://keycloak.invalid"
  client_id     = "unused"
  client_secret = "unused"
  initial_login = false
}

# Homelab publishes a Sentry token in its state for apps to create their own projects.
data "terraform_remote_state" "sentry" {
  backend = "kubernetes"

  config = {
    secret_suffix = "sentry"
    namespace     = "tf-state"
    config_path   = var.kubeconfig_path
  }
}

provider "sentry" {
  token    = data.terraform_remote_state.sentry.outputs.sentry_auth_token
  base_url = "https://${data.terraform_remote_state.sentry.outputs.sentry_domain}/api/"
}

provider "runpod" {
  api_key = var.runpod_deploy_api_key
}
