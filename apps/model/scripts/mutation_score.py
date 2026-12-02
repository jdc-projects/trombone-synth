"""
Fail unless mutation testing caught every mutant, as Stryker's `thresholds.break` fails the
TypeScript. A mutant no test could ever catch is marked `# pragma: no mutate` in the source, with
the reason beside it, so it is not counted.
"""

import json
import sys
from pathlib import Path

BREAK = 100.0

stats = json.loads(Path("mutants/mutmut-cicd-stats.json").read_text())
caught = stats["killed"] + stats["timeout"]
total = stats["total"] - stats["skipped"]
score = 100.0 * caught / total if total else 0.0
print(f"Mutation score {score:.2f}% ({caught} of {total} caught); the break is {BREAK:.0f}%")
if score < BREAK:
    print("Run `uv run mutmut results` to list the survivors.", file=sys.stderr)
    sys.exit(1)
