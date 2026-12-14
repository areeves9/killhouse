import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5199, open: false },
  test: { include: ['src/**/*.test.ts'] },
});
