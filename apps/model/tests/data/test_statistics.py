import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from jsonschema import Draft202012Validator

from tests.data.synth import hz, table
from trombone_model.data.statistics import Item, StatisticsError, measure

SILENT = -100.0
VOICE_SCHEMA = Path(__file__).parents[4] / "packages/contracts/generated/voice-manifest.schema.json"


def note(midi: int, level: float, label: int | None = None, attack: int = 10) -> Item:
    """Silence, a linear attack, a held note, a linear release of 25 frames, silence."""
    loudness = (
        [SILENT] * 25
        + np.linspace(SILENT, level, attack + 1).tolist()
        + [level] * 100
        + np.linspace(level, SILENT, 26)[1:].tolist()
        + [SILENT] * 25
    )
    voiced = [value > SILENT for value in loudness]
    rows = table([hz(midi)] * len(loudness), loudness, voiced)
    return Item(rows, midi if label is None else label, phrase=False, articulation="normal")


def phrase(segments: list[tuple[list[float], bool]], articulation: str) -> Item:
    """Pitches (as MIDI notes) frame by frame, each run voiced or not."""
    pitches = [pitch for run, _ in segments for pitch in run]
    voiced = [sounding for run, sounding in segments for _ in run]
    loudness = [-30.0 if sounding else SILENT for sounding in voiced]
    return Item(table([hz(p) for p in pitches], loudness, voiced), None, True, articulation)


def held(midi: float, frames: int = 30) -> tuple[list[float], bool]:
    return [midi] * frames, True


def slur(start: float, end: float, frames: int) -> tuple[list[float], bool]:
    return np.linspace(start, end, frames + 2)[1:-1].tolist(), True


def rest(frames: int) -> tuple[list[float], bool]:
    return [0.0] * frames, False


def scoop(midi: float) -> tuple[list[float], bool]:
    """A tongued note that starts 60 cents flat."""
    return [midi - 0.6, midi - 0.6, midi - 0.3], True


NOTES = [note(midi, level) for midi in range(45, 58) for level in (-40, -30, -20)]
SLURRED = [
    phrase([held(50), slur(50, 52, 10), held(52), slur(52, 55, 10), held(55)], "legato")
    for _ in range(2)
]
CLEAN = phrase([held(50), rest(10), held(52)], "staccato")
SCOOPED = phrase([held(52), rest(20), scoop(55), held(55)], "staccato")
GLISSANDO = phrase([held(50), slur(50, 60, 100), held(60)], "glissando")
REPEATED = phrase([held(50), rest(10), held(50)], "staccato")
PHRASES = [*SLURRED, CLEAN, CLEAN, CLEAN, GLISSANDO, REPEATED]


def measured(*extra: Item) -> dict[str, Any]:
    return measure([*NOTES, *PHRASES, *extra])


def test_measures_range_and_levels_from_named_notes() -> None:
    statistics = measured()
    assert (statistics["lowestNote"], statistics["highestNote"]) == (45, 57)
    assert statistics["loudnessDb"] == {"min": -40, "max": -20}
    assert statistics["silenceDb"] == SILENT


def test_measures_attack_and_release_shapes() -> None:
    statistics = measured()
    assert statistics["attack"]["seconds"] == pytest.approx(10 / 250)
    assert statistics["attack"]["progress"] == pytest.approx(np.linspace(0, 1, 21), abs=1e-3)
    # From 95% of the way to the level down to 5%, of a 25-frame fade.
    assert statistics["release"]["seconds"] == pytest.approx(0.9 * 25 / 250, abs=1 / 250)
    assert statistics["release"]["progress"] == pytest.approx(np.linspace(0, 1, 21), abs=0.02)


def test_slurs_run_from_one_held_note_to_the_next() -> None:
    slurred = measured()["transitions"]["slurred"]
    assert 4 / 250 <= slurred["seconds"] <= 12 / 250
    assert slurred["progress"][0] == 0
    assert slurred["progress"][-1] == 1
    assert slurred["progress"] == sorted(slurred["progress"])


def test_a_clean_tongued_change_lands_on_its_note() -> None:
    tongued = measured()["transitions"]["tongued"]
    assert tongued["progress"] == [1] * 21
    # From the last frame at the earlier note's level to where the sound returns.
    assert tongued["gapSeconds"] == pytest.approx(11 / 250)


def test_a_tongued_change_is_shaped_from_where_the_sound_returns() -> None:
    statistics = measure([*NOTES, *SLURRED, SCOOPED, SCOOPED, SCOOPED])
    tongued = statistics["transitions"]["tongued"]
    # It returns 60 cents flat of a 300-cent change, and is on the note two frames later.
    assert tongued["seconds"] == pytest.approx(2 / 250)
    assert tongued["progress"][0] == pytest.approx(0.9)
    assert tongued["progress"][-1] == 1
    assert tongued["gapSeconds"] == pytest.approx(21 / 250)


def test_glissandi_and_repeated_notes_are_not_transitions() -> None:
    examples = measured()["examples"]
    assert (examples["slurred"], examples["tongued"]) == (4, 3)


def test_conforms_to_the_voice_manifest_contract() -> None:
    statistics = measured()
    manifest = {key: value for key, value in statistics.items() if key != "examples"}
    validator = Draft202012Validator(json.loads(VOICE_SCHEMA.read_text()))
    assert list(validator.iter_errors({"id": "professional", **manifest})) == []


@pytest.mark.parametrize("label", [61, 73, 82, 46])
def test_leaves_out_notes_whose_pitch_disagrees_with_their_name(label: int) -> None:
    # On its name, or an octave below it, is all a name allows.
    statistics = measured(*[note(58, 0, label=label)] * 3)
    assert statistics["highestNote"] == 57
    assert statistics["loudnessDb"]["max"] == -20
    assert statistics["examples"]["offTheirName"] == 3


def test_counts_a_note_played_out_of_tune_on_its_name() -> None:
    # A soft, muted low note can sit a semitone or more flat.
    statistics = measured(*[note(57, -30, label=58)] * 3)
    assert statistics["highestNote"] == 58
    assert statistics["examples"]["offTheirName"] == 0


def test_takes_the_octave_from_the_audio_when_the_name_is_an_octave_above() -> None:
    statistics = measured(*[note(58, -35, label=70)] * 3)
    assert statistics["highestNote"] == 58
    assert (statistics["examples"]["renamed"], statistics["examples"]["offTheirName"]) == (3, 0)


def test_only_plainly_played_notes_count() -> None:
    swell = Item(note(58, 0).features, 58, False, "cresc-decresc")
    statistics = measured(swell, swell, swell)
    assert statistics["highestNote"] == 57
    assert statistics["examples"]["notes"] == len(NOTES)


def test_the_range_is_the_widest_run_of_notes_heard_often_enough() -> None:
    pedals = [note(midi, -70) for midi in (33, 34) for _ in range(3)]
    rare = [note(58, -10), note(58, -10)]
    statistics = measured(*pedals, *rare)
    assert (statistics["lowestNote"], statistics["highestNote"]) == (45, 57)
    # Notes outside it say nothing about the levels or shapes inside it.
    assert statistics["loudnessDb"] == {"min": -40, "max": -20}
    assert statistics["examples"]["outsideTheRange"] == 8


def test_skips_notes_cut_off_without_silence_either_side() -> None:
    rows = note(46, -25).features.copy()
    rows["loudnessDb"][:36] = -25
    rows["loudnessDb"][-50:] = -25
    statistics = measured(Item(rows, 46, False, "normal"))
    assert statistics["examples"]["attacks"] == statistics["examples"]["releases"] == len(NOTES)


def test_refuses_too_few_named_notes() -> None:
    with pytest.raises(StatisticsError, match="often enough"):
        measure([*NOTES[::3], *PHRASES])


def test_refuses_a_range_under_an_octave() -> None:
    with pytest.raises(StatisticsError, match="under an octave"):
        measure([*NOTES[:-3], *PHRASES])


def test_refuses_notes_no_louder_than_silence() -> None:
    rows = table([hz(45)] * 100, [SILENT] * 100, [True] * 100)
    with pytest.raises(StatisticsError, match="no louder"):
        measured(Item(rows, 45, False, "normal"))


def test_refuses_notes_all_equally_loud() -> None:
    with pytest.raises(StatisticsError, match="equally loud"):
        measure([*[note(midi, -30) for midi in range(45, 58) for _ in range(3)], *PHRASES])


def test_refuses_shapes_seen_too_rarely() -> None:
    with pytest.raises(StatisticsError, match="slurred, tongued"):
        measure(NOTES)
