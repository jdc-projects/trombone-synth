"""
What vulture cannot see being used, each with the reason, in vulture's own whitelist format: a bare
mention of a name marks it as used. vulture reads this file beside the code.
"""

from tests.conftest import pytest_configure, pytest_unconfigure
from tests.data.test_dataset import quick_tracker
from trombone_model.synth.dsp import Room
from trombone_model.synth.network import Decoder, Voice

# PyTorch calls a module's `forward` when the module itself is called.
Room.forward
Decoder.forward
Voice.forward

# pytest calls its hooks by name, and an autouse fixture before every test in its module.
pytest_configure
pytest_unconfigure
quick_tracker

# pytest passes a fixture's scope function its arguments by name, needed or not.
fixture_name
