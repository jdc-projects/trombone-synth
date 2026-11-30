"""
Where each dataset's audio comes from and what each file holds. The files are downloaded, never
committed: Philharmonia's terms forbid passing them on as they are.
"""

import re
from collections.abc import Callable
from dataclasses import dataclass

STEPS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi_note(name: str) -> int:
    """`Bb2`, `As2` (A sharp) or `A#2` as a MIDI note number."""
    match = re.fullmatch(r"([A-G])(b|s|#)?(-?\d)", name)
    if not match:
        raise ValueError(f"Not a note name: {name}")
    letter, accidental, octave = match.groups()
    shift = {"b": -1, "s": 1, "#": 1}.get(accidental or "", 0)
    return 12 * (int(octave) + 1) + STEPS[letter] + shift


@dataclass(frozen=True)
class Take:
    """One recorded file: the notes it holds in order, and how it is played."""

    notes: tuple[int, ...]
    """Empty for a phrase, whose notes are not named."""
    split: bool
    """Several separate notes, cut apart before use."""
    articulation: str


@dataclass(frozen=True)
class Source:
    name: str
    url: str
    sha256: str
    members: str
    """Pattern of the archive members used."""
    describe: Callable[[str], Take]
    """What a member holds, from its name."""


def _iowa(member: str) -> Take:
    # "TenorTrombone.ff. E2B2.aiff" holds E2 to B2 chromatically; "...ff.C5.aiff" holds one note.
    match = re.fullmatch(r"TenorTrombone\.(pp|mf|ff)\. ?([A-G]b?\d)([A-G]b?\d)?\.aiff", member)
    if not match:
        raise ValueError(f"Unexpected Iowa file: {member}")
    first = midi_note(match[2])
    last = midi_note(match[3]) if match[3] else first
    return Take(notes=tuple(range(first, last + 1)), split=True, articulation="normal")


def _philharmonia(member: str) -> Take:
    # "Brass/trombone/trombone_As3_1_piano_normal.mp3": note, length, dynamic, articulation.
    match = re.fullmatch(
        r"Brass/trombone/trombone_(\w+?)_([\w-]+?)_([\w-]+?)_([\w-]+)\.mp3", member
    )
    if not match:
        raise ValueError(f"Unexpected Philharmonia file: {member}")
    note, length, _, articulation = match.groups()
    notes = () if length == "phrase" else (midi_note(note),)
    return Take(notes=notes, split=False, articulation=articulation)


IOWA = Source(
    name="iowa",
    # The pre-2012 page has every dynamic; the 2012 edition has only ff.
    url="https://theremin.music.uiowa.edu/sound%20files/MIS/Brass/tenortrombone/TenorTrombone.zip",
    sha256="175725e27f9e3a89efc5e6c4cd70ba3e07443afe47a09b89807ee8a1eb8e2020",
    members="TenorTrombone.*.aiff",
    describe=_iowa,
)

PHILHARMONIA = Source(
    name="philharmonia",
    url="https://philharmonia-assets.s3-eu-west-1.amazonaws.com/uploads/2020/02/12112005/Brass.zip",
    sha256="6091dbdfa4a5291f5c4d3573036ca4e774c6f1c7878ce0b74ddcac49ff8e58d3",
    members="Brass/trombone/*.mp3",
    describe=_philharmonia,
)

DATASETS = {"professional": (IOWA, PHILHARMONIA)}
