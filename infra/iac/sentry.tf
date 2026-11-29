locals {
  # A self-hosted Sentry has a single organisation with this slug.
  sentry_organization = "sentry"
}

resource "sentry_team" "app" {
  organization = local.sentry_organization
  name         = local.name
  slug         = local.name
}

resource "sentry_project" "app" {
  for_each = local.apps

  organization = local.sentry_organization
  teams        = [sentry_team.app.slug]
  name         = local.app_names[each.key]
  slug         = local.app_names[each.key]
  platform     = each.value.sentry_target
}

data "sentry_key" "app" {
  for_each = local.apps

  organization = local.sentry_organization
  project      = sentry_project.app[each.key].slug
  first        = true
}
