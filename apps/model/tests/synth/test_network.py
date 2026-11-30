from dataclasses import replace
from pathlib import Path

import numpy as np
import pytest
import torch

from tests import tiny
from trombone_model.data.features import HOP
from trombone_model.synth import weights
from trombone_model.synth.network import Voice, parameters, scale_f0, scale_loudness


def curves(frames: int, batch: int = 2) -> tuple[torch.Tensor, torch.Tensor]:
    return torch.full((batch, frames), 220.0), torch.full((batch, frames), -30.0)


def test_renders_audio_for_every_hop_between_frames() -> None:
    voice = Voice(tiny.config())
    f0, loudness = curves(11)
    audio = voice(f0, loudness, torch.zeros(2, dtype=torch.long))
    assert audio.shape == (2, 10 * HOP)
    assert torch.isfinite(audio).all()


def test_scales_inputs_to_about_zero_to_one() -> None:
    assert float(scale_f0(torch.tensor(440.0))) == pytest.approx(69 / 127)
    assert float(scale_loudness(torch.tensor(-120.0))) == 0
    assert float(scale_loudness(torch.tensor(0.0))) == 1


def test_a_single_voice_model_has_no_voice_embedding() -> None:
    assert Voice(tiny.config()).decoder.voice is None


def test_conditions_on_the_voice_when_there_are_several() -> None:
    config = replace(tiny.config(), voices=("open", "cup", "harmon"))
    voice = Voice(config).eval()
    f0, loudness = curves(11, batch=1)
    rendered = [
        voice(f0, loudness, torch.tensor([index]), torch.Generator().manual_seed(0))
        for index in range(3)
    ]
    assert not torch.allclose(rendered[0], rendered[1])
    assert voice.voice_index("harmon") == 2
    assert parameters(voice) > parameters(Voice(tiny.config()))


def test_exported_weights_load_back_identically(tmp_path: Path) -> None:
    voice = Voice(tiny.config()).eval()
    weights.save(voice, tmp_path / "model.safetensors")
    loaded = weights.load_voice(tmp_path / "model.safetensors")
    assert loaded.config == voice.config
    f0 = np.linspace(200, 300, 50)
    loudness = np.full(50, -25.0)
    before = weights.render(voice, "professional", f0, loudness)
    after = weights.render(loaded, "professional", f0, loudness)
    assert before.shape == (50 * HOP,)
    np.testing.assert_array_equal(before, after)
    for name, tensor in voice.state_dict().items():
        assert torch.equal(tensor, loaded.state_dict()[name])
