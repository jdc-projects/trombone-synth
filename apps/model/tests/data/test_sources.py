import pytest

from trombone_model.data.sources import IOWA, PHILHARMONIA, Source, Take, midi_note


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
    assert IOWA.describe(member) == Take(notes=notes, split=True, articulation="normal")


@pytest.mark.parametrize(
    ("member", "take"),
    [
        ("Brass/trombone/trombone_As3_1_piano_normal.mp3", Take((58,), False, "normal")),
        ("Brass/trombone/trombone_E2_very-long_forte_normal.mp3", Take((40,), False, "normal")),
        ("Brass/trombone/trombone_B5_long_forte_tremolo.mp3", Take((83,), False, "tremolo")),
        (
            "Brass/trombone/trombone_A2_phrase_mezzo-forte_tongued-slur.mp3",
            Take((), False, "tongued-slur"),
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
