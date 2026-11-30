"""Training: resumable from its last checkpoint, and stopping cleanly at a deadline."""

import time
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import torch
from auraloss.freq import MultiResolutionSTFTLoss
from torch import Tensor, nn

from trombone_model.synth.config import Config, LossConfig
from trombone_model.synth.network import Voice
from trombone_model.training import excerpts
from trombone_model.training.excerpts import Batch, Take


def spectral_loss(config: LossConfig) -> nn.Module:
    """Multi-resolution STFT loss on linear and log magnitudes, windows overlapping by 75 %."""
    return MultiResolutionSTFTLoss(
        fft_sizes=list(config.fft_sizes),
        hop_sizes=[size // 4 for size in config.fft_sizes],
        win_lengths=list(config.fft_sizes),
        w_sc=0.0,
        w_log_mag=config.log_magnitude,
        w_lin_mag=config.linear_magnitude,
    )


@dataclass
class Progress:
    step: int = 0
    seconds: float = 0.0
    history: list[dict[str, float]] = field(default_factory=lambda: [])
    stopped: str = "finished"


def choose_device(wanted: str = "auto") -> torch.device:
    """`cuda` refuses to fall back, so a paid GPU run never trains on its CPU by mistake."""
    if wanted == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("CUDA was required but is not available")
    if wanted == "auto":
        wanted = "cuda" if torch.cuda.is_available() else "cpu"
    return torch.device(wanted)


def _loss(
    voice: Voice, loss: nn.Module, batch: Batch, generator: torch.Generator | None = None
) -> Tensor:
    made = voice(batch.f0_hz, batch.loudness_db, batch.voice, generator)
    value: Tensor = loss(made[:, None], batch.audio[:, None])
    return value


@torch.no_grad()
def validate(
    voice: Voice, loss: nn.Module, batches: list[Batch], device: torch.device, seed: int = 0
) -> float:
    """The same excerpts and the same noise every time, so validation losses compare exactly."""
    voice.eval()
    generator = torch.Generator(device).manual_seed(seed)
    total = sum(
        float(_loss(voice, loss, batch.to(device), generator)) * len(batch.voice)
        for batch in batches
    )
    voice.train()
    return total / max(1, sum(len(batch.voice) for batch in batches))


def train(
    config: Config,
    train_takes: list[Take],
    validation_takes: list[Take],
    checkpoint: Path,
    stop_at: float = float("inf"),
    log: Callable[[str], None] = print,
    on: torch.device | None = None,
) -> tuple[Voice, Progress]:
    """
    Trains for `config.training.steps`, continuing from `checkpoint` if it exists, and stops early
    at the wall-clock time `stop_at` so there is time left to publish what was learned.
    """
    settings = config.training
    device = on or choose_device()
    torch.manual_seed(config.seed)
    voice = Voice(config).to(device)
    loss = spectral_loss(config.loss).to(device)
    optimiser = torch.optim.Adam(voice.parameters(), lr=settings.learning_rate)
    decay = (settings.final_learning_rate / settings.learning_rate) ** (1 / max(1, settings.steps))
    schedule = torch.optim.lr_scheduler.ExponentialLR(optimiser, decay)
    generator = np.random.default_rng(config.seed)
    progress = Progress()
    if checkpoint.exists():
        saved: dict[str, Any] = torch.load(checkpoint, map_location=device, weights_only=True)
        if saved["config"] != config.to_dict():
            raise ValueError(f"{checkpoint} was made with other settings; delete it to start again")
        voice.load_state_dict(saved["voice"])
        optimiser.load_state_dict(saved["optimiser"])
        schedule.load_state_dict(saved["schedule"])
        generator.bit_generator.state = saved["generator"]
        torch.set_rng_state(saved["torch"].cpu())
        if "cuda" in saved:  # pragma: no cover - tests run without a GPU
            torch.cuda.set_rng_state_all([state.cpu() for state in saved["cuda"]])
        progress = Progress(**saved["progress"])
        log(f"Resumed at step {progress.step}")

    count = excerpts.frames(settings.excerpt_seconds)
    validation = excerpts.tile(validation_takes, count, settings.batch)
    started = time.monotonic() - progress.seconds

    def save() -> None:
        progress.seconds = time.monotonic() - started
        state: dict[str, Any] = {
            "config": config.to_dict(),
            "voice": voice.state_dict(),
            "optimiser": optimiser.state_dict(),
            "schedule": schedule.state_dict(),
            "generator": generator.bit_generator.state,
            "torch": torch.get_rng_state(),
            "progress": asdict(progress),
        }
        if device.type == "cuda":  # pragma: no cover - tests run without a GPU
            state["cuda"] = torch.cuda.get_rng_state_all()
        checkpoint.parent.mkdir(parents=True, exist_ok=True)
        torch.save(state, checkpoint.with_suffix(".tmp"))
        checkpoint.with_suffix(".tmp").replace(checkpoint)

    voice.train()
    while progress.step < settings.steps:
        if time.time() >= stop_at:
            progress.stopped = f"deadline after {progress.step} of {settings.steps} steps"
            log(f"Stopping at the deadline, step {progress.step}")
            break
        batch = excerpts.sample(train_takes, count, settings.batch, generator).to(device)
        value = _loss(voice, loss, batch)
        optimiser.zero_grad(set_to_none=True)
        value.backward()  # pyright: ignore[reportUnknownMemberType]
        nn.utils.clip_grad_norm_(voice.parameters(), settings.gradient_clip)
        optimiser.step()
        schedule.step()
        progress.step += 1
        record: dict[str, float] = {"step": progress.step, "trainLoss": value.item()}
        if progress.step % settings.validate_every == 0 or progress.step == settings.steps:
            record["validationLoss"] = validate(voice, loss, validation, device)
        if progress.step % settings.log_every == 0 or "validationLoss" in record:
            progress.history.append(record)
            log(" ".join(f"{key} {value:.4g}" for key, value in record.items()))
        if progress.step % settings.checkpoint_every == 0:
            save()
    if not progress.history or "validationLoss" not in progress.history[-1]:
        progress.history.append(
            {"step": progress.step, "validationLoss": validate(voice, loss, validation, device)}
        )
    save()
    return voice.cpu().eval(), progress
