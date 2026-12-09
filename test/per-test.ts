import { onTestFinished } from "vitest";

/**
 * A fixture that `build` makes the first time a test asks for it, kept for the rest of that test and made again for the
 * next one. The product code it calls runs inside the test that uses it, never as the file loads: mutation testing
 * then knows which tests cover that code, and runs only those for each of its mutants. Within one test, asking again
 * gives the same value, as a constant would. Asking outside a test fails.
 */
export function perTest<Value>(build: () => Value): () => Value {
  let built: { readonly value: Value } | undefined;
  return () => {
    if (built === undefined) {
      onTestFinished(() => {
        built = undefined;
      });
      built = { value: build() };
    }
    return built.value;
  };
}
