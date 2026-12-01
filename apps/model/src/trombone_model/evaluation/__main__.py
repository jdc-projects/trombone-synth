"""
`python -m trombone_model.evaluation`: evaluate the deployed models and fill the README's tables.

Reads the curves and sampled renders the app's code wrote (`npm run evaluate` writes them first),
the models `npm run models` fetched, the datasets and the recordings. Writes every render and
`results.json` to `data/evaluation/`.
"""

import argparse
import json
from pathlib import Path

from trombone_model.data.dataset import DATA, REPOSITORY
from trombone_model.data.sources import DATASETS, RECORDINGS
from trombone_model.evaluation import report, studies
from trombone_model.serving.handler import load_models
from trombone_model.training.run import prepared

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--models", type=Path, default=REPOSITORY / "apps/model/models")
parser.add_argument("--data", type=Path, default=DATA)
parser.add_argument("--readme", type=Path, default=REPOSITORY / "README.md")
arguments = parser.parse_args()

out = arguments.data / "evaluation"
for name in DATASETS:
    prepared(name, arguments.data, print)
models = load_models(arguments.models)
inputs = studies.Inputs(out / "inputs")
renders = studies.Renders(models, inputs, out / "renders")
manifests = {
    voice["id"]: voice
    for model in ("professional", "mine")
    for voice in json.loads((arguments.models / model / "manifest.json").read_text())["voices"]
}

results = {
    "models": {model.voice.config.model: model.tag for model in models.values()},
    "resynthesis": studies.resynthesis(models, arguments.data, RECORDINGS, print),
    "midiAgainstRecordings": studies.midi_against_recordings(renders, RECORDINGS, print),
    "professionalAgainstOpen": studies.professional_against_open(
        renders, {voice: manifests[voice]["loudnessDb"]["min"] for voice in manifests}, print
    ),
}
(out / "results.json").write_text(json.dumps(results, indent=2) + "\n")
arguments.readme.write_text(report.replaced(arguments.readme.read_text(), results))
print(f"Renders and results in {out}; tables written to {arguments.readme}")
