# Test strategy

Test features and outcomes, not implementation. Push coverage where it adds value.

| Suite         | Tool                                                         | Target                                                     | Lives in                            | Command                    |
| ------------- | ------------------------------------------------------------ | ---------------------------------------------------------- | ----------------------------------- | -------------------------- |
| Unit          | Vitest, pytest                                               | Source                                                     | Beside the code                     | `test:unit`, `test:python` |
| Integration   | Vitest + Nest testing                                        | API source                                                 | `apps/api/test`                     | `test:integration`         |
| Contract      | Vitest + openapi-fetch; generated JSON Schema for the worker | Source                                                     | `apps/api/test`, `apps/model/tests` | `test:contract`            |
| Web           | Playwright                                                   | Built web, API mocked                                      | `tests/playwright/web`              | `test:web`                 |
| End to end    | Playwright                                                   | Whole built stack                                          | `tests/playwright/e2e`              | `test:e2e`                 |
| Accessibility | axe-core, WCAG 2.2 AA                                        | Every UI state, inside both Playwright suites              | `tests/playwright`                  |                            |
| Mutation      | Stryker                                                      | TypeScript logic                                           | Per package                         | `test:mutation`            |
| Load          | Artillery                                                    | Built stack locally; deployed when absolute numbers matter | `tests/artillery`                   | `test:load`                |

- Unit and integration tests need no build. No suite runs against dev mode.
- Playwright and Artillery start the built stack themselves and go through the proxy.
- No automated suite calls paid Runpod services. A deployment smoke test is the one exception and
  renders the shortest possible melody.
- The MIDI conversion has the highest bar: example-based tests per rule and mutation testing.
- Python model code is tested with tiny tensors on CPU.

## Gates

All of format, build, lint, typecheck, tests and security scans pass locally (`npm run check`)
before a pull request, and again in CI. Warnings fail; exceptions are targeted and explained.
