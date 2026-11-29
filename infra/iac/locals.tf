locals {
  name   = "trombone-synth"
  domain = "${local.name}.${var.server_base_domain}"
  routes = jsondecode(file("${path.module}/../routing/routes.json"))
}
