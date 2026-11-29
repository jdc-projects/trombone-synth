# Basic auth is defined once, on the web route, and reused by the API route so one login covers both.
module "web_ingress" {
  source = "git::https://github.com/jdc-projects/homelab.git//iac/modules/ingress?ref=22a272c04ab6766d488c489ffc6c7369c6e27e8e"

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

  kubeconfig_path = var.kubeconfig_path
}

module "api_ingress" {
  source = "git::https://github.com/jdc-projects/homelab.git//iac/modules/ingress?ref=22a272c04ab6766d488c489ffc6c7369c6e27e8e"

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

  kubeconfig_path = var.kubeconfig_path
}
