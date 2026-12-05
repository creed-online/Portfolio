"""Offline pipeline: projects.json -> embeddings -> 3D positions -> clusters.

Run: python scripts/embed.py   (see scripts/README.md)
"""
from __future__ import annotations

import argparse
import json
import sys
import warnings
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
DIMS = 384
ROOT = Path(__file__).resolve().parent.parent
NAMES_FILE = Path(__file__).resolve().parent / "cluster_names.json"


def build_text(item: dict) -> str:
    """Text that gets embedded: title + summary + description + tags."""
    parts = [item.get("title", ""), item.get("summary", ""), item.get("description", ""), ", ".join(item.get("tags", []))]
    return ". ".join(p.strip() for p in parts if p and p.strip())


def l2_normalize(x: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(x, axis=1, keepdims=True)
    return x / np.where(norms == 0, 1, norms)


def embed_texts(texts: list[str]) -> np.ndarray:
    from fastembed import TextEmbedding

    model = TextEmbedding(MODEL_NAME)
    vecs = np.array(list(model.embed(texts)), dtype=np.float64)
    return l2_normalize(vecs)


def normalize_positions(pos: np.ndarray) -> np.ndarray:
    """Centre on the bounding box and scale so the largest axis spans [-1, 1]."""
    pos = np.asarray(pos, dtype=np.float64)
    lo, hi = pos.min(axis=0), pos.max(axis=0)
    centred = pos - (lo + hi) / 2
    half = float((hi - lo).max()) / 2
    return centred / half if half > 0 else centred


def _pca(emb: np.ndarray) -> np.ndarray:
    from sklearn.decomposition import PCA

    n_comp = min(3, emb.shape[0], emb.shape[1])
    out = PCA(n_components=n_comp).fit_transform(emb)
    if n_comp < 3:
        out = np.hstack([out, np.zeros((out.shape[0], 3 - n_comp))])
    return out


def reduce(emb: np.ndarray, method: str = "umap", seed: int = 42) -> tuple[np.ndarray, str]:
    """Reduce to 3D. Returns (positions, method actually used)."""
    n = emb.shape[0]
    if method == "umap":
        try:
            import umap

            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                pos = umap.UMAP(
                    n_components=3,
                    metric="cosine",
                    n_neighbors=max(2, min(5, n - 1)),
                    min_dist=0.3,
                    random_state=seed,
                    init="random" if n < 10 else "spectral",
                ).fit_transform(emb)
            if not np.all(np.isfinite(pos)):
                raise ValueError("UMAP produced non-finite values")
            return normalize_positions(pos), "umap"
        except Exception as exc:  # small n etc. -> PCA
            print(f"UMAP failed ({exc!r}); falling back to PCA", file=sys.stderr)
    return normalize_positions(_pca(emb)), "pca"


def cluster(emb: np.ndarray, k: int = 4, seed: int = 42) -> np.ndarray:
    from sklearn.cluster import KMeans

    k = max(1, min(k, emb.shape[0]))
    return KMeans(n_clusters=k, n_init=10, random_state=seed).fit_predict(emb)


def name_clusters(items: list[dict], labels, overrides: dict | None = None) -> list[dict]:
    """Name = most frequent tag in the cluster (ties -> alphabetical), unless overridden."""
    overrides = {str(k): v for k, v in (overrides or {}).items()}
    out = []
    for cid in sorted({int(l) for l in labels}):
        members = [it for it, l in zip(items, labels) if int(l) == cid]
        counts = Counter(t for it in members for t in it.get("tags", []))
        auto = min(counts, key=lambda t: (-counts[t], t)) if counts else f"Cluster {cid}"
        out.append({"id": cid, "name": overrides.get(str(cid), auto), "size": len(members)})
    return out


def build_output(items, positions, labels, embeddings, clusters, method, seed, generated_at=None) -> dict:
    return {
        "meta": {
            "model": MODEL_NAME,
            "dims": DIMS,
            "method": method,
            "seed": seed,
            "generatedAt": generated_at or datetime.now(timezone.utc).isoformat(timespec="seconds"),
        },
        "clusters": clusters,
        "items": [
            {
                **it,
                "position": [round(float(v), 4) for v in positions[i]],
                "cluster": int(labels[i]),
                "embedding": [round(float(v), 5) for v in embeddings[i]],
            }
            for i, it in enumerate(items)
        ],
    }


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--input", default=str(ROOT / "public/data/projects.json"))
    ap.add_argument("--output", default=str(ROOT / "public/data/projects.embedded.json"))
    ap.add_argument("--method", choices=["umap", "pca"], default="umap")
    ap.add_argument("--clusters", type=int, default=4)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args(argv)

    items = json.loads(Path(args.input).read_text(encoding="utf-8"))
    emb = embed_texts([build_text(it) for it in items])
    pos, used = reduce(emb, args.method, args.seed)
    labels = cluster(emb, args.clusters, args.seed)
    overrides = json.loads(NAMES_FILE.read_text(encoding="utf-8")) if NAMES_FILE.exists() else None
    clusters = name_clusters(items, labels, overrides)
    out = build_output(items, pos, labels, emb, clusters, used, args.seed)
    Path(args.output).write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {len(items)} items, clusters: {[c['name'] for c in clusters]} ({used}) -> {args.output}")


if __name__ == "__main__":
    main()
