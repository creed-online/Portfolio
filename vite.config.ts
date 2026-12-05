/// <reference types="vitest/config" />
import { configDefaults } from 'vitest/config'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the site from /Portfolio/ (build + preview); dev and tests stay at /.
  base: command === 'build' || isPreview ? '/Portfolio/' : '/',
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  build: {
    rolldownOptions: {
      output: {
        // Vendor code changes far less often than the site, so it caches separately.
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            { name: 'motion', test: /node_modules[\\/](gsap|lenis)[\\/]/ },
          ],
        },
      },
    },
    // three.js core is ~560 kB minified on its own (about 140 kB gzip) and can't be split
    // further without lazy-loading the renderer, which would delay the first frame. The
    // budget that matters is PRD §7: < 300 kB gzip for all JS.
    chunkSizeWarningLimit: 650,
  },
  test: {
    // Agent worktrees live inside the repo; don't run their copies of the tests.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
}))
