import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Importer } from "../src/web/import-form.ts";

/** Run the same command as the terminal. No shell, free-form options or command output reach the page. */
export function sourceImport(dryRun: boolean): Importer {
  return (request) =>
    new Promise((resolve) => {
      const file = request.source === "bank" ? "import-bank.ts" : "import.ts";
      const args = [fileURLToPath(new URL(file, import.meta.url)), "--from", request.from, "--to", request.to];
      if (request.source === "chat") args.push(`--conversation=${request.conversation}`, `--job=${request.job}`);
      if (dryRun) args.push("--dry-run");
      const child = spawn(process.execPath, args, { stdio: "ignore" });
      child.once("error", () => resolve(false));
      child.once("close", (status) => resolve(status === 0));
    });
}
