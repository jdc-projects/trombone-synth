output "url" {
  description = "Public URL of the app."
  value       = "https://${local.domain}"
}

output "worker_endpoint_id" {
  description = "Runpod endpoint the API renders on."
  value       = runpod_serverless_endpoint.worker.id
}
