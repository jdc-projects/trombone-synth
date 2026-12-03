variable "server_base_domain" {
  type        = string
  description = "Base domain of the homelab; the app is served from a subdomain of it."
}

variable "kubeconfig_path" {
  type        = string
  description = "Kubeconfig for the homelab cluster."
  default     = "~/.kube/config"
}

variable "web_image" {
  type        = string
  description = "Web image, by digest."

  validation {
    condition     = strcontains(var.web_image, "@sha256:")
    error_message = "Deploy images by digest."
  }
}

variable "api_image" {
  type        = string
  description = "API image, by digest."

  validation {
    condition     = strcontains(var.api_image, "@sha256:")
    error_message = "Deploy images by digest."
  }
}

variable "release" {
  type        = string
  description = "Commit being deployed; reported to Sentry."
}

variable "ghcr_pull_token" {
  type        = string
  description = "Token that can only read packages."
  sensitive   = true
}

variable "basic_auth_username" {
  type        = string
  description = "Shared reviewer username."
  sensitive   = true
}

variable "basic_auth_password" {
  type        = string
  description = "Shared reviewer password."
  sensitive   = true

  validation {
    condition     = length(var.basic_auth_password) >= 16
    error_message = "Use a password of at least 16 characters."
  }
}

variable "runpod_runtime_api_key" {
  type        = string
  description = "Runpod key that invokes the endpoint and reads billing and pods."
  sensitive   = true
}

variable "runpod_deploy_api_key" {
  type        = string
  description = "Runpod key that manages the endpoint, its template and registry credential."
  sensitive   = true
}

variable "worker_image" {
  type        = string
  description = "Inference worker image, by digest, with the deployed models baked in."

  validation {
    condition     = strcontains(var.worker_image, "@sha256:")
    error_message = "Deploy images by digest."
  }
}

variable "is_db_hibernate" {
  type        = bool
  description = "Whether the database is hibernated, as the homelab's nightly backup does to it."
  default     = false
}
