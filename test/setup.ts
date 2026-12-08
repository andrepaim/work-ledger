import fc from "fast-check";

// Under mutation testing a property only has to fail, not to explain itself. Shrinking a failing case to its smallest
// form is what makes a failure readable, and it is slow, so it is skipped there and kept everywhere else.
if (process.env["STRYKER_MUTATOR_WORKER"] !== undefined) {
  fc.configureGlobal({ endOnFailure: true });
}
