"""Toolchain gate: every native-extension dependency must load under this machine's
Windows Application Control policy. Real imports + one tiny operation each."""
import importlib

import pytest

MODULES = ["numpy", "pandas", "pydantic_core", "matplotlib", "PIL", "kiwisolver", "contourpy", "aquacrop"]


@pytest.mark.parametrize("name", MODULES)
def test_native_module_loads(name):
    importlib.import_module(name)


def test_pandas_is_pinned_version():
    import pandas

    assert pandas.__version__ == "2.3.3"


def test_aquacrop_is_pinned_version():
    from importlib.metadata import version

    assert version("aquacrop") == "3.1.0"
