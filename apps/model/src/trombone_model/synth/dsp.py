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


def harmonic(f0: Tensor, amplitude: Tensor, distribution: Tensor) -> Tensor:
    """
    A sum of harmonics of `f0` [batch, frames] Hz, with an overall `amplitude` [batch, frames] and
    a relative `distribution` [batch, frames, harmonics]. Harmonics at or above Nyquist are
    silenced at every sample, so nothing aliases.
    """
    count = distribution.shape[-1]
    numbers = torch.arange(1, count + 1, device=f0.device, dtype=f0.dtype)
    audible = (f0[..., None] * numbers < NYQUIST).to(distribution.dtype)
    shares = distribution * audible
    shares = shares / shares.sum(-1, keepdim=True).clamp_min(1e-7)
    f0_audio = upsample(f0[..., None])[..., 0]
    amplitudes = upsample(amplitude[..., None] * shares)
    amplitudes = amplitudes * (f0_audio[..., None] * numbers < NYQUIST)
    # Phase accumulates over the whole melody, so it is summed in double precision and wrapped
    # before the harmonic numbers multiply its rounding error.
    cycles = torch.cumsum(f0_audio.double() / SAMPLE_RATE, dim=1)
    cycles = torch.remainder(cycles - cycles[:, :1], 1.0)
    phases = torch.remainder(cycles[..., None] * numbers.double(), 1.0).to(amplitudes.dtype)
    return (amplitudes * torch.sin(2 * math.pi * phases)).sum(-1)


def filtered_noise(magnitudes: Tensor, generator: torch.Generator | None = None) -> Tensor:
    """
    White noise shaped frame by frame by linear-phase filters whose magnitude response is
    `magnitudes` [batch, frames, bands], bands spread evenly from 0 Hz to Nyquist.
    """
    batch, frames, bands = magnitudes.shape
    taps = 2 * (bands - 1)
    impulse: Tensor = _fft.irfft(torch.complex(magnitudes, torch.zeros_like(magnitudes)), n=taps)
    impulse = torch.roll(impulse, taps // 2, dims=-1) * torch.hann_window(
        taps, periodic=False, device=magnitudes.device, dtype=magnitudes.dtype
    )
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
