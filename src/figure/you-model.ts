/**
 * Lazy sentence embedder for "You, embedded". Loaded with a dynamic import only when the visitor
 * asks to embed a sentence, never on page load.
 *
 * Privacy: the model runs in this browser (ONNX/WASM). The only network traffic is the one-off
 * download of model weights and the WASM runtime from the Hugging Face / jsDelivr CDNs; the
 * visitor's text is never sent anywhere.
 *
 * Same model, pooling and normalisation as scripts/embed.py (all-MiniLM-L6-v2, mean pooling,
 * L2-normalised), so the vectors are comparable with the stored ones.
 */
import { MODEL_ID, type Embedder } from './you'

let cached: Promise<Embedder> | null = null

/** Load (once) and cache the pipeline. A failed load is not cached, so a retry can succeed. */
export function loadEmbedder(onProgress?: (percent: number | null) => void): Promise<Embedder> {
  cached ??= (async () => {
    const { pipeline } = await import('@huggingface/transformers')
    // q8 is the ~23 MB weights file; the numbers against the stored vectors are in scripts/README.md.
    const extractor = await pipeline('feature-extraction', MODEL_ID, {
      dtype: 'q8',
      progress_callback: (p: { status?: string; progress?: number }) => {
        if (p.status === 'progress' && typeof p.progress === 'number') onProgress?.(p.progress)
      },
    })
    const embedder: Embedder = async (text) => {
      const out = await extractor(text, { pooling: 'mean', normalize: true })
      return Array.from(out.data as Float32Array)
    }
    return embedder
  })().catch((err: unknown) => {
    cached = null
    throw err
  })
  return cached
}
