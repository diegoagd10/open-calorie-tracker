import { defineConfig } from 'vite-plus'

export default defineConfig({
  run: {
    tasks: {
      test: {
        command: 'vp test run',
        dependsOn: [{ task: 'build', from: 'dependencies' }],
        cache: false,
      },
      'test:cov': {
        command: 'vp test run --coverage',
        dependsOn: [{ task: 'build', from: 'dependencies' }],
        cache: false,
      },
    },
  },
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        'src/seed.ts',
        'src/seed-food-entry.ts',
        'src/reset.ts',
        'src/config/**',
      ],
      thresholds: { statements: 95, 'src/**/*.controller.ts': { functions: 100 } },
    },
  },
})
