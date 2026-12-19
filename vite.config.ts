import { defineConfig } from 'vite-plus'

export default defineConfig({
  lint: {
    ignorePatterns: ['**/.next/**', '**/next-env.d.ts'],
    plugins: ['typescript', 'react', 'nextjs'],
  },
  fmt: {
    semi: false,
    singleQuote: true,
    printWidth: 100,
  },
})
