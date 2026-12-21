terraform {
  required_version = "~> 1.13"

  # The cluster comes from KUBE_CONFIG_PATH.
  backend "kubernetes" {
    # A state-secret name, not a credential.
    # checkov:skip=CKV_SECRET_6:Kubernetes secret name suffix
    secret_suffix = "trombone-synth"
    namespace     = "tf-state"
  }

  required_providers {
    # For the homelab's Valkey module, which installs Valkey's chart.
    helm = {
      source  = "hashicorp/helm"
      version = "~> 3.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 3.0"
    }
    # Only because the ingress module declares it; see providers.tf.
    keycloak = {
      source  = "keycloak/keycloak"
      version = "~> 5.0"
    }
    # The minor the homelab's other Sentry consumers run against this server.
    sentry = {
      source  = "jianyuan/sentry"
      version = "~> 0.15.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.9"
    }
    runpod = {
      source  = "runpod/runpod"
      version = "~> 2.0"
    }
  }
}
