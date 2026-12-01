"""
Compare pitch trackers on the glissando recordings and on synthetic glides with known pitch, for
decision 0019. Not part of the project's environment: it was run once on a Runpod GPU pod with
Python 3.13, torch and torchaudio 2.11 (CUDA 13.0 builds), torchcrepe 0.0.24, torchfcpe 0.0.4,
pesto-pitch 2.0.1, penn 1.0.0 and librosa 1.0.1. `python compare.py`, then `python plot.py`.
"""

import json
import sys
import time
import warnings
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
import torch

warnings.filterwarnings("ignore")

import os

# The repository, or a folder holding its recordings/ on a GPU machine.
REPO = Path(os.environ.get("REPO", Path(__file__).parents[3]))
GPU = "cuda"
OUT = Path(__file__).parent / "out"  # ignored: the arrays are large
OUT.mkdir(exist_ok=True)
SR = 48_000
LOW_SR = 16_000
HOP = 64  # 4 ms at 16 kHz: 250 frames per second
FMIN, FMAX = 50.0, 1500.0


def frames_for(n48: int) -> int:
    return n48 // 192 + 1


def fit(values: np.ndarray, frames: int) -> np.ndarray:
    if len(values) >= frames:
        return values[:frames]
    return np.concatenate([values, np.repeat(values[-1:], frames - len(values))])


def run_pyin(low, frames):
    f0, voiced, _ = librosa.pyin(
        low,
        fmin=FMIN,
        fmax=FMAX,
        sr=LOW_SR,
        frame_length=1024,
        hop_length=HOP,
        center=True,
    )
    return fit(f0, frames), fit(voiced, frames) & ~np.isnan(fit(f0, frames))


def run_crepe(decoder_name):
    import torchcrepe

    decoder = {
        "viterbi": torchcrepe.decode.viterbi,
        "argmax": torchcrepe.decode.weighted_argmax,
    }[decoder_name]

    def run(low, frames):
        f0, periodicity = torchcrepe.predict(
            torch.tensor(low, dtype=torch.float32)[None],
            LOW_SR,
            HOP,
            FMIN,
            FMAX,
            "full",
            decoder=decoder,
            return_periodicity=True,
            batch_size=512,
            device=GPU,
        )
        f0, p = f0[0].cpu().numpy().astype(np.float64), periodicity[0].cpu().numpy()
        return fit(f0, frames), fit(p > 0.21, frames)

    return run


def run_fcpe(low, frames):
    import torchfcpe

    model = run_fcpe.model = getattr(
        run_fcpe, "model", None
    ) or torchfcpe.spawn_bundled_infer_model(device="cpu")
    f0 = model.infer(
        torch.tensor(low, dtype=torch.float32)[None, :, None],
        sr=LOW_SR,
        decoder_mode="local_argmax",
        threshold=0.006,
        f0_min=FMIN,
        f0_max=FMAX,
        interp_uv=False,
        output_interp_target_length=frames,
    )
    f0 = f0.squeeze().numpy().astype(np.float64)
    voiced = f0 > 0
    return np.where(voiced, f0, np.nan), voiced


def run_pesto(low, frames):
    import pesto

    _, semitones, confidence, _ = pesto.predict(
        torch.tensor(low, dtype=torch.float32),
        LOW_SR,
        step_size=4.0,
        convert_to_freq=False,
    )
    f0 = 440 * 2 ** ((semitones.numpy().astype(np.float64) - 69) / 12)
    return fit(f0, frames), fit(confidence.numpy() > 0.5, frames)


def run_penn(low, frames):
    import penn

    f0, periodicity = penn.from_audio(
        torch.tensor(low, dtype=torch.float32)[None],
        LOW_SR,
        hopsize=HOP / LOW_SR,
        fmin=FMIN,
        fmax=FMAX,
        batch_size=512,
        center="half-hop",
        gpu=0,
    )
    return fit(f0[0].cpu().numpy().astype(np.float64), frames), fit(
        periodicity[0].cpu().numpy() > 0.065, frames
    )


TRACKERS = {
    "pyin": run_pyin,
    "crepe-viterbi": run_crepe("viterbi"),
    "crepe-argmax": run_crepe("argmax"),
    "fcpe": run_fcpe,
    "pesto": run_pesto,
    "penn": run_penn,
}


def track_all(audio48):
    low = librosa.resample(audio48, orig_sr=SR, target_sr=LOW_SR)
    frames = frames_for(len(audio48))
    results, seconds = {}, {}
    for name, run in TRACKERS.items():
        start = time.perf_counter()
        f0, voiced = run(low, frames)
        seconds[name] = time.perf_counter() - start
        results[name] = (
            np.asarray(f0, dtype=np.float64),
            np.asarray(voiced, dtype=bool),
        )
    return results, seconds


def loudness(audio48):
    rms = librosa.feature.rms(
        y=audio48, frame_length=2048, hop_length=192, center=True
    )[0]
    return 20 * np.log10(np.maximum(rms, 1e-9))


# Synthetic glides: a brass-like harmonic tone sliding between known pitches.


def glide_audio(rng):
    """Steady, slow glide (4 s), quick glide (1 s), flick (0.25 s), in two registers."""
    segments = []
    for top, bottom in ((58, 52), (46, 40), (65, 59)):  # Bb3-E3, Bb2-E2, F4-B3
        for seconds in (4.0, 1.0, 0.25):
            segments += [(top, top, 0.5), (top, bottom, seconds), (bottom, bottom, 0.5)]
            segments += [(bottom, top, seconds), (top, top, 0.5), (None, None, 0.4)]
    notes = []
    for a, b, seconds in segments:
        n = round(seconds * SR)
        notes.append(np.full(n, np.nan) if a is None else np.linspace(a, b, n))
    midi = np.concatenate(notes)
    sounding = ~np.isnan(midi)
    hz = np.where(sounding, 440 * 2 ** ((np.nan_to_num(midi, nan=60) - 69) / 12), 0)
    phase = 2 * np.pi * np.cumsum(hz) / SR
    # Brass: strong harmonics up to about the 8th, falling off above.
    wave = sum(
        np.sin(k * phase) * min(1, (8 / k) ** 2) * (1 - 0.4 * (k == 1))
        for k in range(1, 30)
    )
    edges = np.convolve(sounding.astype(float), np.ones(480) / 480, mode="same")
    audio = 0.1 * edges * wave + 1e-3 * rng.standard_normal(len(wave))
    return audio, midi


def cents_error(f0, true_midi, mask):
    est = 69 + 12 * np.log2(np.maximum(f0[mask], 1e-6) / 440)
    return 100 * np.abs(est - true_midi[mask])


def evaluate_synthetic():
    audio, midi = glide_audio(np.random.default_rng(0))
    frames = frames_for(len(audio))
    truth = midi[np.minimum(np.arange(frames) * 192, len(midi) - 1)]
    sounding = ~np.isnan(truth)
    # Skip 40 ms at each edge of a sound, where trackers legitimately disagree.
    edge = np.convolve(~sounding, np.ones(21), mode="same") > 0
    inner = sounding & ~edge
    moving = inner & (np.abs(np.gradient(np.nan_to_num(truth))) > 1e-4)
    results, seconds = track_all(audio)
    report = {}
    for name, (f0, _) in results.items():
        all_err = cents_error(f0, truth, inner)
        move_err = cents_error(f0, truth, moving)
        report[name] = {
            "medianCents": round(float(np.median(all_err)), 1),
            "p95CentsGliding": round(float(np.percentile(move_err, 95)), 1),
            "maxCentsGliding": round(float(np.max(move_err)), 1),
            "framesOff50Cents": round(float(np.mean(all_err > 50)), 4),
        }
    np.save(
        OUT / "synthetic.npy", {"truth": truth, **{k: v[0] for k, v in results.items()}}
    )
    return report, seconds, len(audio) / SR


def evaluate_recordings():
    report, speed = {}, {}
    for voice in ("open", "cup", "harmon"):
        path = REPO / f"recordings/{voice}/{voice}_08_glissandi.flac"
        audio, rate = sf.read(path, dtype="float64")
        assert rate == SR
        results, seconds = track_all(audio)
        level = loudness(audio)[: len(next(iter(results.values()))[0])]
        sounding = level > np.percentile(level, 99) - 30
        cents = {
            k: 1200 * np.log2(np.maximum(v[0], 1e-6) / 55) for k, v in results.items()
        }
        consensus = np.median(np.stack([cents[k] for k in cents]), axis=0)
        voice_report = {}
        for name, (f0, voiced) in results.items():
            c = cents[name]
            both = sounding[1:] & sounding[:-1]
            jumps = np.abs(np.diff(c))[both]
            off = np.abs(c - consensus)[sounding]
            voice_report[name] = {
                "jumpsOver100CentsPerMinute": round(
                    float(np.sum(jumps > 100) / (np.sum(sounding) / 250 / 60)), 1
                ),
                "octaveErrors": round(float(np.mean(off > 600)), 4),
                "offConsensusOver50Cents": round(float(np.mean(off > 50)), 4),
                "voicedWhereSounding": round(float(np.mean(voiced[sounding])), 3),
            }
        report[voice] = voice_report
        speed[voice] = {k: round(v / (len(audio) / SR), 3) for k, v in seconds.items()}
        np.save(
            OUT / f"{voice}.npy",
            {
                "level": level,
                "sounding": sounding,
                **{k: v for k, v in results.items()},
            },
            allow_pickle=True,
        )
    return report, speed


if __name__ == "__main__":
    which = sys.argv[1:] or ["synthetic", "recordings"]
    summary = {}
    if "synthetic" in which:
        r, s, d = evaluate_synthetic()
        summary["synthetic"] = r
        summary["syntheticSecondsPerAudioSecond"] = {
            k: round(v / d, 3) for k, v in s.items()
        }
    if "recordings" in which:
        r, s = evaluate_recordings()
        summary["recordings"] = r
        summary["recordingsSecondsPerAudioSecond"] = s
    (OUT / f"summary-{'-'.join(which)}.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))
