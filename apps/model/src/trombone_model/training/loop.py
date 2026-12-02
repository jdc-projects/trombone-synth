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


@dataclass(frozen=True)
class Takes:
    """What a model learns from, and what it is checked against."""

    train: list[Take]
    validation: list[Take]


@dataclass(frozen=True)
class Runtime:
    """
    How a run is carried out rather than what it learns: when to stop early so there is time left
    to publish, where progress is reported, and on which device.
    """

    stop_at: float = float("inf")
    log: Callable[[str], None] = print
    device: torch.device | None = None


class _Session:
    """One model's training state, which a checkpoint saves and restores exactly."""

    def __init__(self, config: Config, device: torch.device) -> None:
        settings = config.training
        self.config = config
        self.device = device
        torch.manual_seed(config.seed)
        self.voice = Voice(config).to(device)
        self.loss = spectral_loss(config.loss).to(device)
        self.optimiser = torch.optim.Adam(self.voice.parameters(), lr=settings.learning_rate)
        decay = (settings.final_learning_rate / settings.learning_rate) ** (
            1 / max(1, settings.steps)
        )
        self.schedule = torch.optim.lr_scheduler.ExponentialLR(self.optimiser, decay)
        self.generator = np.random.default_rng(config.seed)
        self.progress = Progress()
        self.started = time.monotonic()

    def resume(self, checkpoint: Path) -> None:
        saved: dict[str, Any] = torch.load(checkpoint, map_location=self.device, weights_only=True)
        if saved["config"] != self.config.to_dict():
            raise ValueError(f"{checkpoint} was made with other settings; delete it to start again")
        self.voice.load_state_dict(saved["voice"])
        self.optimiser.load_state_dict(saved["optimiser"])
        self.schedule.load_state_dict(saved["schedule"])
        self.generator.bit_generator.state = saved["generator"]
        torch.set_rng_state(saved["torch"].cpu())
        if "cuda" in saved:  # pragma: no cover - tests run without a GPU
            torch.cuda.set_rng_state_all([state.cpu() for state in saved["cuda"]])
        self.progress = Progress(**saved["progress"])
        self.started = time.monotonic() - self.progress.seconds

    def save(self, checkpoint: Path) -> None:
        self.progress.seconds = time.monotonic() - self.started
        state: dict[str, Any] = {
            "config": self.config.to_dict(),
            "voice": self.voice.state_dict(),
            "optimiser": self.optimiser.state_dict(),
            "schedule": self.schedule.state_dict(),
            "generator": self.generator.bit_generator.state,
            "torch": torch.get_rng_state(),
            "progress": asdict(self.progress),
        }
        if self.device.type == "cuda":  # pragma: no cover - tests run without a GPU
            state["cuda"] = torch.cuda.get_rng_state_all()
        checkpoint.parent.mkdir(parents=True, exist_ok=True)
        torch.save(state, checkpoint.with_suffix(".tmp"))
        checkpoint.with_suffix(".tmp").replace(checkpoint)

    def step(self, batch: Batch) -> float:
        """One optimiser step on a batch; its training loss."""
        value = _loss(self.voice, self.loss, batch.to(self.device))
        self.optimiser.zero_grad(set_to_none=True)
        value.backward()  # pyright: ignore[reportUnknownMemberType]
        nn.utils.clip_grad_norm_(self.voice.parameters(), self.config.training.gradient_clip)
        self.optimiser.step()
        self.schedule.step()
        self.progress.step += 1
        return value.item()

    def validate(self, batches: list[Batch]) -> float:
        return validate(self.voice, self.loss, batches, self.device)


def train(
    config: Config, takes: Takes, checkpoint: Path, runtime: Runtime | None = None
) -> tuple[Voice, Progress]:
    """
    Trains for `config.training.steps`, continuing from `checkpoint` if it exists, and stops early
    at the wall-clock time `runtime.stop_at` so there is time left to publish what was learned.
    """
    runtime = runtime or Runtime()
    settings = config.training
    session = _Session(config, runtime.device or choose_device())
    progress = session.progress
    if checkpoint.exists():
        session.resume(checkpoint)
        progress = session.progress
        runtime.log(f"Resumed at step {progress.step}")

    count = excerpts.frames(settings.excerpt_seconds)
    validation = excerpts.tile(takes.validation, count, settings.batch)
    session.voice.train()
    while progress.step < settings.steps:
        if time.time() >= runtime.stop_at:
            progress.stopped = f"deadline after {progress.step} of {settings.steps} steps"
            runtime.log(f"Stopping at the deadline, step {progress.step}")
            break
        batch = excerpts.sample(takes.train, count, settings.batch, session.generator)
        record: dict[str, float] = {"step": progress.step + 1, "trainLoss": session.step(batch)}
        if progress.step % settings.validate_every == 0 or progress.step == settings.steps:
            record["validationLoss"] = session.validate(validation)
        if progress.step % settings.log_every == 0 or "validationLoss" in record:
            progress.history.append(record)
            runtime.log(" ".join(f"{key} {value:.4g}" for key, value in record.items()))
        if progress.step % settings.checkpoint_every == 0:
            session.save(checkpoint)
    if not progress.history or "validationLoss" not in progress.history[-1]:
        progress.history.append(
            {"step": progress.step, "validationLoss": session.validate(validation)}
        )
    session.save(checkpoint)
    return session.voice.cpu().eval(), progress
