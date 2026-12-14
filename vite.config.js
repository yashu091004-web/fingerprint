import { defineConfig } from 'vite'
import { resolve } from 'node:path'

// Two pages: the public one and the admin dashboard.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin.html'),
      },
    },
  },
})
