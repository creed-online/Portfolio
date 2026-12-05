# Embedding pipeline

Turns `public/data/projects.json` into `public/data/projects.embedded.json`
(384-d embeddings, 3D positions, clusters). The generated file is committed, so
the site never needs Python to build.

```bash
python -m venv .venv
.venv/Scripts/pip install -r scripts/requirements.txt   # Windows (Linux/macOS: .venv/bin/pip)
.venv/Scripts/python scripts/embed.py                   # options: --method umap|pca --clusters 4 --seed 42
.venv/Scripts/python -m pytest scripts/tests            # add -m slow to run the real model
```

Cluster names default to the most frequent tag in each cluster. To override,
edit `scripts/cluster_names.json` (`{"0": "Name", ...}`, cluster index -> name)
and re-run. Cluster indexes depend on the seed and data, so re-check after edits.
