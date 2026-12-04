# AGENTS.md

Trombone Synth: MIDI in, trombone audio out. Start with the
[product overview](docs/specs/product/overview.md) and [architecture](docs/specs/architecture/overview.md).

## Must not break

- **Money:** the Runpod budget is hard. Never set active workers, never leave a pod running, and
  keep the balance above its floor. Rules:
  [budget](docs/specs/operations/budget.md).
- **Data:** never commit Philharmonia samples; never train on `recordings/test/`.
- **Secrets:** never commit them or paste them into issues or PRs.

## How to work

- Follow [workflow and conventions](docs/specs/development/workflow.md): tickets, PRs, reviews,
  versions, style. [Documentation rules](docs/README.md).
- Specs describe the end state. Read the relevant spec before changing behaviour.
- Check current versions and APIs; do not rely on memory.
- Do not edit decision records; supersede them.

## Commands

| Command                                            | Does                                                     |
| -------------------------------------------------- | -------------------------------------------------------- |
| `npm run dev` / `npm start`                        | Stack behind Traefik on <http://localhost:8080>          |
| `npm run check`                                    | Every gate; must pass before a PR                        |
| `npm run check:push`                               | The fast gates the pre-push hook runs                    |
| `npm run format`                                   | Prettier                                                 |
| `npm run lint` · `typecheck` · `test` · `security` | Groups; each member is `<group>:<name>`                  |
| `npm run generate`                                 | Regenerate OpenAPI and schemas after changing a contract |
| `npm run data`                                     | Download and prepare training data into `data/`          |
| `npm run train` (`:professional`, `:mine`)         | Train on a Runpod pod (paid; `--smoke` first)            |
| `npm run evaluate`                                 | Evaluate the deployed models; refresh the README tables  |
| `npm run runpod:balance`                           | Runpod credit balance                                    |

Setup: [local development](docs/runbooks/local-development.md).

## Things that catch people out

- Imports between TypeScript source files include the `.ts` extension in Node packages.
- Workspace packages export source under the `trombone-source` condition (tests) and `dist`
  otherwise (runtime), so run `npm run build` before starting.
- Nest injects with explicit `@Inject(...)` tokens.
- Next.js may differ from what you remember: see [`apps/web/AGENTS.md`](apps/web/AGENTS.md).
- On macOS the Docker CLI may be backed by Podman; containers reach the host at
  `host.docker.internal`.
- TypeScript stays on 6 and ESLint on 9 ([why](docs/decisions/0005-typescript-and-eslint-majors.md)).
