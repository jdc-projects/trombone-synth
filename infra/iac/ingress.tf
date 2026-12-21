# Basic auth is defined once, on the web route, and reused by the API route so one login covers both.
module "web_ingress" {
  source = "git::https://github.com/jdc-projects/homelab.git//iac/modules/ingress?ref=b84f0b2b0a70be71b9b3f50a0bf5dfb14aa3a2e9"

  name        = local.app_names["web"]
  namespace   = local.namespace
  domain      = local.domain
  path        = trimprefix(local.routes["web"].pathPrefix, "/")
  priority    = local.routes["web"].priority
  target_port = local.apps["web"].port
  selector    = { app = local.app_names["web"] }

  do_enable_geoblock = false

  auth_mode        = "basic-auth"
  auth_basic_users = { (var.basic_auth_username) = var.basic_auth_password }
  auth_basic_realm = "Trombone Synth"

  homepage = {
    name        = "Trombone Synth"
    group       = "Apps"
    description = "MIDI in, trombone audio out"
    icon        = "mdi-trumpet"
    # The app's own pods: the finished pods of the migration and pool jobs would show it as partial.
    pod_selector = "app in (${local.app_names["web"]},${local.app_names["api"]})"
  }

  kubeconfig_path = var.kubeconfig_path
}

module "api_ingress" {
  source = "git::https://github.com/jdc-projects/homelab.git//iac/modules/ingress?ref=b84f0b2b0a70be71b9b3f50a0bf5dfb14aa3a2e9"

  name        = local.app_names["api"]
  namespace   = local.namespace
  domain      = local.domain
  path        = trimprefix(local.routes["api"].pathPrefix, "/")
  priority    = local.routes["api"].priority
  target_port = local.apps["api"].port
  selector    = { app = local.app_names["api"] }

  do_enable_geoblock = false

  extra_middlewares = [{
    name      = module.web_ingress.auth_basic_middleware_name
    namespace = module.web_ingress.auth_basic_middleware_namespace
  }]

  # Part of the web app's host, not a page of its own.
  homepage = null

  kubeconfig_path = var.kubeconfig_path
}
