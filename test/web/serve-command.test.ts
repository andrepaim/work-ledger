import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, onTestFinished } from "vitest";
import { recordAttachment, recordConversationImport } from "../../src/core/conversation.ts";
import { recordReading } from "../../src/core/kept-readings.ts";
import { defaults } from "../../src/core/profile.ts";
import { openKeptStore } from "../../src/store/kept-store.ts";
import { fridayMessages } from "../connectors/wacli-support.ts";
import { chatReading, fetchedFile } from "../core/conversation-support.ts";
import { readFile } from "../core/reading-support.ts";
import { accepted } from "../core/support.ts";
import { invented } from "../intake/dry-run.ts";
import { temporaryFolder } from "../temp.ts";
import { gravel, readingOf } from "./support.ts";

// The program `npm run serve` runs, started as that command starts it, on data folders made for these tests that hold
// the invented Friday and the invented receipt's picture. Its environment holds only the folders named here, so it
// can never find the real data folder.

const root = temporaryFolder("serve-command");
afterAll(() => rmSync(root, { recursive: true, force: true }));
let folders = 0;

const repository = fileURLToPath(new URL("../../", import.meta.url));
const photo = () => invented("receipt.png");
const photoHash = () => createHash("sha256").update(photo()).digest("hex");

/** A data folder of its own, kept as `npm run import` keeps one: the Friday's messages and the gravel's photo, read. */
function dataFolder(): string {
  folders += 1;
  const folder = join(root, `data-${folders}`);
  const kept = accepted(openKeptStore(folder));
  writeFileSync(join(kept.attachments, photoHash()), photo(), { mode: 0o600 });
  kept.store.change((records) => {
    const imported = accepted(recordConversationImport(records.conversations, chatReading("import-1", fridayMessages)));
    const conversations = accepted(recordAttachment(imported, fetchedFile(gravel, photoHash())));
    const readings = accepted(recordReading(records.readings, conversations, readFile(photoHash(), readingOf())));
    return { ok: true, value: { ...records, conversations, readings } };
  });
  kept.store.close();
  return folder;
}

/** The line the program prints last as it starts, after the address it serves. */
const lastStartLine = "Press Ctrl+C to stop.";

/** The words before the address the program serves, on the line that says it. */
const servesAt = "work-ledger serves the kept database at ";

/**
 * The program, the address it serves when it says one, each whole line it printed, in order, and what it printed as
 * errors, up to the moment it was waited for.
 */
type Started = {
  readonly child: ChildProcess;
  readonly url: string | undefined;
  readonly lines: readonly string[];
  readonly errors: string;
};

/**
 * Starts the program with `args` in an environment that holds only `environment` and the path, and waits until it
 * prints the last line it prints as it starts (`lastStartLine`), or ends; whatever chunks its output comes in, it is
 * read by whole lines. It is interrupted when the test ends, if it is still running.
 */
function started(args: readonly string[], environment: Readonly<Record<string, string>>): Promise<Started> {
  const child = spawn(process.execPath, ["bin/serve.ts", ...args], {
    cwd: repository,
    env: { PATH: process.env["PATH"] ?? "", ...environment },
  });
  const ended = new Promise<void>((resolve) => child.once("close", () => resolve()));
  onTestFinished(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGINT");
      await ended;
    }
  });
  const lines: string[] = [];
  let partial = "";
  let errors = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  return new Promise((resolve) => {
    const now = (): Started => {
      const url = lines.find((line) => line.startsWith(servesAt))?.slice(servesAt.length);
      return { child, url, lines: [...lines], errors };
    };
    child.stdout.on("data", (part: string) => {
      const pieces = `${partial}${part}`.split("\n");
      partial = pieces.pop() ?? "";
      lines.push(...pieces);
      if (pieces.includes(lastStartLine)) {
        resolve(now());
      }
    });
    child.stderr.on("data", (part: string) => {
      errors += part;
    });
    void ended.then(() => resolve(now()));
  });
}

/** The status and body of a GET to `url`. */
function get(url: string): Promise<{ readonly status: number; readonly body: Buffer }> {
  return new Promise((resolve, reject) => {
    request(url, (response) => {
      const parts: Buffer[] = [];
      response.on("data", (part: Buffer) => parts.push(part));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(parts) }));
    })
      .on("error", reject)
      .end();
  });
}

describe("accept-job-own-side: npm run serve says nothing of --business, named or not", () => {
  it("prints, with no business named, only where the database is, that it is a dry run, where it serves and how to stop it", async () => {
    const folder = dataFolder();
    const run = await started(["--dry-run", "--port", "0", "--agenda", join(folder, "private.ics")], {
      WORK_LEDGER_DATA: folder,
      HOME: root,
    });

    expect(run.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    expect(run.lines).toEqual([
      `Database: ${join(folder, "work-ledger.db")}`,
      `Attachments: ${join(folder, "attachments")}`,
      "Dry run: the database of the folder WORK_LEDGER_DATA names, never the real one.",
      `${servesAt}${run.url ?? ""}`,
      lastStartLine,
    ]);
  });
});

describe("accept-serve-kept-database: npm run serve serves the database kept in the data folder, on the loopback address only", () => {
  it("serves the data folder's database and its kept files, with the business named, until interrupted", async () => {
    const folder = dataFolder();
    const run = await started(["--port", "0", "--business", "contractor"], { WORK_LEDGER_DATA: folder, HOME: root });
    const url = run.url ?? "";

    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    expect(run.lines).toContain(`Database: ${join(folder, "work-ledger.db")}`);
    expect(run.lines.join("\n")).not.toContain("--business");
    expect((await get(`${url}documentos`)).body.toString("utf8")).toContain(
      `<a href="/documentos/${photoHash()}">Recibo</a>`,
    );
    expect(new Uint8Array((await get(`${url}arquivos/${photoHash()}`)).body)).toEqual(photo());
    expect((await get(`${url}obras`)).body.toString("utf8")).toContain(
      '<p class="sheet empty">Nenhuma obra ainda.</p>',
    );

    const ended = new Promise((resolve) => run.child.once("close", resolve));
    run.child.kill("SIGINT");
    expect(await ended).toBe(0);
  });

  it("in a dry run, serves the folder WORK_LEDGER_DATA names, saying so, and with no business the list of jobs", async () => {
    const folder = dataFolder();
    const run = await started(["--dry-run", "--port", "0"], { WORK_LEDGER_DATA: folder, HOME: root });

    expect(run.lines).toContain("Dry run: the database of the folder WORK_LEDGER_DATA names, never the real one.");
    expect((await get(`${run.url ?? ""}documentos/${photoHash()}`)).body.toString("utf8")).toContain(
      `<img src="/arquivos/${photoHash()}" alt="O documento">`,
    );
    expect((await get(`${run.url ?? ""}obras`)).body.toString("utf8")).toContain(
      '<p class="sheet empty">Nenhuma obra ainda.</p>',
    );
  });

  it("refuses a dry run with no folder of its own, before opening or creating anything", async () => {
    const home = join(root, "home");
    const run = await started(["--dry-run", "--port", "0"], { HOME: home });

    expect(run.child.exitCode).toBe(2);
    expect(run.url).toBeUndefined();
    expect(run.errors).toContain("set WORK_LEDGER_DATA to one");
    expect(existsSync(home)).toBe(false);
  });

  it("refuses a port that is not one, before opening anything", async () => {
    const folder = join(root, "never-made");
    const run = await started(["--port", "4320x"], { WORK_LEDGER_DATA: folder, HOME: root });

    expect(run.child.exitCode).toBe(2);
    expect(run.errors).toContain(
      "usage: node bin/serve.ts [--business <name>] [--port <n>] [--dry-run] [--question-model <slug>] [--agenda <file.ics>]",
    );
    expect(existsSync(folder)).toBe(false);
  });
});

/** The bytes of a font as its package ships it. */
const shipped = (family: string, name: string) =>
  new Uint8Array(readFileSync(fileURLToPath(import.meta.resolve(`@fontsource/${family}/files/${name}.woff2`))));

describe("accept-nothing-from-outside: npm run serve serves the fonts the pages use, as their packages ship them", () => {
  it("serves the Latin subset of each weight of IBM Plex Sans and IBM Plex Mono the pages use, byte for byte", async () => {
    const run = await started(["--port", "0"], { WORK_LEDGER_DATA: dataFolder(), HOME: root });
    const fonts = [
      ["ibm-plex-sans", "ibm-plex-sans-latin-400-normal"],
      ["ibm-plex-sans", "ibm-plex-sans-latin-500-normal"],
      ["ibm-plex-sans", "ibm-plex-sans-latin-600-normal"],
      ["ibm-plex-mono", "ibm-plex-mono-latin-400-normal"],
      ["ibm-plex-mono", "ibm-plex-mono-latin-500-normal"],
    ] as const;

    for (const [family, name] of fonts) {
      const font = await get(`${run.url ?? ""}letras/${name}.woff2`);

      expect(font.status).toBe(200);
      expect(new Uint8Array(font.body)).toEqual(shipped(family, name));
    }
  });
});

it("accept-import-from-sources: the dry-run server imports the invented bank into its own folder", async () => {
  const folder = dataFolder();
  const run = await started(["--dry-run", "--port", "0"], { WORK_LEDGER_DATA: folder, HOME: root });
  const endpoint = new URL("fontes", run.url);
  const html = await (await fetch(endpoint)).text();
  const chave = /name="chave" value="([^"]+)"/.exec(html)?.[1] ?? "";
  const result = await fetch(endpoint, {
    method: "POST",
    headers: { origin: endpoint.origin },
    body: new URLSearchParams({ chave, fonte: "banco", de: "2026-01-05", ate: "2026-01-11" }),
  });
  expect(result.url).toBe(endpoint.href + "?resultado=ok");
  expect(await result.text()).toContain("Novos: 7");
});

describe("accept-ask-here: the operator enables the optional question reader at startup", () => {
  it.each([true, false])("offers explicit reading only outside a dry run, dry run %s", async (dryRun) => {
    const run = await started(["--port", "0", "--question-model", "example", ...(dryRun ? ["--dry-run"] : [])], {
      WORK_LEDGER_DATA: dataFolder(),
      HOME: root,
    });
    const url = new URL("pergunta", run.url);
    const local = await fetch(url, {
      method: "POST",
      headers: { Origin: url.origin },
      body: new URLSearchParams({ termo: "Quanto entrou hoje?" }),
    });
    const page = await local.text();
    expect(page).toContain("Entendi assim");
    expect(page.includes("Ler com ChatGPT")).toBe(!dryRun);
  });
});

describe("accept-agenda-on: the running program reads the operator's export only with the module enabled", () => {
  it("opens the selected file and sees calendar changes without a restart or database import", async () => {
    const folder = dataFolder();
    const kept = accepted(openKeptStore(folder));
    kept.store.change((records) => ({
      ok: true,
      value: { ...records, profile: { ...records.profile, settings: { ...defaults, agenda: true } } },
    }));
    kept.store.close();
    const path = join(folder, "private.ics");
    const run = await started(["--port", "0", "--dry-run", "--agenda", path], { WORK_LEDGER_DATA: folder, HOME: root });
    const url = (run.url ?? "") + "agenda?dia=2026-01-10";
    const read = async () => (await get(url)).body.toString("utf8");
    expect(await read()).toContain("Não foi possível ler o arquivo da agenda.");
    const contents =
      "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:private-id\nDTSTART:20260110T152000Z\nSUMMARY:Entrega especial\nEND:VEVENT\nEND:VCALENDAR";
    writeFileSync(path, contents);
    const html = await read();
    expect(html).toContain("Entrega especial");
    expect(html).toContain("12:20");
    expect(html).not.toMatch(/private-id|private.ics/);
    expect(readFileSync(path, "utf8")).toBe(contents);
  });
});
