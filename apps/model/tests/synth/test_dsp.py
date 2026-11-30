import numpy as np
import pytest
import torch

from trombone_model.data import features
from trombone_model.data.features import HOP, SAMPLE_RATE
from trombone_model.synth import dsp

FRAMES = 251  # one second


def spectrum(audio: torch.Tensor) -> tuple[np.ndarray, np.ndarray]:
    signal = audio.double().numpy()
    window = np.hanning(len(signal))
    power = np.abs(np.fft.rfft(signal * window)) ** 2
    return np.fft.rfftfreq(len(signal), 1 / SAMPLE_RATE), power


def steady(hz: float, harmonics: int) -> torch.Tensor:
    f0 = torch.full((1, FRAMES), hz)
    return dsp.harmonic(f0, torch.full((1, FRAMES), 0.5), torch.ones(1, FRAMES, harmonics))[0]


def test_upsamples_between_frame_centres() -> None:
    controls = torch.tensor([[[0.0], [1.0], [3.0]]])
    audio = dsp.upsample(controls)[0, :, 0]
    assert audio.shape == (2 * HOP,)
    assert audio[0] == 0
    assert audio[HOP] == 1
    assert audio[HOP // 2] == pytest.approx(0.5)
    assert audio[-1] == pytest.approx(3 - 2 / HOP)


def test_a_known_f0_yields_that_pitch() -> None:
    audio = steady(220.0, 20)
    assert audio.shape == (dsp.samples(FRAMES),)
    f0, voiced = features.pitch(audio.double().numpy())
    assert voiced[20:-20].all()
    assert np.median(f0[voiced]) == pytest.approx(220.0, rel=0.003)
    frequencies, power = spectrum(audio)
    strong = frequencies[power > 1e-3 * power.max()]
    assert np.abs(strong / 220 - np.round(strong / 220)).max() < 0.02
    assert strong.min() == pytest.approx(220.0, abs=3)


def test_nothing_is_made_above_nyquist() -> None:
    # 21 harmonics of 1100 Hz fit below 24 kHz; the 22nd would fold back to 23.8 kHz.
    frequencies, power = spectrum(steady(1100.0, 150))

    def near(hz: float) -> float:
        return float(power[np.abs(frequencies - hz) < 30].max())

    assert near(23_100) > 1e6 * near(23_800)
    assert near(1100) > 1e6 * near(550)


def test_harmonics_crossing_nyquist_fall_silent_mid_glide() -> None:
    f0 = torch.linspace(1000.0, 1300.0, FRAMES)[None]
    audio = dsp.harmonic(f0, torch.full((1, FRAMES), 0.5), torch.ones(1, FRAMES, 30))[0]
    late = audio[-SAMPLE_RATE // 10 :]
    frequencies, power = spectrum(late)
    # At about 1300 Hz only 18 harmonics remain; the 19th, at 24.7 kHz, must not alias to 23.3.
    assert power[frequencies > 23_600].max() < 1e-6 * power.max()


def test_amplitude_follows_its_control() -> None:
    quiet = steady(220.0, 4)
    loud = dsp.harmonic(
        torch.full((1, FRAMES), 220.0), torch.full((1, FRAMES), 1.0), torch.ones(1, FRAMES, 4)
    )[0]
    assert float(loud.abs().max()) == pytest.approx(2 * float(quiet.abs().max()), rel=1e-4)


def test_phase_stays_clean_over_a_long_melody() -> None:
    frames = 250 * 60 + 1
    f0 = torch.full((1, frames), 1000.0)
    audio = dsp.harmonic(f0, torch.ones(1, frames), torch.ones(1, frames, 20))[0]
    expected = (
        sum(
            np.sin(
                2 * np.pi * 1000.0 * k * np.arange(59 * SAMPLE_RATE, 60 * SAMPLE_RATE) / SAMPLE_RATE
            )
            for k in range(1, 21)
        )
        / 20
    )
    assert np.abs(audio[59 * SAMPLE_RATE :].double().numpy() - expected).max() < 1e-3


def test_noise_follows_its_filter() -> None:
    bands = 65
    magnitudes = torch.zeros(1, FRAMES, bands)
    magnitudes[..., :9] = 1.0  # below about 3 kHz
    noise = dsp.filtered_noise(magnitudes, torch.Generator().manual_seed(0))[0]
    assert noise.shape == (dsp.samples(FRAMES),)
    frequencies, power = spectrum(noise)
    assert power[frequencies > 6000].mean() < 1e-3 * power[frequencies < 2500].mean()


def test_noise_is_silent_where_its_filter_is_closed() -> None:
    magnitudes = torch.ones(1, FRAMES, 17)
    magnitudes[:, 100:] = 0.0
    noise = dsp.filtered_noise(magnitudes, torch.Generator().manual_seed(0))[0]
    assert noise[: 90 * HOP].abs().max() > 0.1
    assert noise[102 * HOP :].abs().max() == 0


def test_a_room_starts_as_the_dry_sound() -> None:
    room = dsp.Room(0.1)
    assert room.impulse()[0] == 1
    with torch.no_grad():
        room.tail.zero_()
    audio = torch.randn(2, 1000)
    assert torch.allclose(room(audio), audio, atol=1e-5)


def test_a_room_echoes_within_the_audio_length() -> None:
    room = dsp.Room(0.01)
    with torch.no_grad():
        room.tail.zero_()
        room.tail[99] = 0.5
    click = torch.zeros(1, 1000)
    click[0, 0] = 1
    wet = room(click)[0].detach()
    assert wet.shape == (1000,)
    assert float(wet[0]) == pytest.approx(1)
    assert float(wet[100]) == pytest.approx(0.5)
    assert wet[1:100].abs().max() < 1e-5


def test_synthesising_in_pieces_matches_all_at_once() -> None:
    frames = 601
    f0 = torch.linspace(100.0, 900.0, frames)[None]
    amplitude = torch.rand(1, frames, generator=torch.Generator().manual_seed(1))
    distribution = torch.rand(1, frames, 40, generator=torch.Generator().manual_seed(2))
    whole = dsp.harmonic(f0, amplitude, distribution, chunk_frames=frames)
    pieces = dsp.harmonic(f0, amplitude, distribution, chunk_frames=7)
    # Only float32 rounding of the interpolation differs.
    assert torch.allclose(whole, pieces, atol=1e-4)


def test_noise_filters_are_linear_phase() -> None:
    # Smooth responses, which the window keeps; it only blurs sharp ones.
    magnitudes = torch.stack([torch.linspace(1, 0, 65), torch.linspace(0.2, 1, 65) ** 2])
    impulse = dsp.noise_filters(magnitudes)
    assert torch.allclose(impulse[:, 1:64], impulse[:, 65:].flip(-1), atol=1e-7)
    response = np.abs(np.fft.rfft(np.roll(impulse.numpy(), -64, axis=-1)))
    np.testing.assert_allclose(response[:, 1:-1], magnitudes.numpy()[:, 1:-1], atol=0.02)
