"""
`python -m trombone_model.evaluation`: evaluate the deployed models and fill the README's tables.

Reads the curves and sampled renders the app's code wrote (`npm run evaluate` writes them first),
the models `npm run models` fetched, the datasets and the recordings. Writes every render and
`results.json` to `data/evaluation/`, the README's tables, and the results the app's "How it works"
page shows.
"""

import argparse
import json
from pathlib import Path

from trombone_model.data.dataset import DATA
from trombone_model.data.sources import DATASETS, RECORDINGS
from trombone_model.evaluation import report, studies
from trombone_model.paths import MODEL, REPOSITORY
from trombone_model.serving.handler import load_models, of_variant
from trombone_model.training.run import prepared

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--models", type=Path, default=MODEL / "models")
parser.add_argument("--data", type=Path, default=DATA)
parser.add_argument("--readme", type=Path, default=REPOSITORY / "README.md")
parser.add_argument("--app", type=Path, default=REPOSITORY / "apps/web/src/content/evaluation.json")
arguments = parser.parse_args()

out = arguments.data / "evaluation"
for name in DATASETS:
    prepared(name, arguments.data, print)
every = load_models(arguments.models)
models = of_variant(every)
inputs = studies.Inputs(out / "inputs")
renders = studies.Renders(models, inputs, out / "renders")


def folder(model: str, variant: str) -> Path:
    """Where `npm run models` put a variant's release."""
    return arguments.models / (model if variant == "default" else f"{model}-{variant}")


trained = {
    model: [
        variant for variant in studies.VARIANTS if (folder(model, variant) / "run.json").exists()
    ]
    for model in ("professional", "mine")
}
manifests = {
    voice["id"]: voice
    for model in ("professional", "mine")
    for voice in json.loads((arguments.models / model / "manifest.json").read_text())["voices"]
}

results = {
    "models": {
        model: {
            variant: json.loads((folder(model, variant) / "run.json").read_text())["releaseTag"]
            for variant in variants
        }
        for model, variants in trained.items()
    },
    "training": {
        model: {
            variant: report.training(json.loads((folder(model, variant) / "run.json").read_text()))
            for variant in variants
        }
        for model, variants in trained.items()
    },
    "resynthesis": studies.resynthesis(models, arguments.data, RECORDINGS, print),
    "midiAgainstRecordings": studies.midi_against_recordings(renders, RECORDINGS, print),
    "professionalAgainstOpen": studies.professional_against_open(
        renders, {voice: manifests[voice]["loudnessDb"]["min"] for voice in manifests}, print
    ),
    "variants": studies.variants(every, renders, arguments.data, RECORDINGS, print),
}
(out / "results.json").write_text(json.dumps(results, indent=2) + "\n")
arguments.readme.write_text(report.replaced(arguments.readme.read_text(), results))
arguments.app.write_text(json.dumps(report.for_app(results), indent=2) + "\n")
print(f"Renders and results in {out}; tables written to {arguments.readme} and {arguments.app}")
