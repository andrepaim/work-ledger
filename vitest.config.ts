import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
    passWithNoTests: false,
    // A property over many generated cases runs close to the default five seconds on a busy machine and then fails by
    // chance, in whichever test the load falls on. The limit only guards against a test that hangs.
    testTimeout: 30_000,
  },
});
