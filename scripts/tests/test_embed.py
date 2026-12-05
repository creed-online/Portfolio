import json
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import embed  # noqa: E402


def make_items(n=12):
    themes = [["LLM", "RAG"], ["React", "Node"], ["Python", "Data"], ["Docker", "DevOps"]]
    return [
        {"id": f"i{i}", "title": f"T{i}", "summary": "s", "description": "d", "tags": themes[i % 4] + ["x"],
         "links": {"demo": "", "github": ""}, "year": 2024, "kind": "project"}
        for i in range(n)
    ]


def fake_embeddings(n=12, seed=0):
    rng = np.random.default_rng(seed)
    centers = rng.normal(size=(4, embed.DIMS))
    x = np.array([centers[i % 4] + 0.1 * rng.normal(size=embed.DIMS) for i in range(n)])
    return embed.l2_normalize(x)


def test_build_text():
    t = embed.build_text({"title": "A", "summary": "B", "description": "C", "tags": ["x", "y"]})
    assert all(s in t for s in ["A", "B", "C", "x, y"])


def test_normalize_positions_bounds():
    p = embed.normalize_positions(np.random.default_rng(1).normal(size=(10, 3)) * 7 + 3)
    assert p.min() >= -1 - 1e-9 and p.max() <= 1 + 1e-9
    assert np.isclose(np.abs(p).max(), 1.0)


def test_normalize_positions_degenerate():
    assert np.all(embed.normalize_positions(np.ones((3, 3))) == 0)


@pytest.mark.parametrize("method", ["umap", "pca"])
def test_reduce_shape(method):
    pos, used = embed.reduce(fake_embeddings(), method, 42)
    assert pos.shape == (12, 3) and used == method
    assert np.abs(pos).max() <= 1 + 1e-9


def test_pca_fallback(monkeypatch):
    import umap

    def boom(*a, **k):
        raise RuntimeError("nope")

    monkeypatch.setattr(umap, "UMAP", boom)
    pos, used = embed.reduce(fake_embeddings(), "umap", 42)
    assert used == "pca" and pos.shape == (12, 3)


def test_reduce_tiny_input():
    pos, used = embed.reduce(fake_embeddings(2), "umap", 42)
    assert pos.shape == (2, 3) and np.abs(pos).max() <= 1 + 1e-9


def test_cluster_and_names():
    items, emb = make_items(), fake_embeddings()
    labels = embed.cluster(emb, 4, 42)
    assert len(set(labels)) == 4
    names = embed.name_clusters(items, labels)
    assert sum(c["size"] for c in names) == 12
    assert all(c["name"] for c in names)


def test_cluster_k_capped():
    assert len(set(embed.cluster(fake_embeddings(3), 10, 42))) <= 3


def test_name_ties_alphabetical_and_override():
    items = [{"tags": ["b", "a"]}, {"tags": ["a", "b"]}]
    labels = [0, 0]
    assert embed.name_clusters(items, labels)[0]["name"] == "a"
    assert embed.name_clusters(items, labels, {"0": "Custom"})[0]["name"] == "Custom"
    assert embed.name_clusters(items, labels, {0: "Int"})[0]["name"] == "Int"


def test_build_output_schema():
    items, emb = make_items(), fake_embeddings()
    pos, used = embed.reduce(emb, "pca", 42)
    labels = embed.cluster(emb, 4, 42)
    out = embed.build_output(items, pos, labels, emb, embed.name_clusters(items, labels), used, 42)
    assert set(out) == {"meta", "clusters", "items"}
    assert set(out["meta"]) == {"model", "dims", "method", "seed", "generatedAt"}
    assert out["meta"]["dims"] == 384
    assert len(out["items"]) == 12
    for it in out["items"]:
        assert len(it["position"]) == 3 and all(-1 <= v <= 1 for v in it["position"])
        assert isinstance(it["cluster"], int)
        assert len(it["embedding"]) == 384
        assert it["id"].startswith("i")
    json.dumps(out)


@pytest.mark.slow
def test_real_model_end_to_end(tmp_path):
    out = tmp_path / "o.json"
    embed.main(["--input", str(embed.ROOT / "public/data/projects.json"), "--output", str(out)])
    data = json.loads(out.read_text(encoding="utf-8"))
    assert len(data["items"][0]["embedding"]) == 384


def test_same_seed_is_deterministic():
    emb = fake_embeddings()
    pos_a, used_a = embed.reduce(emb, "umap", 42)
    pos_b, used_b = embed.reduce(emb, "umap", 42)
    assert used_a == used_b
    assert np.allclose(pos_a, pos_b)
    assert np.array_equal(embed.cluster(emb, 4, 42), embed.cluster(emb, 4, 42))
