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

## attention.py

`python scripts/attention.py` writes `public/data/attention.json`: the top-3 items (cosine, same MiniLM model as embed.py) for each About phrase marked with `data-attn` in index.html. Phrase texts live in `PHRASES`; keep them identical to the markup (tests/attention-data.test.mjs checks).

## Browser embedding check (Fig. 1b, "You, embedded")

`node scripts/check-browser-embeddings.mjs [q8|fp32] [count]` embeds item texts with transformers.js
(`Xenova/all-MiniLM-L6-v2`, mean pooling, L2-normalised: the same model as `embed.py`) and prints the
cosine against the stored vectors. Not part of CI (it downloads the model). Dev-only: in Node it needs `onnxruntime-node`, whose postinstall is disabled in `pnpm-workspace.yaml` (`allowBuilds: false`). It ran fine here with that postinstall off; if your install fails to load the runtime, set `onnxruntime-node: true` there locally, run `pnpm install`, and revert that line afterwards. Results on all 16 items:

- `q8` (the ~23 MB weights the site loads): min 0.9901, mean 0.9927.
- `fp32` (~90 MB): min 0.9975, mean 0.9998.
