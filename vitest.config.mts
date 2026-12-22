import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    globals: true,
    setupFiles: ['tests/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/main/**/*.ts', 'src/renderer/src/**/*.{ts,tsx}'],
      exclude: [
        // Electron-bound entry points: exercised by the packaged smoke test in CI.
        'src/main/index.ts',
        'src/main/ipc.ts',
        'src/main/tray.ts',
        'src/main/clipboard.ts',
        'src/main/updates.ts',
        'src/renderer/src/main.tsx',
        'src/renderer/src/i18n.ts',
        'src/renderer/src/icons.tsx',
        '**/*.d.ts'
      ],
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
      // Floors, slightly below today's numbers, so coverage cannot silently drop.
      thresholds: {
        statements: 38,
        branches: 34,
        functions: 27,
        lines: 39
      }
    }
  }
})
