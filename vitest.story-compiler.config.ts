import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/app/domains/story-compiler/**/*.spec.ts'],
    coverage: {
      enabled: true,
      provider: 'v8',
      all: true,
      include: ['src/app/domains/story-compiler/**/*.ts'],
      exclude: [
        'src/app/domains/story-compiler/**/*.spec.ts',
        'src/app/domains/story-compiler/**/*.models.ts',
        'src/app/domains/story-compiler/**/*.protocol.ts',
      ],
      reporter: ['text', 'json-summary'],
      reportsDirectory: 'coverage/story-compiler',
      thresholds: {
        statements: 85,
        branches: 75,
        functions: 90,
        lines: 85,
      },
    },
  },
});
