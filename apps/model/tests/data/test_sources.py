from pathlib import Path

import pytest

from trombone_model.data import splits
from trombone_model.data.sources import (
    IOWA,
    PHILHARMONIA,
    RECORDINGS,
    Source,
    Take,
    clean_range,
    midi_note,
    recordings,
)


@pytest.mark.parametrize(
    ("name", "note"),
    [("C4", 60), ("A4", 69), ("Bb2", 46), ("As2", 46), ("A#2", 46), ("E2", 40), ("F6", 89)],
)
def test_reads_note_names(name: str, note: int) -> None:
    assert midi_note(name) == note


@pytest.mark.parametrize("name", ["H2", "C", "Cb", "c4"])
def test_refuses_what_is_not_a_note_name(name: str) -> None:
    with pytest.raises(ValueError, match="Not a note name"):
        midi_note(name)


@pytest.mark.parametrize(
    ("member", "notes"),
    [
        ("TenorTrombone.ff. E2B2.aiff", tuple(range(40, 48))),
        ("TenorTrombone.pp.C3B3.aiff", tuple(range(48, 60))),
        ("TenorTrombone.mf.C5.aiff", (72,)),
    ],
)
def test_iowa_files_hold_a_chromatic_run_of_separate_notes(
    member: str, notes: tuple[int, ...]
) -> None:
    assert IOWA.describe(member) == Take("professional", notes, split=True, articulation="normal")


@pytest.mark.parametrize(
    ("member", "take"),
    [
        (
            "Brass/trombone/trombone_As3_1_piano_normal.mp3",
            Take("professional", (58,), False, "normal"),
        ),
        (
            "Brass/trombone/trombone_E2_very-long_forte_normal.mp3",
            Take("professional", (40,), False, "normal"),
        ),
        (
            "Brass/trombone/trombone_B5_long_forte_tremolo.mp3",
            Take("professional", (83,), False, "tremolo"),
        ),
        (
            "Brass/trombone/trombone_A2_phrase_mezzo-forte_tongued-slur.mp3",
            Take("professional", (), False, "tongued-slur"),
        ),
    ],
)
def test_philharmonia_files_hold_one_note_or_a_phrase(member: str, take: Take) -> None:
    assert PHILHARMONIA.describe(member) == take


@pytest.mark.parametrize(
    ("source", "member"),
    [(IOWA, "TenorTrombone.ff.zip"), (PHILHARMONIA, "Brass/trombone/trombone.mp3")],
)
def test_refuses_unexpected_files(source: Source, member: str) -> None:
    with pytest.raises(ValueError, match="Unexpected"):
        source.describe(member)


NOTES = """# Recording notes.
mic: a microphone
open_lowest_clean_note: E2
open_highest_clean_note: F4   # comment
cup_lowest_clean_note: G2
cup_highest_clean_note: F4
"""


@pytest.mark.parametrize(
    ("member", "take"),
    [
        ("open/open_01_long-tones-pp.flac", Take("open", tuple(range(40, 66)), True, "normal")),
        ("cup/cup_03_long-tones-ff.flac", Take("cup", tuple(range(43, 66)), True, "normal")),
        ("cup/cup_08_glissandi.flac", Take("cup", (), False, "glissando")),
        ("open/open_09_free.flac", Take("open", (), False, "normal")),
        ("open/open_06_scales.flac", Take("open", (), False, "normal")),
    ],
)
def test_my_long_tones_hold_every_clean_note_and_the_rest_are_phrases(
    tmp_path: Path, member: str, take: Take
) -> None:
    (tmp_path / "notes.txt").write_text(NOTES)
    assert recordings(tmp_path).describe(member) == take


@pytest.mark.parametrize(
    "member", ["open/cup_01_long-tones-pp.flac", "open/open_01_long tones.flac", "x/x_01_a.flac"]
)
def test_refuses_unexpected_recordings(tmp_path: Path, member: str) -> None:
    (tmp_path / "notes.txt").write_text(NOTES)
    with pytest.raises(ValueError, match="Unexpected recording"):
        recordings(tmp_path).describe(member)


def test_reads_each_voice_clean_range_from_the_notes() -> None:
    assert clean_range(NOTES, "cup") == (43, 65)
    with pytest.raises(ValueError, match="no harmon_lowest_clean_note"):
        clean_range(NOTES, "harmon")


def test_every_committed_recording_is_described_and_no_test_tune_trains() -> None:
    source = recordings()
    members = sorted(
        path.relative_to(RECORDINGS).as_posix() for path in RECORDINGS.glob("*/*.flac")
    )
    used = [member for member in members if not splits.held_out(RECORDINGS / member)]
    assert {member.split("/")[0] for member in used} == {"open", "cup", "harmon"}
    assert len(used) == 27
    assert all(source.describe(member).voice == member.split("/")[0] for member in used)
    assert not [member for member in used if member.startswith("test/")]
    assert len(members) - len(used) == 6
