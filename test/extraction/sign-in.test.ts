import { chmodSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it, onTestFinished } from "vitest";
import { inFile, signInFile } from "../../src/extraction/chatgpt/file-keeper.ts";
import { type Keeper, type Kept, openSession } from "../../src/extraction/chatgpt/session.ts";
import { opener } from "../../src/extraction/probe.ts";
import { signIn, signInStatus, signOut } from "../../src/extraction/sign-in.ts";
import { temporaryFolder } from "../temp.ts";
import {
  access,
  at,
  firstCode,
  issuedClient,
  plan,
  type Route,
  refresh,
  type StandIn,
  standIn,
  urls,
} from "./stand-in.ts";

// The data folders here are made for the tests in a temporary folder, and hold invented values only.
const base = temporaryFolder("sign-in");
afterAll(() => rmSync(base, { recursive: true, force: true }));
let folders = 0;
const dataFolder = () => {
  folders += 1;
  return join(base, `data-${folders}`);
};

const hostId = "urn:uuid:00000000-0000-4000-8000-000000000001";
const keptSignedIn: Kept = {
  hostId,
  clientId: issuedClient,
  credential: { accessToken: access(1), refreshToken: refresh(1), expiresAt: at + 3_600_000 },
};
/** The stand-in's own answer to an exchange. */
const defaultToken: Route = async (_seen, stand) => ({
  json: {
    access_token: access(1),
    refresh_token: refresh(1),
    id_token: await stand.idToken(),
    expires_in: 3600,
    scope: plan,
  },
});
const browserLines = (lines: readonly string[]) => lines.filter((line) => !line.startsWith("  https://"));

type Options = {
  readonly routes?: Readonly<Record<string, Route>>;
  readonly kept?: Kept;
  readonly again?: boolean;
  readonly open?: (stand: StandIn) => (url: string) => void;
};

/** Runs `npm run sign-in` against a fresh stand-in, with a data folder of its own, holding `kept` when given. */
async function run(options: Options = {}) {
  const stand = await standIn({ ...(options.routes === undefined ? {} : { routes: options.routes }) });
  onTestFinished(() => stand.close());
  const folder = dataFolder();
  const keeper = inFile(folder);
  if (options.kept !== undefined) {
    keeper.keep(options.kept);
  }
  const lines: string[] = [];
  const print = (line: string) => lines.push(line);
  let drawn = 0;
  const session = openSession({
    fetch: stand.fetch,
    now: () => at,
    random: () => {
      drawn += 1;
      return `invented-random-${drawn}`;
    },
    open: opener(print, options.open?.(stand) ?? stand.browser()),
    wait: () => new Promise(() => undefined),
    hostId: () => hostId,
    keeper,
  });
  const passed = await signIn({
    session,
    file: signInFile(folder),
    again: options.again ?? false,
    print,
    signal: new AbortController().signal,
  });
  const output = lines.join("\n");
  return { passed, lines: browserLines(lines), stand, keeper, folder, file: signInFile(folder), output };
}

/** Whether `output` holds any token, code or identifier the stand-in handed out, or the host id. */
function holdsSecret(output: string): boolean {
  return [access(1), access(2), refresh(1), refresh(2), firstCode, "invented-subject", "eyJ"].some((secret) =>
    output.includes(secret),
  );
}

const intro = (file: string) => `The sign-in is kept in ${file}, which only you can read.`;
const openAt = "Sign in at this address, which is also being opened in your browser:";
const done = "signed in, with use of the plan granted, and kept";

describe("accept-model-credential-kept: npm run sign-in keeps the sign-in in its file and says where", () => {
  it("signs in through the browser, keeps the sign-in in the data folder's file, and prints its path and no token", async () => {
    const { passed, lines, file, output } = await run();

    expect(passed).toBe(true);
    expect(lines).toEqual([intro(file), openAt, done]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
      hostId,
      clientId: issuedClient,
      ...keptSignedIn.credential,
    });
    expect(holdsSecret(output)).toBe(false);
  });

  it("names a kept sign-in it cannot read, and opens no browser", async () => {
    const stand = await standIn();
    onTestFinished(() => stand.close());
    const folder = dataFolder();
    inFile(folder).keep(keptSignedIn);
    chmodSync(signInFile(folder), 0o640);
    const lines: string[] = [];
    const session = openSession({
      fetch: stand.fetch,
      now: () => at,
      random: () => "invented-random",
      open: stand.browser(),
      wait: () => new Promise(() => undefined),
      hostId: () => hostId,
      keeper: inFile(folder),
    });
    const options = { session, file: signInFile(folder), print: (line: string) => lines.push(line) };
    const signal = new AbortController().signal;

    expect(await signIn({ ...options, again: false, signal })).toBe(false);
    expect(await signIn({ ...options, again: true, signal })).toBe(false);
    const refusal = `kept sign-in: ${signInFile(folder)} is open to others: only you may read, write or enter it (chmod 600 for the file, 700 for its folder)`;
    expect(lines).toEqual([intro(signInFile(folder)), refusal, intro(signInFile(folder)), refusal]);
    expect(stand.opened).toEqual([]);
    expect(stand.seen).toEqual([]);
  });

  it("names a sign-in that failed, and keeps only the host id", async () => {
    const { passed, lines, keeper } = await run({ open: (stand) => stand.browser({ error: "access_denied" }) });

    expect(passed).toBe(false);
    expect(lines.slice(2)).toEqual(["sign-in: access was not allowed in the browser"]);
    expect(keeper.held()).toEqual({ ok: true, value: { hostId, clientId: undefined, credential: undefined } });
  });
});

describe("accept-model-sign-in-reused: a kept sign-in that still works is not replaced unless asked", () => {
  it("says a kept sign-in works, after refreshing it, and opens no browser", async () => {
    const { passed, lines, stand, file } = await run({ kept: keptSignedIn });

    expect(passed).toBe(true);
    expect(lines).toEqual([
      intro(file),
      "already signed in: the kept sign-in works. To replace it, run npm run sign-in -- --again",
    ]);
    expect(stand.opened).toEqual([]);
    expect(stand.to(urls.token)).toHaveLength(1);
    expect(stand.to(urls.revocation)).toEqual([]);
  });

  it("with --again, revokes the kept sign-in and signs in anew with the same host id and client", async () => {
    const { passed, lines, stand, file } = await run({ kept: keptSignedIn, again: true });

    expect(passed).toBe(true);
    expect(lines).toEqual([
      intro(file),
      "the sign-in kept before: signed out: the sign-in was revoked at OpenAI and forgotten here",
      openAt,
      done,
    ]);
    expect(stand.to(urls.revocation)).toHaveLength(1);
    expect(stand.opened[0]?.searchParams.get("client_id")).toBe(issuedClient);
    expect(stand.opened[0]?.searchParams.get("ext_agent_host_id")).toBe(hostId);
    expect(stand.seen.filter(({ url }) => url === urls.token)).toHaveLength(1);
  });

  it("replaces a kept sign-in OpenAI no longer accepts, without revoking it again", async () => {
    const { passed, lines, stand, file } = await run({
      kept: keptSignedIn,
      routes: {
        [urls.token]: (seen, stand) =>
          seen.body.includes("grant_type=refresh_token")
            ? { status: 400, json: { error: "invalid_grant" } }
            : defaultToken(seen, stand),
      },
    });

    expect(passed).toBe(true);
    expect(lines).toEqual([intro(file), openAt, done]);
    expect(stand.to(urls.revocation)).toEqual([]);
  });

  it("revokes a kept sign-in whose refresh failed for another reason before signing in anew", async () => {
    const { passed, lines, stand } = await run({
      kept: keptSignedIn,
      routes: {
        [urls.token]: (seen, stand) =>
          seen.body.includes("grant_type=refresh_token") ? { status: 503, json: {} } : defaultToken(seen, stand),
        [urls.revocation]: () => ({ status: 500, text: "" }),
      },
    });

    expect(passed).toBe(true);
    expect(lines.slice(1, 2)).toEqual([
      "the sign-in kept before: signed out here, but OpenAI did not confirm the revocation: remove work-ledger's access in ChatGPT's settings",
    ]);
    expect(stand.to(urls.revocation)).toHaveLength(1);
  });
});

describe("accept-model-credential-kept: npm run sign-in -- --status reads the file and asks OpenAI nothing", () => {
  /** The status of a data folder holding `kept`, or the file `text` with `mode`. */
  function status(content: { readonly kept?: Kept; readonly text?: string; readonly mode?: number }, now = at) {
    const folder = dataFolder();
    const keeper: Keeper = inFile(folder);
    if (content.kept !== undefined) {
      keeper.keep(content.kept);
    }
    if (content.text !== undefined) {
      keeper.keep({ hostId, clientId: undefined, credential: undefined });
      writeFileSync(signInFile(folder), content.text);
    }
    if (content.mode !== undefined) {
      chmodSync(signInFile(folder), content.mode);
    }
    const lines: string[] = [];
    const kept = signInStatus({ keeper, file: signInFile(folder), now, print: (line) => lines.push(line) });
    return { kept, lines, file: signInFile(folder) };
  }

  it("says a sign-in is kept, that only its owner can read it, and when its access token expires", () => {
    const { kept, lines, file } = status({ kept: keptSignedIn });

    expect(kept).toBe(true);
    expect(lines).toEqual([
      `a sign-in is kept in ${file}, and only you can read it`,
      "its access token expires at 2026-01-14T13:00:00.000Z",
    ]);
  });

  it("says an access token that has expired is refreshed on the next call", () => {
    const { lines } = status({ kept: keptSignedIn }, at + 3_600_000);

    expect(lines.at(-1)).toBe(
      "its access token expired at 2026-01-14T13:00:00.000Z, and is refreshed on the next call",
    );
  });

  it("says no sign-in is kept, and whether the next one reuses the registration", () => {
    const nothing = status({});
    const hostOnly = status({ kept: { hostId, clientId: undefined, credential: undefined } });
    const registered = status({ kept: { hostId, clientId: issuedClient, credential: undefined } });

    expect([nothing.kept, hostOnly.kept, registered.kept]).toEqual([false, false, false]);
    expect(nothing.lines).toEqual([`no sign-in is kept in ${nothing.file}: run npm run sign-in`]);
    expect(hostOnly.lines).toEqual([`no sign-in is kept in ${hostOnly.file}: run npm run sign-in`]);
    expect(registered.lines).toEqual([
      `no sign-in is kept in ${registered.file}: run npm run sign-in, which reuses work-ledger's registration with OpenAI`,
    ]);
  });

  it("names a file open to others, or of another shape, and prints nothing of its content", () => {
    const open = status({ kept: keptSignedIn, mode: 0o644 });
    const garbled = status({ text: JSON.stringify({ hostId, accessToken: access(1) }) });

    expect([open.kept, garbled.kept]).toEqual([false, false]);
    expect(open.lines).toEqual([
      `kept sign-in: ${open.file} is open to others: only you may read, write or enter it (chmod 600 for the file, 700 for its folder)`,
    ]);
    expect(garbled.lines).toEqual([`kept sign-in: ${garbled.file} does not hold a sign-in as work-ledger writes it`]);
    expect(holdsSecret([...open.lines, ...garbled.lines].join("\n"))).toBe(false);
  });
});

describe("accept-model-no-credential-left: npm run sign-out revokes the kept sign-in and removes it from the file", () => {
  /** Runs `npm run sign-out` on a data folder holding `kept`, against a fresh stand-in with `routes`. */
  async function signedOut(kept: Kept | undefined, routes: Readonly<Record<string, Route>> = {}) {
    const stand = await standIn({ routes });
    onTestFinished(() => stand.close());
    const folder = dataFolder();
    if (kept !== undefined) {
      inFile(folder).keep(kept);
    }
    const lines: string[] = [];
    const session = openSession({
      fetch: stand.fetch,
      now: () => at,
      random: () => "invented-random",
      open: stand.browser(),
      wait: () => new Promise(() => undefined),
      hostId: () => hostId,
      keeper: inFile(folder),
    });
    const ended = await signOut({ session, print: (line) => lines.push(line) });
    return { ended, lines, stand, folder };
  }

  it("revokes the kept refresh token at OpenAI and leaves only the host id and the client in the file", async () => {
    const { ended, lines, stand, folder } = await signedOut(keptSignedIn);

    expect(ended).toBe(true);
    expect(lines).toEqual(["signed out: the sign-in was revoked at OpenAI and forgotten here"]);
    expect(new URLSearchParams(stand.to(urls.revocation)[0]?.body).get("token")).toBe(refresh(1));
    expect(JSON.parse(readFileSync(signInFile(folder), "utf8"))).toEqual({ hostId, clientId: issuedClient });
  });

  it("says when OpenAI did not confirm the revocation, and still removes the credential", async () => {
    const { ended, lines, folder } = await signedOut(keptSignedIn, {
      [urls.revocation]: () => ({ status: 500, text: "" }),
    });

    expect(ended).toBe(false);
    expect(lines).toEqual([
      "signed out here, but OpenAI did not confirm the revocation: remove work-ledger's access in ChatGPT's settings",
    ]);
    expect(JSON.parse(readFileSync(signInFile(folder), "utf8"))).toEqual({ hostId, clientId: issuedClient });
  });

  it("says there was nothing to revoke when no sign-in is kept, and asks OpenAI nothing", async () => {
    const { ended, lines, stand } = await signedOut(undefined);

    expect(ended).toBe(true);
    expect(lines).toEqual(["signed out: there was no sign-in to revoke"]);
    expect(stand.seen).toEqual([]);
  });

  it("names a kept sign-in it cannot read, and revokes nothing", async () => {
    const stand = await standIn();
    onTestFinished(() => stand.close());
    const folder = dataFolder();
    inFile(folder).keep(keptSignedIn);
    chmodSync(folder, 0o750);
    onTestFinished(() => chmodSync(folder, 0o700));
    const lines: string[] = [];
    const session = openSession({
      fetch: stand.fetch,
      now: () => at,
      random: () => "invented-random",
      open: stand.browser(),
      wait: () => new Promise(() => undefined),
      hostId: () => hostId,
      keeper: inFile(folder),
    });

    expect(await signOut({ session, print: (line) => lines.push(line) })).toBe(false);
    expect(lines).toEqual([
      `kept sign-in: ${folder} is open to others: only you may read, write or enter it (chmod 600 for the file, 700 for its folder)`,
    ]);
    expect(stand.seen).toEqual([]);
  });
});
