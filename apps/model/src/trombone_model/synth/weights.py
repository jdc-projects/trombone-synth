"""`model.safetensors`: the weights, carrying the settings needed to rebuild the voice."""

import json
from pathlib import Path
from typing import Any

import numpy as np
import torch
from safetensors import safe_open
from safetensors.torch import load as load_tensors
from safetensors.torch import save as save_tensors

from trombone_model.data.features import Audio, Curve
from trombone_model.synth import config as settings
from trombone_model.synth.network import Voice


def save(voice: Voice, path: Path) -> None:
    tensors = {
        name: tensor.detach().cpu().contiguous() for name, tensor in voice.state_dict().items()
    }
    path.write_bytes(save_tensors(tensors, metadata={"config": json.dumps(voice.config.to_dict())}))


def load_voice(path: Path) -> Voice:
    # safetensors' reader is native code without type information.
    reader: Any = safe_open(path, framework="pt")
    with reader as file:
        metadata: dict[str, str] = file.metadata()
    voice = Voice(settings.from_dict(json.loads(metadata["config"])))
    voice.load_state_dict(load_tensors(path.read_bytes()))
    return voice.eval()


@torch.inference_mode()
def render(voice: Voice, voice_id: str, f0_hz: Curve, loudness_db: Curve) -> Audio:
    """
    One melody's audio, `HOP` samples per frame: the last frame is held for one more hop, so the
    audio covers every frame it was given.
    """
    device = next(voice.parameters()).device
    f0 = torch.as_tensor(np.append(f0_hz, f0_hz[-1]), dtype=torch.float32, device=device)[None]
    loudness = torch.as_tensor(
        np.append(loudness_db, loudness_db[-1]), dtype=torch.float32, device=device
    )[None]
    index = torch.tensor([voice.voice_index(voice_id)], device=device)
    generator = torch.Generator(device).manual_seed(0)
    audio = voice(f0, loudness, index, generator)[0]
    return audio.double().cpu().numpy()
