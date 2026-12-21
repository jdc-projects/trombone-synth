resource "kubernetes_manifest" "service_monitor" {
  manifest = {
    apiVersion = "monitoring.coreos.com/v1"
    kind       = "ServiceMonitor"

    metadata = {
      name      = local.app_names["api"]
      namespace = local.namespace
    }

    spec = {
      selector  = { matchLabels = { app = local.app_names["api"] } }
      endpoints = [{ port = "http", path = "/metrics", interval = "30s" }]
    }
  }

  # The ingress module creates the service being monitored.
  depends_on = [module.api_ingress]
}

resource "kubernetes_manifest" "alerts" {
  manifest = {
    apiVersion = "monitoring.coreos.com/v1"
    kind       = "PrometheusRule"

    metadata = {
      name      = local.name
      namespace = local.namespace
    }

    spec = yamldecode(templatefile("${path.module}/alerts.yaml.tftpl", {
      namespace = local.name
      # The ingress module names the service, which Prometheus uses as the job.
      api_job = "${local.app_names["api"]}-internal"
      # The pods of the CloudNativePG cluster are named after it.
      database = local.database_name
    }))
  }
}

module "dashboard" {
  source = "git::https://github.com/jdc-projects/homelab.git//iac/modules/grafana-dashboard?ref=b84f0b2b0a70be71b9b3f50a0bf5dfb14aa3a2e9"

  namespace  = local.namespace
  dashboards = { (local.name) = file("${path.module}/dashboard.json") }
}
