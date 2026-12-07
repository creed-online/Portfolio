"""Attention threads data: About phrases -> their 3 most similar items in projects.embedded.json.

Same model and pooling as scripts/embed.py (fastembed all-MiniLM-L6-v2, L2-normalised), so a phrase
vector is directly comparable with the stored item embeddings (cosine = dot product).

Run: python scripts/attention.py   -> public/data/attention.json
The phrase texts must match the data-attn spans in index.html (tests/attention-data.test.mjs checks that).
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from embed import MODEL_NAME, embed_texts  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "data" / "projects.embedded.json"
OUT = ROOT / "public" / "data" / "attention.json"
TOP_K = 3

PHRASES = {
    "products": "three AI products",
    "raksh": "ran the tech and business side of Raksh India",
    "shopify": "Shopify store and B2B outreach",
    "autonomy": "systems that run on their own",
    "guardrails": "with guardrails",
    "pair": "spok1 and ARGOES",
}


def build(data: dict, phrase_vecs: np.ndarray, keys: list[str]) -> dict:
    items = data["items"]
    emb = np.array([it["embedding"] for it in items], dtype=np.float64)
    emb /= np.linalg.norm(emb, axis=1, keepdims=True)
    scores = phrase_vecs @ emb.T
    phrases = []
    for k, key in enumerate(keys):
        order = np.argsort(-scores[k], kind="stable")[:TOP_K]
        phrases.append(
            {
                "id": key,
                "text": PHRASES[key],
                "top": [{"id": items[i]["id"], "score": round(float(scores[k][i]), 3)} for i in order],
            }
        )
    return {
        "meta": {
            "model": MODEL_NAME,
            "source": "computed",
            "note": "cosine similarity of the phrase embedding with each item's stored embedding",
            "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        },
        "phrases": phrases,
    }


def main() -> None:
    data = json.loads(SRC.read_text(encoding="utf-8"))
    keys = list(PHRASES)
    vecs = embed_texts([PHRASES[k] for k in keys])
    OUT.write_text(json.dumps(build(data, vecs, keys), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
