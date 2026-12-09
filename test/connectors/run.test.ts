import { chmodSync, copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { runner } from "../../src/connectors/run.ts";

// The runner is tried on a stand-in program, copied into a temporary folder under the names saldo and wacli. The real
// programs are never run by the tests.

const folder = mkdtempSync(join(tmpdir(), "work-ledger-run-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const fake = join(folder, "saldo");
for (const name of ["saldo", "wacli"]) {
  copyFileSync(fileURLToPath(new URL("./fake-saldo.sh", import.meta.url)), join(folder, name));
  chmodSync(join(folder, name), 0o755);
}

describe("the runner starts the program itself and says how it ended", () => {
  it("returns the exit code and everything the program printed", async () => {
    const run = runner(fake);

    expect(await run(["answer", "0", "status"])).toEqual({
      ok: true,
      value: { exitCode: 0, stdout: "status\n", stderr: "on stderr\n" },
    });
  });

  it("returns an exit code other than 0 as an answer, with what was printed", async () => {
    const run = runner(fake);

    expect(await run(["answer", "4", "conflict"])).toEqual({
      ok: true,
      value: { exitCode: 4, stdout: "conflict\n", stderr: "on stderr\n" },
    });
  });

  it("passes every argument as it is, with no shell to read it", async () => {
    const run = runner(fake);
    const args = ["$(touch hacked)", "two words", "*", "--include-forecast; sync", "'quoted'", ""];

    expect(await run(["answer", "0", ...args])).toMatchObject({ ok: true, value: { stdout: `${args.join("\n")}\n` } });
  });

  it("keeps an answer larger than Node keeps by default", async () => {
    const run = runner(fake);
    const answer = await run(["flood"]);

    expect(answer.ok && answer.value.stdout.length).toBe(2 * 1024 * 1024);
  });

  it("names a program that is not installed instead of throwing", async () => {
    const run = runner(join(folder, "no-such-program"));

    expect(await run(["status"])).toEqual({ ok: false, refusal: "not-installed" });
  });

  it("stops a program that takes longer than the time it was given", async () => {
    const run = runner(fake, { timeoutMs: 200 });
    const started = Date.now();

    expect(await run(["hang"])).toEqual({ ok: false, refusal: "no-answer" });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("says there was no answer from a file that cannot be run", async () => {
    const notRunnable = join(folder, "not-runnable");
    writeFileSync(notRunnable, "#!/bin/sh\n", { mode: 0o644 });
    const run = runner(notRunnable);

    expect(await run(["status"])).toEqual({ ok: false, refusal: "no-answer" });
  });

  it.each(["saldo", "wacli"])("runs the program called %s on the PATH when given its name", async (name) => {
    const path = process.env["PATH"];
    process.env["PATH"] = `${folder}${delimiter}${path}`;
    try {
      expect(await runner(name)(["answer", "3", "from the PATH"])).toEqual({
        ok: true,
        value: { exitCode: 3, stdout: "from the PATH\n", stderr: "on stderr\n" },
      });
    } finally {
      process.env["PATH"] = path;
    }
  });
});
