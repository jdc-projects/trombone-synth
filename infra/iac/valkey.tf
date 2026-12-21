# Valkey holds render jobs and the limits on them, shared by every API replica, from the homelab's
# shared module. It serves the API alone, and runs the image the local stack's compose file pins.
module "valkey" {
  source = "git::https://github.com/jdc-projects/homelab.git//iac/modules/valkey?ref=b84f0b2b0a70be71b9b3f50a0bf5dfb14aa3a2e9"

  namespace = local.namespace
  image     = local.compose.services.valkey.image

  do_enable_auth = true
  # Every key has a TTL, so evicting would drop live jobs and reset the limits on spending. When full,
  # refuse writes instead: the API then answers 503, as it does while Valkey is down.
  maxmemory_policy = "noeviction"

  # Jobs and limits only, with the audio of a render while RustFS is down.
  size = "1Gi"
}

# Only the API and the job that builds the listening test's pool reach it, and Prometheus its
# exporter.
resource "kubernetes_network_policy_v1" "valkey" {
  metadata {
    name      = "valkey"
    namespace = local.namespace
  }

  spec {
    pod_selector {
      match_labels = module.valkey.pod_labels
    }

    policy_types = ["Ingress"]

    ingress {
      from {
        pod_selector {
          match_labels = { app = local.app_names["api"] }
        }
      }
      from {
        pod_selector {
          match_labels = { app = local.listening_pool }
        }
      }

      ports {
        port     = 6379
        protocol = "TCP"
      }
    }

    ingress {
      from {
        namespace_selector {
          match_labels = { "kubernetes.io/metadata.name" = "prometheus" }
        }
      }

      ports {
        port     = 9121
        protocol = "TCP"
      }
    }
  }
}
