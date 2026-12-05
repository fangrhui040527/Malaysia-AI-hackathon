"""Local sentence embeddings (all-MiniLM-L6-v2, ONNX) for report search and coach memory.
Run `python -m scripts.setup_embedder` once; without the model, text search is off and the rest still works."""
import logging
from pathlib import Path

import numpy as np

log = logging.getLogger(__name__)
DEFAULT_DIR = Path(__file__).resolve().parents[1] / "models" / "embedder"
MAX_TOKENS = 256


class Embedder:
    dim = 384

    def __init__(self, model_dir=DEFAULT_DIR):
        import onnxruntime as ort
        from tokenizers import Tokenizer
        model_dir = Path(model_dir)
        self.tokenizer = Tokenizer.from_file(str(model_dir / "tokenizer.json"))
        self.tokenizer.enable_truncation(MAX_TOKENS)
        self.tokenizer.enable_padding(pad_id=0, pad_token="[PAD]")
        self.session = ort.InferenceSession(str(model_dir / "model.onnx"), providers=["CPUExecutionProvider"])
        self.inputs = {i.name for i in self.session.get_inputs()}

    def embed(self, texts: list[str]) -> np.ndarray:
        """(n, 384) float32, L2-normalised: mean of token vectors over the attention mask."""
        enc = self.tokenizer.encode_batch(list(texts))
        ids = np.array([e.ids for e in enc], dtype=np.int64)
        mask = np.array([e.attention_mask for e in enc], dtype=np.int64)
        feed = {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)}
        hidden = self.session.run(None, {k: v for k, v in feed.items() if k in self.inputs})[0]
        m = mask[..., None].astype(np.float32)
        pooled = (hidden * m).sum(axis=1) / np.clip(m.sum(axis=1), 1e-9, None)
        return (pooled / np.linalg.norm(pooled, axis=1, keepdims=True)).astype(np.float32)


def load_embedder(model_dir=DEFAULT_DIR) -> Embedder | None:
    model_dir = Path(model_dir)
    if not (model_dir / "model.onnx").exists() or not (model_dir / "tokenizer.json").exists():
        log.info("Report search is off: run python -m scripts.setup_embedder")
        return None
    try:
        return Embedder(model_dir)
    except Exception:
        log.exception("Report search is off: the embedder failed to load")
        return None
