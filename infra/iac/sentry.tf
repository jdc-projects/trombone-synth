locals {
  # A self-hosted Sentry has a single organisation with this slug.
  sentry_organization = "sentry"
}

resource "sentry_team" "app" {
  organization = local.sentry_organization
  name         = local.name
  slug         = local.name
}

# One project for everything at runtime (web, browser, API, listening pool job and worker), so an
# error and its trace are in one place; each event's `component` tag says which part sent it.
resource "sentry_project" "runtime" {
  organization = local.sentry_organization
  teams        = [sentry_team.app.slug]
  name         = local.name
  slug         = local.name
  platform     = "node"
}

data "sentry_key" "runtime" {
  organization = local.sentry_organization
  project      = sentry_project.runtime.slug
  first        = true
}

locals {
  # What every runtime component reports to Sentry with.
  reporting_env = {
    SENTRY_DSN         = data.sentry_key.runtime.dsn["public"]
    SENTRY_ENVIRONMENT = "production"
    APP_VERSION        = var.release
  }
}

# The projects each component once had are no longer managed, but kept, with their history, until
# they are deleted by hand.
removed {
  from = sentry_project.app

  lifecycle {
    destroy = false
  }
}

removed {
  from = sentry_project.worker

  lifecycle {
    destroy = false
  }
}
