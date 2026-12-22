import { defineConfig } from 'vite-plus'

export default defineConfig({
  lint: {
    rules: { 'no-unused-vars': 'error' },
    ignorePatterns: ['**/.next/**', '**/next-env.d.ts'],
    plugins: ['typescript', 'react', 'nextjs'],
  },
  fmt: {
    semi: false,
    singleQuote: true,
    printWidth: 100,
  },
})
