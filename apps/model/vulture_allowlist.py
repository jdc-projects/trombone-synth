"""
What vulture cannot see being used, each with the reason, in vulture's own whitelist format: a bare
mention of a name marks it as used. vulture reads this file beside the code.
"""

from tests.conftest import pytest_configure, pytest_unconfigure
from trombone_model.synth.dsp import Room
from trombone_model.synth.network import Decoder, Voice

# PyTorch calls a module's `forward` when the module itself is called.
Room.forward
Decoder.forward
Voice.forward

# pytest calls its hooks by name.
pytest_configure
pytest_unconfigure

# pytest passes a fixture's scope function its arguments by name, needed or not.
fixture_name
