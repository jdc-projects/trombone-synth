# RustFS keeps finished renders and the listening test's clips, from the homelab's shared module. It
# serves the API alone, and runs the image the local stack's compose file pins. The API creates its
# own buckets.
module "storage" {
  source = "git::https://github.com/jdc-projects/homelab.git//iac/modules/rustfs?ref=13b89cd0261a4c4a694757f3cf68da3220e6d64d"

  namespace = local.namespace
  image     = local.compose.services.storage.image

  # The volume the renders are already on.
  pvc_name = "${local.name}-storage"
  # Whole files of a few hundred kilobytes. Not backed up: renders are made again by using the app.
  storage_class_name = "openebs-zfs-localpv-bulk-no-backup"
  # The cap on what renders and the listening test's clips keep: years of renders.
  size = "10Gi"

  depends_on = [kubernetes_limit_range_v1.container_defaults]
}

# The volume and the keys move into the module, so the renders and the API's access to them stay.
moved {
  from = kubernetes_persistent_volume_claim_v1.backend["storage"]
  to   = module.storage.kubernetes_persistent_volume_claim_v1.rustfs
}

moved {
  from = random_password.storage_access_key
  to   = module.storage.random_password.username
}

moved {
  from = random_password.storage_secret_key
  to   = module.storage.random_password.password
}

# The RustFS chart sets no resources on its init container, which the cluster requires.
resource "kubernetes_limit_range_v1" "container_defaults" {
  metadata {
    name      = "container-defaults"
    namespace = local.namespace
  }

  spec {
    limit {
      type = "Container"

      default_request = {
        cpu    = "10m"
        memory = "32Mi"
      }

      default = {
        cpu    = "500m"
        memory = "256Mi"
      }
    }
  }
}

# Only the API, and the job that builds the listening test's pool, reach it.
resource "kubernetes_network_policy_v1" "storage" {
  metadata {
    name      = "storage"
    namespace = local.namespace
  }

  spec {
    pod_selector {
      match_labels = {
        "app.kubernetes.io/name"     = "rustfs"
        "app.kubernetes.io/instance" = "rustfs"
      }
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
        port     = 9000
        protocol = "TCP"
      }
    }
  }
}
