import { globSync, readFileSync } from "node:fs";
import { checkAcceptance } from "./acceptance.ts";

const tests = Object.fromEntries(globSync("test/**/*.test.ts").map((file) => [file, readFileSync(file, "utf8")]));
const problems = checkAcceptance(readFileSync("docs/acceptance.md", "utf8"), tests);
for (const problem of problems) {
  console.error(problem);
}
process.exitCode = problems.length === 0 ? 0 : 1;
