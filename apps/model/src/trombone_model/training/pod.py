"""
On the training pod: `python -m trombone_model.training.pod price` prints the pod's hourly rate,
and `… publish <runs folder>` publishes the run's release on GitHub.
"""

import json
import os
import sys
from dataclasses import dataclass
from http import HTTPStatus
from pathlib import Path
from typing import Any

import httpx

RUNPOD_API = "https://api.runpod.io"
GITHUB_API = "https://api.github.com"
GITHUB_UPLOADS = "https://uploads.github.com"
ASSETS = {
    "model.safetensors": "application/octet-stream",
    "manifest.json": "application/json",
    "run.json": "application/json",
}


def price(environment: dict[str, str], transport: httpx.BaseTransport | None = None) -> float:
    """The pod's hourly compute rate in USD, asked of Runpod with whichever key can read it."""
    pod = environment["RUNPOD_POD_ID"]
    keys = [environment.get(name, "") for name in ("RUNPOD_API_KEY", "TROMBONE_TERMINATE_KEY")]
    with httpx.Client(base_url=RUNPOD_API, transport=transport, timeout=30) as client:
        for key in filter(None, keys):
            response = client.get(f"/v2/pods/{pod}", headers={"Authorization": f"Bearer {key}"})
            if response.status_code == HTTPStatus.OK:
                return float(response.json()["cost"])
    raise RuntimeError(f"No key could read pod {pod}")


@dataclass(frozen=True)
class Release:
    tag: str
    prerelease: bool
    folder: Path
    record: dict[str, Any]


def plan(runs: Path, environment: dict[str, str]) -> Release:
    """
    The tag and kind of release for the one run in `runs`. Only a complete full run takes its
    canonical tag; smoke, partial (stopped at the deadline) and `--dev` runs are prereleases
    under their own tags, so none of them can stand in for the finished model.
    """
    folders = sorted(runs.glob("*/release"))
    if len(folders) != 1:
        raise RuntimeError(f"Expected one run in {runs}, found {len(folders)}")
    folder = folders[0]
    record: dict[str, Any] = json.loads((folder / "run.json").read_text())
    # The launcher looks for `<tag><suffix>` and `<tag><suffix>-partial-…`, in that order.
    suffix = environment.get("TROMBONE_SUFFIX", "")
    tag = record["tag"] + suffix
    partial = not record["complete"] and not record["smoke"]
    if partial:
        tag += f"-partial-{environment['TROMBONE_LAUNCHED_AT'].split('.')[0]}"
    record |= {
        "releaseTag": tag,
        "trigger": environment["TROMBONE_TRIGGER"],
        "podId": environment["RUNPOD_POD_ID"],
    }
    return Release(tag, record["smoke"] or partial or bool(suffix), folder, record)


def _body(release: Release) -> str:
    record = release.record
    metrics = "\n".join(f"| {key} | {value} |" for key, value in record["metrics"].items())
    return (
        f"Model `{record['model']}` ({record.get('variant', 'default')} variant) trained on "
        f"{record['hardware']} in "
        f"{record['durationSeconds'] / 60:.1f} min for ${record['costUsd']}: "
        f"{record['result']}.\n\n"
        f"| Metric | Value |\n| --- | --- |\n{metrics}\n\n"
        f"Commit {record['commit']}, triggered from {record['trigger']}."
    )


def publish(
    release: Release,
    repository: str,
    token: str,
    transport: httpx.BaseTransport | None = None,
) -> str:
    """
    Publishes `release` and returns its URL, or the existing one's for a full run already
    published. It is created as a draft and published only once every asset is attached, so the
    release-published workflow always finds them.
    """
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    with httpx.Client(headers=headers, transport=transport, timeout=120) as client:
        existing = client.get(f"{GITHUB_API}/repos/{repository}/releases/tags/{release.tag}")
        if existing.status_code == HTTPStatus.OK:
            if not release.prerelease:
                print(f"{release.tag} is already published", file=sys.stderr)
                return existing.json()["html_url"]
            # A repeated smoke or dev run replaces its last release.
            client.delete(existing.json()["url"]).raise_for_status()
            # The tag must go too, or the new release would keep pointing at the old commit.
            deleted = client.delete(f"{GITHUB_API}/repos/{repository}/git/refs/tags/{release.tag}")
            if deleted.status_code not in (204, 404, 422):
                deleted.raise_for_status()
        elif existing.status_code != HTTPStatus.NOT_FOUND:
            existing.raise_for_status()

        created = client.post(
            f"{GITHUB_API}/repos/{repository}/releases",
            json={
                "tag_name": release.tag,
                "target_commitish": release.record["commit"],
                "name": release.tag,
                "body": _body(release),
                "draft": True,
                "prerelease": release.prerelease,
            },
        )
        created.raise_for_status()
        draft = created.json()
        try:
            _attach(client, release, repository, draft["id"])
        except httpx.HTTPError:
            # A half-made draft would never be found or replaced, so it goes.
            client.delete(draft["url"])
            raise
        published = client.patch(draft["url"], json={"draft": False})
        published.raise_for_status()
        return published.json()["html_url"]


def _attach(client: httpx.Client, release: Release, repository: str, draft: int) -> None:
    for name, content_type in ASSETS.items():
        content = (
            json.dumps(release.record, indent=2, allow_nan=False).encode() + b"\n"
            if name == "run.json"
            else (release.folder / name).read_bytes()
        )
        uploaded = client.post(
            f"{GITHUB_UPLOADS}/repos/{repository}/releases/{draft}/assets",
            params={"name": name},
            headers={"Content-Type": content_type},
            content=content,
        )
        uploaded.raise_for_status()


def main(arguments: list[str], environment: dict[str, str]) -> None:
    match arguments:
        case ["price"]:
            print(price(environment))
        case ["publish", folder]:
            release = plan(Path(folder), environment)
            url = publish(
                release, environment["TROMBONE_REPOSITORY"], environment["RELEASE_GITHUB_TOKEN"]
            )
            print(url)
        case _:
            raise SystemExit(__doc__)


if __name__ == "__main__":  # pragma: no cover - the pod's entry point
    main(sys.argv[1:], dict(os.environ))
