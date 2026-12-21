# Basic auth is defined once, on the web route, and reused by the API route so one login covers both.
module "web_ingress" {
  source = "git::https://github.com/jdc-projects/homelab.git//iac/modules/ingress?ref=13b89cd0261a4c4a694757f3cf68da3220e6d64d"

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
  source = "git::https://github.com/jdc-projects/homelab.git//iac/modules/ingress?ref=13b89cd0261a4c4a694757f3cf68da3220e6d64d"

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

# The module renamed these to their _v1 types, between which the provider cannot move state: forget
# the old entries and import the same objects under the new types, so nothing is recreated.
removed {
  from = module.web_ingress.kubernetes_service.internal

  lifecycle {
    destroy = false
  }
}

removed {
  from = module.api_ingress.kubernetes_service.internal

  lifecycle {
    destroy = false
  }
}

removed {
  from = module.web_ingress.kubernetes_secret.auth_basic

  lifecycle {
    destroy = false
  }
}

import {
  to = module.web_ingress.kubernetes_service_v1.internal[0]
  id = "${local.name}/${local.app_names["web"]}-internal"
}

import {
  to = module.api_ingress.kubernetes_service_v1.internal[0]
  id = "${local.name}/${local.app_names["api"]}-internal"
}

import {
  to = module.web_ingress.kubernetes_secret_v1.auth_basic[0]
  id = "${local.name}/${local.app_names["web"]}-basic-auth"
}
