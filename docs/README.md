# Documentation

| Directory                           | Holds                                           | Rules                                                        |
| ----------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| [`specs/`](specs/README.md)         | The desired end state of the system             | Living, self-contained, no repetition between specs          |
| [`decisions/`](decisions/README.md) | Choices between real alternatives               | Immutable; supersede, never rewrite                          |
| [`runbooks/`](runbooks/README.md)   | Manual steps                                    | Context, execution, validation where appropriate; idempotent |
| [`logs/`](logs/README.md)           | What actually happened: spend and training runs | Append-only                                                  |

No code lives under `docs/`. Outside the specs, link rather than repeat. Every change checks these
documents for consistency; a spec change that the code does not yet meet gets a ticket.
