/// <reference types="vitest/config" />
import { configDefaults } from 'vitest/config'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  test: {
    // Agent worktrees live inside the repo; don't run their copies of the tests.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
})
