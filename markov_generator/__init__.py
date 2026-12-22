"""Markov Text Generator public API."""
from .core import MarkovModel, detokenize, model_report, tokenize, train, train_from_file
__all__ = ["MarkovModel", "detokenize", "model_report", "tokenize", "train", "train_from_file"]
__version__ = "1.0.0"
