# 0005: TypeScript 6 and ESLint 9

**State:** decided

## Context

TypeScript 7 and ESLint 10 are the latest majors, but at the time of writing `typescript-eslint` requires TypeScript below 6.1, `@nestjs/cli` uses TypeScript 6, `react-doctor` requires below 6, and `eslint-config-next`'s React plugins stop at ESLint 9.

## Decision

Use TypeScript 6 and ESLint 9. `openapi-typescript` declares TypeScript 5 and is overridden to the workspace version. Revisit when the tools support the newer majors.

## Options

| Option                  | Pros                    | Cons                                         |
| ----------------------- | ----------------------- | -------------------------------------------- |
| TypeScript 6, ESLint 9  | Every tool supported    | Not the newest majors                        |
| TypeScript 7, ESLint 10 | Newest; faster compiler | Type-aware linting and Next lint rules break |
