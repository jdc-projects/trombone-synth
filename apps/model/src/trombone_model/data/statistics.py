"""
What the MIDI conversion needs to know about a voice, measured from its training audio: the
`voiceManifestSchema` fields in `packages/contracts` other than its id.
"""

import itertools
from collections import Counter
from dataclasses import dataclass
from typing import Any

import numpy as np
import numpy.typing as npt

from trombone_model.data.features import FRAME_RATE, Curve, Mask

SHAPE_POINTS = 21
FEWEST_EXAMPLES = 3
# A pitch counts as on a note within this many cents of it, for at least PLATEAU frames.
ON_NOTE_CENTS = 35
PLATEAU = 20
# A change is tongued when the sound between the notes dips this far below the quieter of them.
DIP_DB = 6
LONGEST_SHAPE_SECONDS = 2.0
LONGEST_GAP_SECONDS = 0.5
# Pitch slides through a glissando rather than changing note, so it says nothing about either.
NOT_TRANSITIONS = frozenset({"glissando", "fluttertonguing"})


class StatisticsError(Exception):
    pass


@dataclass(frozen=True)
class Item:
    features: npt.NDArray[np.void]
    note: int | None
    """The single note the file holds, when it is named."""
    phrase: bool
    articulation: str

    @property
    def loudness(self) -> Curve:
        return np.asarray(self.features["loudnessDb"], dtype=np.float64)

    @property
    def voiced(self) -> Mask:
        return np.asarray(self.features["voiced"], dtype=np.bool_)

    @property
    def cents(self) -> Curve:
        return 1200 * np.log2(np.asarray(self.features["f0Hz"], dtype=np.float64) / 440) + 6900


def _shape(curves: list[Curve]) -> dict[str, Any] | None:
    """The typical change: its median length, and the median progress at evenly spaced moments."""
    if len(curves) < FEWEST_EXAMPLES:
        return None
    seconds = float(np.median([(len(curve) - 1) / FRAME_RATE for curve in curves]))
    moments = np.linspace(0, 1, SHAPE_POINTS)
    resampled = [np.interp(moments, np.linspace(0, 1, len(curve)), curve) for curve in curves]
    progress = np.clip(np.median(resampled, axis=0), -1, 2)
    return {
        "seconds": round(min(max(seconds, 1 / FRAME_RATE), LONGEST_SHAPE_SECONDS), 4),
        "progress": [round(float(value), 4) for value in progress],
    }


def _ends_at_one(curve: Curve) -> Curve:
    return (curve - curve[0]) / (curve[-1] - curve[0])


# Half a note's voiced frames are at or above its level, so both find somewhere at the level.
def _attack(progress: Curve) -> Curve | None:
    """From the last moment near silence to the first at the note's level."""
    end = int(np.flatnonzero(progress >= 0.95)[0])
    quiet = np.flatnonzero(progress[:end] <= 0.05)
    if not len(quiet):
        return None
    return _ends_at_one(progress[int(quiet[-1]) : end + 1])


def _release(progress: Curve) -> Curve | None:
    """From the last moment at the note's level to the first near silence after it."""
    start = int(np.flatnonzero(progress >= 0.95)[-1])
    quiet = np.flatnonzero(progress[start:] <= 0.05)
    if not len(quiet):
        return None
    return _ends_at_one(1 - progress[start : start + int(quiet[0]) + 1])


def _plateaus(item: Item) -> list[tuple[int, int, float]]:
    """Runs of voiced frames held on one note: first frame, last frame and median pitch."""
    cents = item.cents
    nearest = np.round(cents / 100)
    on = item.voiced & (np.abs(cents - nearest * 100) <= ON_NOTE_CENTS)
    found: list[tuple[int, int, float]] = []
    start = 0
    for frame in range(1, len(cents) + 1):
        if frame < len(cents) and on[frame] and on[start] and nearest[frame] == nearest[start]:
            continue
        if on[start] and frame - start >= PLATEAU:
            found.append((start, frame - 1, float(np.median(cents[start:frame]))))
        start = frame
    return found


@dataclass
class _Transitions:
    slurred: list[Curve]
    tongued: list[Curve]
    gaps: list[float]


def _bridged(cents: Curve, voiced: Mask) -> Curve:
    """Pitch read straight across frames the tracker could not voice, between voiced ends."""
    frames = np.arange(len(cents))
    return np.interp(frames, frames[voiced], cents[voiced])


def _transitions(items: list[Item]) -> _Transitions:
    """
    Changes between neighbouring held notes in phrases: tongued when the sound dips between them,
    slurred when it carries on. A tongued change's pitch is shaped from where it is voiced again.
    """
    found = _Transitions([], [], [])
    for item in items:
        if not item.phrase or item.articulation in NOT_TRANSITIONS:
            continue
        cents, voiced, loudness = item.cents, item.voiced, item.loudness
        plateaus = _plateaus(item)
        for (start, last, before), (first, end, after) in itertools.pairwise(plateaus):
            if round(before / 100) == round(after / 100):
                continue
            level = min(np.median(loudness[start : last + 1]), np.median(loudness[first : end + 1]))
            dip = np.flatnonzero(loudness[last + 1 : first] < level - DIP_DB)
            span = slice(last, first + 1)
            if not len(dip):
                bridged = _bridged(cents[span], voiced[span])
                found.slurred.append(_ends_at_one((bridged - before) / (after - before)))
                continue
            found.gaps.append(len(dip) / FRAME_RATE)
            after_dip = last + 2 + int(dip[-1])
            returns = after_dip + int(np.argmax(voiced[after_dip : first + 1]))
            onset = (cents[returns : first + 1] - before) / (after - before)
            onset = onset if len(onset) > 1 else np.repeat(onset, 2)
            found.tongued.append(onset + 1 - onset[-1])
    return found


@dataclass(frozen=True)
class _Note:
    item: Item
    note: int


def _named_notes(items: list[Item]) -> tuple[list[_Note], int]:
    """
    Named single notes on the pitch class of their name, at the octave their audio is in: some
    Philharmonia names are an octave above the note recorded. Also how many are off their name.
    """
    checked: list[_Note] = []
    off = 0
    for item in items:
        if item.note is None:
            continue
        tracked = float(np.median(item.cents[item.voiced])) / 100 if item.voiced.any() else None
        if tracked is None or abs((tracked - item.note + 6) % 12 - 6) > 0.5:
            off += 1
            continue
        checked.append(_Note(item, round(tracked)))
    return checked, off


def _range(notes: list[_Note]) -> tuple[int, int]:
    """
    The widest run of neighbouring notes each heard often enough. A trombone has pedal notes
    below a gap of notes it cannot play, and the conversion must not move a melody into the gap.
    """
    heard = Counter(note.note for note in notes)
    runs: list[tuple[int, int]] = []
    for midi in sorted(heard):
        if heard[midi] < FEWEST_EXAMPLES:
            continue
        if runs and runs[-1][1] == midi - 1:
            runs[-1] = (runs[-1][0], midi)
        else:
            runs.append((midi, midi))
    if not runs:
        raise StatisticsError("No note is heard often enough to measure a range")
    return max(runs, key=lambda run: run[1] - run[0])


def measure(items: list[Item]) -> dict[str, Any]:
    """Every statistic, with how many examples each rests on. Shapes too rarely seen are null."""
    named, off = _named_notes(items)
    lowest, highest = _range(named)
    notes = [note for note in named if lowest <= note.note <= highest]
    silence = float(np.median([np.percentile(item.loudness, 1) for item in items]))
    levels = [float(np.median(note.item.loudness[note.item.voiced])) for note in notes]
    if silence >= min(levels):
        raise StatisticsError("The quietest note is no louder than the silence around notes")

    attacks: list[Curve] = []
    releases: list[Curve] = []
    for note, level in zip(notes, levels, strict=True):
        progress = (note.item.loudness - silence) / (level - silence)
        attacks += [curve for curve in [_attack(progress)] if curve is not None]
        releases += [curve for curve in [_release(progress)] if curve is not None]
    transitions = _transitions(items)
    tongued = _shape(transitions.tongued)
    if tongued is not None:
        # The shortest gaps players leave, not the rests between detached notes.
        gap = float(np.percentile(transitions.gaps, 10))
        tongued["gapSeconds"] = round(min(gap, LONGEST_GAP_SECONDS), 4)

    return {
        "lowestNote": lowest,
        "highestNote": highest,
        "loudnessDb": {"min": round(min(levels), 2), "max": round(max(levels), 2)},
        "silenceDb": round(silence, 2),
        "attack": _shape(attacks),
        "release": _shape(releases),
        "transitions": {"slurred": _shape(transitions.slurred), "tongued": tongued},
        "examples": {
            "notes": len(notes),
            "outsideTheRange": len(named) - len(notes),
            "renamed": sum(note.note != note.item.note for note in named),
            "offTheirName": off,
            "attacks": len(attacks),
            "releases": len(releases),
            "slurred": len(transitions.slurred),
            "tongued": len(transitions.tongued),
        },
    }
