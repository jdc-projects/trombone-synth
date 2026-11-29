output "url" {
  description = "Public URL of the app."
  value       = "https://${local.domain}"
}

output "routed_paths" {
  description = "Path prefixes the edge routes, shared with the local proxy."
  value       = [for route in local.routes : route.pathPrefix]
}
