"""Client package. `MockFloodgateClient` (benchmark test double) is loaded on first use."""
from importlib import import_module

from client.base import BaseLLMClient
from client.floodgate import FloodgateClient

__all__ = ["BaseLLMClient", "FloodgateClient", "MockFloodgateClient"]


def __getattr__(name):
    if name == "MockFloodgateClient":
        return import_module("client.mock_client").MockFloodgateClient
    raise AttributeError(f"module 'client' has no attribute {name!r}")
