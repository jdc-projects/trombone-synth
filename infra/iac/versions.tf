terraform {
  required_version = "~> 1.13"

  backend "kubernetes" {
    # A state-secret name, not a credential.
    # checkov:skip=CKV_SECRET_6:Kubernetes secret name suffix
    secret_suffix = "trombone-synth"
    namespace     = "tf-state"
  }
}
