import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // undici 8.x uses node:zlib's zstd, which only exists on newer runtimes;
    // importing pg transitively breaks under this Node in the threads pool.
    pool: 'forks',
    fileParallelism: false,
  },
});