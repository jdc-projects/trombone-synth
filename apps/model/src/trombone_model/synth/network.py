"""The decoder that turns pitch and loudness into synthesiser controls, and the whole voice."""

import math

import torch
from torch import Tensor, nn

from trombone_model.data.features import FLOOR_DB
from trombone_model.synth import dsp
from trombone_model.synth.config import Config


def _mlp(inputs: int, hidden: int, layers: int) -> nn.Sequential:
    stack: list[nn.Module] = []
    for layer in range(layers):
        stack += [nn.Linear(inputs if layer == 0 else hidden, hidden), nn.LayerNorm(hidden)]
        stack.append(nn.LeakyReLU())
    return nn.Sequential(*stack)


def scale_f0(f0_hz: Tensor) -> Tensor:
    """MIDI note number over 127, so the network sees pitch as a player hears it."""
    return (69 + 12 * torch.log2(f0_hz.clamp_min(1.0) / 440)) / 127


def scale_loudness(loudness_db: Tensor) -> Tensor:
    return (loudness_db - FLOOR_DB) / -FLOOR_DB


class Decoder(nn.Module):
    """DDSP's decoder: an MLP per input, a GRU over time, then an MLP to every control."""

    def __init__(self, config: Config) -> None:
        super().__init__()
        network, synth = config.network, config.synth
        conditioned = len(config.voices) > 1
        self.voice = (
            nn.Embedding(len(config.voices), network.voice_embedding) if conditioned else None
        )
        width = network.voice_embedding if conditioned else 0
        self.f0 = _mlp(1, network.hidden, network.layers)
        self.loudness = _mlp(1, network.hidden, network.layers)
        self.recurrent = nn.GRU(2 * network.hidden + width, network.recurrent, batch_first=True)
        self.out = _mlp(
            network.recurrent + 2 * network.hidden + width, network.hidden, network.layers
        )
        self.harmonics = synth.harmonics
        self.controls = nn.Linear(network.hidden, 1 + synth.harmonics + synth.noise_bands)

    def forward(
        self, f0_hz: Tensor, loudness_db: Tensor, voice: Tensor
    ) -> tuple[Tensor, Tensor, Tensor]:
        """Overall amplitude, harmonic distribution and noise magnitudes for every frame."""
        hidden = [
            self.f0(scale_f0(f0_hz)[..., None]),
            self.loudness(scale_loudness(loudness_db)[..., None]),
        ]
        if self.voice is not None:
            hidden.append(self.voice(voice)[:, None].expand(-1, f0_hz.shape[1], -1))
        joined = torch.cat(hidden, -1)
        recurrent, _ = self.recurrent(joined)
        controls = dsp.scaled_sigmoid(self.controls(self.out(torch.cat([recurrent, joined], -1))))
        amplitude = controls[..., 0]
        distribution = controls[..., 1 : 1 + self.harmonics]
        noise = controls[..., 1 + self.harmonics :]
        return amplitude, distribution, noise


class Voice(nn.Module):
    """Pitch and loudness in, audio out: decoder, harmonics plus filtered noise, then the room."""

    def __init__(self, config: Config) -> None:
        super().__init__()
        self.config = config
        self.decoder = Decoder(config)
        self.room = dsp.Room(config.synth.room_seconds, config.seed)

    def voice_index(self, voice: str) -> int:
        return self.config.voices.index(voice)

    def forward(
        self,
        f0_hz: Tensor,
        loudness_db: Tensor,
        voice: Tensor,
        generator: torch.Generator | None = None,
    ) -> Tensor:
        amplitude, distribution, noise = self.decoder(f0_hz, loudness_db, voice)
        dry = dsp.harmonic(f0_hz, amplitude, distribution) + dsp.filtered_noise(noise, generator)
        return self.room(dry)


def parameters(model: nn.Module) -> int:
    return sum(math.prod(parameter.shape) for parameter in model.parameters())
