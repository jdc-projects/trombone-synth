"""Plots of each tracker over the glissando takes' spectrograms, and over the synthetic glides."""

import sys
from pathlib import Path

import librosa
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import soundfile as sf

REPO = Path(__file__).parents[3]
HERE = Path(__file__).parent
OUT = HERE / "out"
NAMES = ["pyin", "fcpe", "crepe-viterbi", "crepe-argmax", "pesto", "penn"]
COLOURS = dict(
    zip(NAMES, ["#d62728", "#1f77b4", "#2ca02c", "#9467bd", "#ff7f0e", "#8c564b"])
)


def spectrogram(audio):
    spec = np.abs(librosa.stft(audio, n_fft=8192, hop_length=960)) ** 2
    freqs = librosa.fft_frequencies(sr=48000, n_fft=8192)
    keep = (freqs >= 50) & (freqs <= 1500)
    db = librosa.power_to_db(spec[keep], ref=np.max, top_db=70)
    return db, freqs[keep], len(audio) / 48000


def voice_plot(voice, span=None, suffix=""):
    data = np.load(OUT / f"{voice}.npy", allow_pickle=True).item()
    audio, _ = sf.read(REPO / f"recordings/{voice}/{voice}_08_glissandi.flac")
    db, freqs, seconds = spectrogram(audio)
    sounding = data["sounding"]
    fig, axes = plt.subplots(len(NAMES), 1, figsize=(16, 2.6 * len(NAMES)), sharex=True)
    for axis, name in zip(axes, NAMES):
        f0, _ = data[name]
        t = np.arange(len(f0)) / 250
        axis.imshow(
            db,
            origin="lower",
            aspect="auto",
            extent=[0, seconds, freqs[0], freqs[-1]],
            cmap="Greys",
        )
        axis.set_yscale("log")
        shown = np.where(sounding, f0, np.nan)
        axis.plot(t, shown, ".", ms=1.2, color=COLOURS[name])
        axis.set_ylim(60, 1200)
        axis.set_ylabel(f"{name}\nHz")
        if span:
            axis.set_xlim(*span)
    axes[-1].set_xlabel("seconds")
    fig.suptitle(
        f"{voice}_08_glissandi: pitch where sounding, over the spectrogram{suffix}"
    )
    fig.tight_layout()
    fig.savefig(
        OUT
        / f"{voice}{'-' + suffix.strip(' ,').replace(' ', '-') if suffix else ''}.png",
        dpi=60,
    )
    plt.close(fig)


def synthetic_plot():
    data = np.load(OUT / "synthetic.npy", allow_pickle=True).item()
    truth = data.pop("truth")
    t = np.arange(len(truth)) / 250
    fig, axes = plt.subplots(len(NAMES), 1, figsize=(16, 2.2 * len(NAMES)), sharex=True)
    for axis, name in zip(axes, NAMES):
        est = 69 + 12 * np.log2(np.maximum(data[name], 1e-6) / 440)
        error = 100 * (est - truth)
        axis.plot(t, error, lw=0.6, color=COLOURS[name])
        axis.set_ylim(-60, 60)
        axis.axhline(0, color="k", lw=0.4)
        axis.set_ylabel(f"{name}\ncents off")
    axes[-1].set_xlabel("seconds")
    fig.suptitle(
        "Synthetic glides (4 s, 1 s, 0.25 s, three registers): error against the known pitch"
    )
    fig.tight_layout()
    fig.savefig(OUT / "synthetic.png", dpi=60)
    plt.close(fig)


if __name__ == "__main__":
    synthetic_plot()
    for voice in ("open", "cup", "harmon"):
        voice_plot(voice)
    if len(sys.argv) > 1:
        voice, start, end = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
        voice_plot(voice, (start, end), f" , {start:g}-{end:g} s")
