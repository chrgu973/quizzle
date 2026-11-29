import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests use describe/it/expect without importing them from "vitest".
    // On Windows, a terminal opened at "c:\..." (small drive letter) makes a
    // test file's own `import ... from "vitest"` load a second copy of
    // Vitest, and every test fails with "Cannot read properties of undefined
    // (reading 'config')". The globals always come from the running copy.
    globals: true,
  },
});
