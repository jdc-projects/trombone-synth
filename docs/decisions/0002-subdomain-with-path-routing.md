# 0002: Public URL

**State:** decided

## Context

Web and API are routed by path, both locally and on the homelab.

## Decision

`trombone-synth.<base domain>`, with `/` to web and `/api` to the API. Chosen by the project owner.

## Options

| Option                  | Pros                                                  | Cons                                                    |
| ----------------------- | ----------------------------------------------------- | ------------------------------------------------------- |
| Subdomain               | No Next.js base path; isolated cookies and auth realm | Another DNS name                                        |
| Path on the apex domain | One host                                              | Needs a base path; must coexist with the portfolio site |
