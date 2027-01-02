import { defineConfig } from 'vitest/config';

// The tests start real servers and write archives to disk: on a slow disk
// (Windows with an antivirus) a single one takes more than vitest's 5 s.
export default defineConfig({ test: { environment: 'node', include: ['test/**/*.test.ts'], testTimeout: 30000, hookTimeout: 30000 } });
