"""
Differentiable signal processing: harmonic oscillators, filtered noise and a learned room.

Controls arrive at the frame rate, one frame every `HOP` samples with frame _n_ at sample
`HOP * n` (as in the features), and become audio of `HOP * (frames - 1)` samples.
"""

import math
from typing import Any

import torch
import torch.nn.functional as functional
from torch import Tensor, nn

from trombone_model.data.features import HOP, SAMPLE_RATE

NYQUIST = SAMPLE_RATE / 2
# torch.fft ships without type information.
_fft: Any = torch.fft


def samples(frames: int) -> int:
    return HOP * (frames - 1)


def upsample(controls: Tensor) -> Tensor:
    """[batch, frames, channels] to [batch, samples, channels], linear between frame centres."""
    frames = controls.shape[1]
    stretched = functional.interpolate(
        controls.transpose(1, 2), size=samples(frames) + 1, mode="linear", align_corners=True
    )
    return stretched[..., :-1].transpose(1, 2)


def scaled_sigmoid(x: Tensor) -> Tensor:
    """Positive, with a wide range and a gentle gradient, as DDSP uses for amplitudes."""
    return 2 * torch.sigmoid(x) ** math.log(10) + 1e-7


# Harmonics are summed a second at a time: a whole 60 s melody at once would need gigabytes.
CHUNK_FRAMES = 250


def harmonic(
    f0: Tensor, amplitude: Tensor, distribution: Tensor, chunk_frames: int = CHUNK_FRAMES
) -> Tensor:
    """
    A sum of harmonics of `f0` [batch, frames] Hz, with an overall `amplitude` [batch, frames] and
    a relative `distribution` [batch, frames, harmonics]. Harmonics at or above Nyquist are
    silenced at every sample, so nothing aliases.
    """
    count = distribution.shape[-1]
    numbers = torch.arange(1, count + 1, device=f0.device, dtype=f0.dtype)
    audible = (f0[..., None] * numbers < NYQUIST).to(distribution.dtype)
    shares = distribution * audible
    controls = amplitude[..., None] * shares / shares.sum(-1, keepdim=True).clamp_min(1e-7)
    f0_audio = upsample(f0[..., None])[..., 0]
    # Phase accumulates over the whole melody, so it is summed in double precision and wrapped
    # before the harmonic numbers multiply its rounding error.
    cycles = torch.cumsum(f0_audio.double() / SAMPLE_RATE, dim=1)
    cycles = torch.remainder(cycles - cycles[:, :1], 1.0)
    pieces: list[Tensor] = []
    frames = f0.shape[1]
    for first in range(0, frames - 1, chunk_frames):
        last = min(first + chunk_frames, frames - 1)
        span = slice(HOP * first, HOP * last)
        # Interpolation between frame centres is local, so each piece matches the whole.
        amplitudes = upsample(controls[:, first : last + 1])
        amplitudes = amplitudes * (f0_audio[:, span, None] * numbers < NYQUIST)
        phases = torch.remainder(cycles[:, span, None] * numbers.double(), 1.0)
        pieces.append((amplitudes * torch.sin(2 * math.pi * phases.to(amplitudes.dtype))).sum(-1))
    return torch.cat(pieces, 1)


def noise_filters(magnitudes: Tensor) -> Tensor:
    """
    Linear-phase impulse responses, symmetric about their centre tap, with the magnitude response
    `magnitudes` [..., bands], bands spread evenly from 0 Hz to Nyquist.
    """
    taps = 2 * (magnitudes.shape[-1] - 1)
    impulse: Tensor = _fft.irfft(torch.complex(magnitudes, torch.zeros_like(magnitudes)), n=taps)
    # A periodic window is symmetric about the centre tap too, so the filter stays linear-phase.
    return torch.roll(impulse, taps // 2, dims=-1) * torch.hann_window(
        taps, periodic=True, device=magnitudes.device, dtype=magnitudes.dtype
    )


def filtered_noise(magnitudes: Tensor, generator: torch.Generator | None = None) -> Tensor:
    """White noise shaped frame by frame by `noise_filters(magnitudes)` [batch, frames, bands]."""
    batch, frames, bands = magnitudes.shape
    taps = 2 * (bands - 1)
    impulse = noise_filters(magnitudes)
    noise = (
        torch.rand(
            batch,
            frames,
            HOP,
            generator=generator,
            device=magnitudes.device,
            dtype=magnitudes.dtype,
        )
        * 2
        - 1
    )
    size = HOP + taps - 1
    fft = 1 << (size - 1).bit_length()
    pieces: Tensor = _fft.irfft(_fft.rfft(noise, n=fft) * _fft.rfft(impulse, n=fft), n=fft)[
        ..., :size
    ]
    joined = functional.fold(
        pieces.transpose(1, 2),
        output_size=(1, HOP * (frames - 1) + size),
        kernel_size=(1, size),
        stride=(1, HOP),
    )[:, 0, 0]
    # Each block of noise is centred on its frame, and the filter delays it by half its length.
    start = HOP // 2 + taps // 2
    return joined[:, start : start + samples(frames)]


def convolve(audio: Tensor, impulse: Tensor) -> Tensor:
    """`audio` [batch, samples] through `impulse` [taps], keeping the original length."""
    length = audio.shape[-1]
    fft = 1 << (length + impulse.shape[-1] - 2).bit_length()
    wet: Tensor = _fft.irfft(_fft.rfft(audio, n=fft) * _fft.rfft(impulse, n=fft), n=fft)
    return wet[..., :length]


class Room(nn.Module):
    """
    A trainable impulse response. Its first tap is fixed at 1, so the dry sound passes through and
    the network does not have to imitate the room.
    """

    def __init__(self, seconds: float, seed: int = 0) -> None:
        super().__init__()
        taps = max(2, round(seconds * SAMPLE_RATE))
        generator = torch.Generator().manual_seed(seed)
        decay = torch.exp(-torch.arange(taps - 1) / (0.05 * SAMPLE_RATE))
        self.tail = nn.Parameter(1e-3 * torch.randn(taps - 1, generator=generator) * decay)

    def impulse(self) -> Tensor:
        return torch.cat([torch.ones(1, dtype=self.tail.dtype, device=self.tail.device), self.tail])

    def forward(self, audio: Tensor) -> Tensor:
        return convolve(audio, self.impulse())
