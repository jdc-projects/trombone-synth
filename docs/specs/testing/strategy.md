# Test strategy

Test features and outcomes, not implementation. Push coverage where it adds value.

| Suite         | Tool                                                      | Target                                                     | Lives in                                      | Command                                        |
| ------------- | --------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------- |
| Unit          | Vitest, pytest                                            | Source                                                     | Beside the code                               | `test:unit`, `test:python`                     |
| Integration   | Vitest + Nest testing; Valkey, RustFS and Postgres        | API source                                                 | `apps/api/test`                               | `test:integration`                             |
| Contract      | Vitest + openapi-fetch; generated files checked for drift | Source                                                     | `apps/api/test`, `packages/contracts/scripts` | `test:contract` (worker side in `test:python`) |
| Web           | Playwright                                                | Built web, API mocked                                      | `tests/playwright/web`                        | `test:web`                                     |
| End to end    | Playwright                                                | Whole built stack                                          | `tests/playwright/e2e`                        | `test:e2e`                                     |
| Accessibility | axe-core, WCAG 2.2 AA                                     | Every UI state, inside both Playwright suites              | `tests/playwright`                            |                                                |
| Mutation      | Stryker, mutmut                                           | TypeScript logic; the model's metrics, features and data   | Per package                                   | `test:mutation`                                |
| Load          | Artillery                                                 | Built stack locally; deployed when absolute numbers matter | `tests/artillery`                             | `test:load`                                    |

- Unit and integration tests need no build. No suite runs against dev mode.
- Playwright and Artillery start the built stack themselves and go through the proxy.
- No automated suite calls paid Runpod services. A deployment smoke test is the one exception and
  renders a new tune of a few seconds: one rendered before would come from storage, not the worker.
- Mutation runs write no CI job summary: their failing tests are injected bugs being caught.
- The MIDI conversion has the highest bar: example-based tests per rule and mutation testing.
- Python model code is tested with tiny tensors on CPU.
- mutmut mutates the model's pure logic: the evaluation metrics, feature extraction, splits and
  dataset building (`[tool.mutmut]` in `apps/model/pyproject.toml`), not the training loop or the
  networks, whose mutants mostly time out. It must catch every mutant. One that no test could
  ever catch, such as a keyword argument equal to the library's default, is marked
  `# pragma: no mutate` with the reason beside it. It is slow on the CI runners, so it has a CI
  job of its own, Python mutation, which Turbo skips when the model is unchanged. Its dataset
  tests track pitch with a quick stand-in; the real tracker has its own tests and one build.

## Guardrails

| Concern                                     | Tool                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------ |
| Formatting                                  | Prettier, Ruff, `prisma format --check`                                  |
| Database schema                             | `prisma validate`; migrations checked against the schema for drift       |
| Lint                                        | ESLint (with Next, React and React Compiler rules), Ruff, react-doctor   |
| Python dependencies                         | deptry: declared, imported and dev-only dependencies agree               |
| Types                                       | `tsc --noEmit`, Pyright                                                  |
| Dead code, duplication, complexity          | fallow; for Python, vulture and Ruff (`C90`, `PLR`)                      |
| Python security                             | Ruff (`S`, Bandit's checks)                                              |
| Monorepo consistency                        | sherif                                                                   |
| Workflows, Dockerfiles, Markdown links, IaC | actionlint, hadolint, lychee, `tofu validate`                            |
| Security                                    | [Access and security](../operations/access-and-security.md#supply-chain) |
| Images                                      | In CI and the deploy: start read-only and answer, then are scanned       |
| Render performance                          | React DevTools Profiler on a profiling build                             |

Git hooks format and scan for secrets on commit. On push they check formatting, lint, typecheck
and unit tests, and scan for secrets again (`npm run check:push`). Each hook finishes in under a
minute; the other suites and security scans run in `npm run check` and in CI.

## Gates

All of format, build, lint, typecheck, tests and security scans pass locally (`npm run check`)
before a pull request, and again in CI, which alone also builds and scans the images a change
reaches. Warnings fail; exceptions are targeted and explained.
`npm run check` runs in CI's order: it removes build output and runs the suites that need no
build first, as on a fresh checkout, so a test that passes only against a stale build fails
locally too. Tests never assert wall-clock time, which varies by machine; they count work
instead.
