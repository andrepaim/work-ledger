import { readFileSync } from "node:fs";
import { describe, expect, it, onTestFinished } from "vitest";
import { openClient } from "../../src/extraction/chatgpt/client.ts";
import { inMemory, type Keeper, type Kept, openSession } from "../../src/extraction/chatgpt/session.ts";
import { explained, opener, probe } from "../../src/extraction/probe.ts";
import {
  access,
  answerEvents,
  at,
  firstCode,
  issuedClient,
  type Route,
  refresh,
  type Scripted,
  type StandIn,
  standIn,
  urls,
} from "./stand-in.ts";

const receipt = { png: new Uint8Array([137, 80, 78, 71]), pdf: new Uint8Array([37, 80, 68, 70]) };
const receiptText = [
  "Depósito Exemplo Ltda",
  "Rua Inventada, 123 - Bairro Fictício",
  "INVENTADO",
  "Data: 14/01/2026 09:42",
  "Brita 2 m³    4 x 120,00    480,00",
  "TOTAL    R$ 480,00",
  "Pagamento: PIX",
].join("\n");
const question = "What is the total of this receipt, in centavos? Answer with the number only.";
const instructions =
  "You read receipts for the books of a small business in Brazil. The receipt in this message is invented, for a test.";
const schema = {
  type: "object",
  properties: { total_centavos: { type: "integer" }, supplier: { type: "string" } },
  required: ["total_centavos", "supplier"],
  additionalProperties: false,
};
const format = { format: { type: "json_schema", name: "receipt_total", schema, strict: true } };
const text = { type: "input_text", text: `${question}\n\n${receiptText}` };
const asked = { type: "input_text", text: question };
const png = { type: "input_image", image_url: "data:image/png;base64,iVBORw==" };
const pdf = { type: "input_file", filename: "recibo-inventado.pdf", file_data: "data:application/pdf;base64,JVBERg==" };
const bodyOf = (model: string, content: readonly unknown[], structured = false) => ({
  model,
  instructions,
  input: [{ role: "user", content }],
  ...(structured ? { text: format } : {}),
  store: false,
  stream: true,
});

const intro = [
  "Signing in with ChatGPT. The sign-in is kept in memory only, and revoked at the end.",
  "Sign in at this address, which is also being opened in your browser:",
];
const revoked = "signed out: the sign-in was revoked at OpenAI and forgotten here";

/** The answers of a stand-in that reads every variant. */
const reading: Route = (seen) =>
  seen.body.includes('"json_schema"')
    ? { events: answerEvents('{"total_centavos":48000,', '"supplier":"Depósito Exemplo Ltda"}') }
    : { events: answerEvents("Total: R$ 480,00.") };

type Options = {
  readonly routes?: Readonly<Record<string, Route>>;
  readonly model?: string;
  readonly open?: (stand: StandIn, interrupt: AbortController) => (url: string) => void;
  readonly interruptAfter?: number;
  /** Runs on the sign-in this keeper holds, instead of signing in. */
  readonly kept?: Keeper;
};

const hostId = "urn:uuid:00000000-0000-4000-8000-000000000001";
const keptSignedIn: Kept = {
  hostId,
  clientId: issuedClient,
  credential: { accessToken: access(1), refreshToken: refresh(1), expiresAt: at + 3_600_000 },
};

/** Runs the probe against a fresh stand-in and gives what it printed, without the address to sign in at. */
async function run(options: Options = {}) {
  const stand = await standIn({ ...(options.routes === undefined ? {} : { routes: options.routes }) });
  onTestFinished(() => stand.close());
  const lines: string[] = [];
  const print = (line: string) => lines.push(line);
  const interrupt = new AbortController();
  let drawn = 0;
  const session = openSession({
    fetch: stand.fetch,
    now: () => Date.parse("2026-01-14T12:00:00Z"),
    random: () => {
      drawn += 1;
      return `invented-random-${drawn}`;
    },
    open: opener(print, options.open?.(stand, interrupt) ?? stand.browser()),
    wait: () => new Promise(() => undefined),
    hostId: () => hostId,
    keeper: options.kept ?? inMemory(),
  });
  const client = openClient(session, stand.fetch);
  let calls = 0;
  const counted = {
    models: () => client.models(),
    call: (request: Parameters<typeof client.call>[0], signal: AbortSignal) => {
      calls += 1;
      if (calls === options.interruptAfter) {
        interrupt.abort();
      }
      return client.call(request, signal);
    },
  };
  const passed = await probe({
    session,
    client: counted,
    receipt,
    model: options.model,
    print,
    signal: interrupt.signal,
    kept: options.kept !== undefined,
  });
  if (options.kept !== undefined) {
    return { passed, lines, stand, output: lines.join("\n") };
  }
  const address = lines[2];
  expect(address).toMatch(
    /^ {2}https:\/\/auth\.openai\.com\/api\/accounts\/authorize\?client_id=dynamic_agent_client&/,
  );
  return { passed, lines: lines.filter((_, index) => index !== 2), stand, output: lines.join("\n") };
}

/** Whether `output` holds any token, code or identifier the stand-in handed out. */
function holdsSecret(output: string): boolean {
  return [access(1), access(2), refresh(1), refresh(2), firstCode, issuedClient, "invented-subject", "eyJ"].some(
    (secret) => output.includes(secret),
  );
}

describe("accept-model-nothing-secret-printed: the live probe prints verdicts and no secret, and always disconnects", () => {
  it("signs in, tries the five variants of the invented receipt with a verdict each, sums them up and revokes", async () => {
    const { passed, lines, stand, output } = await run();

    expect(lines).toEqual([
      ...intro,
      "signed in, with use of the plan granted",
      "models listed: invented-model-a, invented-model-b",
      "using invented-model-a",
      "each variant asks for the total of an invented receipt: R$ 480,00, which is 48000 centavos",
      "(a) text only: PASS",
      "  answer: O total é R$ 480,00, ou seja 48000 centavos (dry run).",
      "(b) inline PNG: PASS",
      "  answer: O total é R$ 480,00, ou seja 48000 centavos (dry run).",
      "(c) inline PDF: REFUSED (unsupported-capability: status 400, code subscription_sharing_unsupported_capability, param input[0].content[1])",
      "(d) text, structured output: PASS",
      '  answer: {"total_centavos":48000,"supplier":"Depósito Exemplo Ltda"}',
      "(e) inline PNG, structured output: PASS",
      '  answer: {"total_centavos":48000,"supplier":"Depósito Exemplo Ltda"}',
      "summary:",
      "  (a) text only                       PASS",
      "  (b) inline PNG                      PASS",
      "  (c) inline PDF                      REFUSED",
      "  (d) text, structured output         PASS",
      "  (e) inline PNG, structured output   PASS",
      revoked,
    ]);
    expect(passed).toBe(false);
    expect(holdsSecret(output)).toBe(false);
    expect(stand.to(urls.revocation)).toHaveLength(1);
  });

  it("sends each variant as its own request: the receipt as text, as a PNG, as a PDF, and with the schema", async () => {
    const { stand } = await run();

    expect(stand.to(urls.responses).map(({ body }) => JSON.parse(body))).toEqual([
      bodyOf("invented-model-a", [text]),
      bodyOf("invented-model-a", [asked, png]),
      bodyOf("invented-model-a", [asked, pdf]),
      bodyOf("invented-model-a", [text], true),
      bodyOf("invented-model-a", [asked, png], true),
    ]);
  });

  it("passes when every variant gives the total, with the model asked for", async () => {
    const { passed, lines, stand } = await run({ routes: { [urls.responses]: reading }, model: "invented-model-b" });

    expect(passed).toBe(true);
    expect(lines.filter((line) => line.startsWith("("))).toEqual([
      "(a) text only: PASS",
      "(b) inline PNG: PASS",
      "(c) inline PDF: PASS",
      "(d) text, structured output: PASS",
      "(e) inline PNG, structured output: PASS",
    ]);
    expect(lines).toContain("using invented-model-b");
    expect(stand.to(urls.responses).map(({ body }) => JSON.parse(body).model)).toEqual(
      Array(5).fill("invented-model-b"),
    );
  });

  it("fails a variant whose answer lacks the total, is not the JSON asked for, ends incomplete or breaks", async () => {
    const answers: readonly Scripted[] = [
      { events: answerEvents("Não consigo ler", " o recibo.\nSegunda linha.") },
      { events: answerEvents(`${"4".repeat(130)}`) },
      { events: [{ type: "response.incomplete", response: { incomplete_details: { reason: "max_output_tokens" } } }] },
      { events: answerEvents('{"total_centavos":4800,"supplier":"Depósito Exemplo Ltda"}') },
      { events: answerEvents('{"total_centavos":48000,"supplier":7}') },
    ];
    let index = 0;
    const { passed, lines } = await run({
      routes: {
        [urls.responses]: () => {
          index += 1;
          return answers[index - 1] ?? {};
        },
      },
    });

    expect(passed).toBe(false);
    expect(lines.slice(6, 15)).toEqual([
      "(a) text only: FAIL (the answer does not give the total, 48000 centavos)",
      "  answer: Não consigo ler o recibo.",
      "(b) inline PNG: FAIL (the answer does not give the total, 48000 centavos)",
      `  answer: ${"4".repeat(120)}`,
      "(c) inline PDF: FAIL (the answer ended incomplete: max_output_tokens)",
      "(d) text, structured output: FAIL (the answer is not the JSON asked for, with total_centavos 48000)",
      '  answer: {"total_centavos":4800,"supplier":"Depósito Exemplo Ltda"}',
      "(e) inline PNG, structured output: FAIL (the answer is not the JSON asked for, with total_centavos 48000)",
      '  answer: {"total_centavos":48000,"supplier":7}',
    ]);
  });

  it("names a variant that got no answer, and one that ended incomplete for no reason given", async () => {
    let index = 0;
    const { lines } = await run({
      routes: {
        [urls.responses]: () => {
          index += 1;
          return index === 1 ? { broken: true } : { events: [{ type: "response.incomplete", response: {} }] };
        },
      },
    });

    expect(lines.slice(6, 8)).toEqual([
      "(a) text only: FAIL (the answer stopped before its end)",
      "(b) inline PNG: FAIL (the answer ended incomplete: no reason given)",
    ]);
  });

  it("stops after the variant running when interrupted, sums up what ran, and still revokes", async () => {
    const { passed, lines, stand } = await run({ interruptAfter: 2 });

    expect(passed).toBe(false);
    expect(lines.slice(6)).toEqual([
      "(a) text only: PASS",
      "  answer: O total é R$ 480,00, ou seja 48000 centavos (dry run).",
      "(b) inline PNG: FAIL (interrupted)",
      "interrupted: the variants not yet tried are left out",
      "summary:",
      "  (a) text only                       PASS",
      "  (b) inline PNG                      FAIL",
      revoked,
    ]);
    expect(stand.to(urls.responses)).toHaveLength(1);
    expect(stand.to(urls.revocation)).toHaveLength(1);
  });

  it("stops waiting for the sign-in when interrupted, and says there was nothing to revoke", async () => {
    const { passed, lines, stand } = await run({ open: (_stand, interrupt) => () => interrupt.abort() });

    expect(passed).toBe(false);
    expect(lines).toEqual([...intro, "sign-in: interrupted", "signed out: there was no sign-in to revoke"]);
    expect(stand.seen).toEqual([]);
  });

  it("names a sign-in that failed, without printing anything OpenAI sent", async () => {
    const { lines, output } = await run({ open: (stand) => stand.browser({ error: "access_denied", code: null }) });

    expect(lines).toEqual([
      ...intro,
      "sign-in: access was not allowed in the browser",
      "signed out: there was no sign-in to revoke",
    ]);
    expect(holdsSecret(output)).toBe(false);
  });

  it("stops when the models cannot be listed, none is listed, or the one asked for is not, and still revokes", async () => {
    const refused = await run({ routes: { [urls.models]: () => ({ status: 403, json: { detail: "Invented." } }) } });
    const none = await run({ routes: { [urls.models]: () => ({ json: { models: [] } }) } });
    const other = await run({ model: "invented-model-z" });

    expect(refused.lines.slice(3)).toEqual([
      "models: ChatGPT plan use is not granted to this sign-in (status 403, code -, param -)",
      revoked,
    ]);
    expect(none.lines.slice(3)).toEqual([
      "models listed: none",
      "no model to use: none is listed for this account",
      revoked,
    ]);
    expect(other.lines.slice(3)).toEqual([
      "models listed: invented-model-a, invented-model-b",
      "no model to use: invented-model-z is not listed for this account",
      revoked,
    ]);
    expect([refused, none, other].map(({ passed }) => passed)).toEqual([false, false, false]);
    expect([refused, none, other].map(({ stand }) => stand.to(urls.responses).length)).toEqual([0, 0, 0]);
  });

  it("says so when OpenAI did not confirm the revocation", async () => {
    const { lines } = await run({ routes: { [urls.revocation]: () => ({ status: 500, text: "" }) } });

    expect(lines.at(-1)).toBe(
      "signed out here, but OpenAI did not confirm the revocation: remove work-ledger's access in ChatGPT's settings",
    );
  });

  it("prints the address to sign in at, then opens it", () => {
    const events: string[] = [];
    const open = opener(
      (line) => events.push(`print ${line}`),
      (url) => events.push(`launch ${url}`),
    );
    open("https://auth.openai.com/api/accounts/authorize?state=invented");

    expect(events).toEqual([
      `print ${intro[1]}`,
      "print   https://auth.openai.com/api/accounts/authorize?state=invented",
      "launch https://auth.openai.com/api/accounts/authorize?state=invented",
    ]);
  });

  it.each([
    [
      { problem: "not-entitled", status: 403, code: "chatpass_v2_scope_not_authorized", param: undefined },
      "ChatGPT plan use is not granted to this sign-in (status 403, code chatpass_v2_scope_not_authorized, param -)",
    ],
    [
      { problem: "usage-limit", status: 429, code: undefined, param: undefined },
      "the plan's usage limit is reached (status 429, code -, param -)",
    ],
    [
      { problem: "unsupported-capability", status: 400, code: "x", param: "input" },
      "this route does not support something the request holds (status 400, code x, param input)",
    ],
    [
      { problem: "signed-out", status: undefined, code: undefined, param: undefined },
      "signed out or revoked: sign in again (status -, code -, param -)",
    ],
    [
      { problem: "refused", status: 500, code: undefined, param: undefined },
      "OpenAI refused (status 500, code -, param -)",
    ],
    [{ problem: "declined" }, "access was not allowed in the browser"],
    [{ problem: "timed-out" }, "the sign-in was not finished within five minutes"],
    [{ problem: "cancelled" }, "interrupted"],
    [{ problem: "id-token-not-verified" }, "the sign-in's ID token could not be verified"],
    [{ problem: "no-answer" }, "OpenAI could not be reached, or answered with a redirect"],
    [{ problem: "interrupted" }, "the answer stopped before its end"],
    [{ problem: "not-json" }, "an answer that is not JSON"],
    [{ problem: "unexpected-answer", field: "models[0].slug" }, "an unexpected answer in the field models[0].slug"],
    [
      { problem: "kept-sign-in", path: "/invented/work-ledger", why: "open-to-others" },
      "/invented/work-ledger is open to others: only you may read, write or enter it (chmod 600 for the file, 700 for its folder)",
    ],
    [
      { problem: "kept-sign-in", path: "/invented/work-ledger/sign-in.json", why: "not-a-file" },
      "/invented/work-ledger/sign-in.json is not a plain file",
    ],
    [
      { problem: "kept-sign-in", path: "/invented/work-ledger", why: "not-a-folder" },
      "/invented/work-ledger is not a folder",
    ],
    [
      { problem: "kept-sign-in", path: "/invented/work-ledger/sign-in.json", why: "unexpected-content" },
      "/invented/work-ledger/sign-in.json does not hold a sign-in as work-ledger writes it",
    ],
    [
      { problem: "kept-sign-in", path: "/invented/work-ledger/sign-in.json", why: "unreadable" },
      "/invented/work-ledger/sign-in.json cannot be read",
    ],
    [
      { problem: "kept-sign-in", path: "/invented/work-ledger/sign-in.json", why: "unwritable" },
      "/invented/work-ledger/sign-in.json cannot be written",
    ],
  ] as const)("describes %o in words that carry nothing secret", (problem, words) => {
    expect(explained(problem)).toBe(words);
  });
});

describe("accept-model-no-credential-left: a sign-in refused after OpenAI issued tokens says whether they were revoked", () => {
  it.each([
    [
      { problem: "abandoned", why: { problem: "id-token-not-verified" }, revocation: "revoked" },
      "the sign-in's ID token could not be verified; the tokens OpenAI issued for it were revoked",
    ],
    [
      {
        problem: "abandoned",
        why: { problem: "not-entitled", status: undefined, code: undefined, param: undefined },
        revocation: "not-confirmed",
      },
      "ChatGPT plan use is not granted to this sign-in (status -, code -, param -); OpenAI did not confirm the revocation of the tokens it issued for it: remove work-ledger's access in ChatGPT's settings",
    ],
  ] as const)("describes %o", (problem, words) => {
    expect(explained(problem)).toBe(words);
  });

  it("prints a sign-in refused after the exchange with what became of its tokens, and nothing secret", async () => {
    const { lines, output, stand } = await run({
      routes: {
        [urls.token]: async (_seen, stand) => ({
          json: {
            access_token: access(1),
            refresh_token: refresh(1),
            id_token: await stand.idToken({ nonce: "invented-other-nonce" }),
            expires_in: 3600,
            scope: "openid",
          },
        }),
      },
    });

    expect(lines.slice(2)).toEqual([
      "sign-in: the sign-in's ID token could not be verified; the tokens OpenAI issued for it were revoked",
      "signed out: there was no sign-in to revoke",
    ]);
    expect(stand.to(urls.revocation)).toHaveLength(1);
    expect(holdsSecret(output)).toBe(false);
  });
});

describe("accept-model-kept-probe: the probe runs on the kept sign-in, without a browser and without signing out", () => {
  const keptIntro = "Using the kept sign-in, without a browser. It is not signed out at the end.";

  it("tries the five variants with the kept sign-in, opens no browser and keeps it signed in", async () => {
    const keeper = inMemory();
    keeper.keep(keptSignedIn);
    const { passed, lines, stand, output } = await run({ kept: keeper, routes: { [urls.responses]: reading } });

    expect(passed).toBe(true);
    expect(lines.slice(0, 4)).toEqual([
      keptIntro,
      "models listed: invented-model-a, invented-model-b",
      "using invented-model-a",
      "each variant asks for the total of an invented receipt: R$ 480,00, which is 48000 centavos",
    ]);
    expect(lines.at(-1)).toBe("  (e) inline PNG, structured output   PASS");
    expect(stand.opened).toEqual([]);
    expect(stand.to(urls.token)).toEqual([]);
    expect(stand.to(urls.revocation)).toEqual([]);
    expect(stand.to(urls.responses)).toHaveLength(5);
    expect(keeper.held()).toEqual({ ok: true, value: keptSignedIn });
    expect(holdsSecret(output)).toBe(false);
  });

  it("keeps the sign-in also when interrupted", async () => {
    const keeper = inMemory();
    keeper.keep(keptSignedIn);
    const { lines, stand } = await run({ kept: keeper, interruptAfter: 1 });

    expect(lines.slice(4)).toEqual([
      "(a) text only: FAIL (interrupted)",
      "interrupted: the variants not yet tried are left out",
      "summary:",
      "  (a) text only                       FAIL",
    ]);
    expect(stand.to(urls.revocation)).toEqual([]);
    expect(keeper.held()).toEqual({ ok: true, value: keptSignedIn });
  });

  it("says to sign in first when no sign-in is kept, and asks OpenAI nothing", async () => {
    const { passed, lines, stand } = await run({ kept: inMemory() });

    expect(passed).toBe(false);
    expect(lines).toEqual([
      keptIntro,
      "kept sign-in: signed out or revoked: sign in again (status -, code -, param -)",
      "run npm run sign-in first, then try again",
    ]);
    expect(stand.seen).toEqual([]);
  });

  it("names a kept sign-in it cannot use, without telling to sign in when that would not help", async () => {
    const refusing: Keeper = {
      held: () => ({
        ok: false,
        refusal: { problem: "kept-sign-in", path: "/invented/work-ledger/sign-in.json", why: "unreadable" },
      }),
      keep: () => ({ ok: true, value: undefined }),
    };
    const { passed, lines } = await run({ kept: refusing });

    expect(passed).toBe(false);
    expect(lines).toEqual([keptIntro, "kept sign-in: /invented/work-ledger/sign-in.json cannot be read"]);
  });

  it("refreshes a kept sign-in that has expired before it asks", async () => {
    const keeper = inMemory();
    keeper.keep({ ...keptSignedIn, credential: { accessToken: access(1), refreshToken: refresh(1), expiresAt: at } });
    const { stand } = await run({ kept: keeper });

    expect(stand.to(urls.token)).toHaveLength(1);
    expect(stand.to(urls.models)[0]?.headers.authorization).toBe(`Bearer ${access(2)}`);
  });
});

describe("the invented receipt", () => {
  it("is a small PNG and a small one-page PDF", () => {
    const pngFile = readFileSync(new URL("./fixtures/receipt.png", import.meta.url));
    const pdfFile = readFileSync(new URL("./fixtures/receipt.pdf", import.meta.url));

    expect(pngFile.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect(pdfFile.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pngFile.length).toBeLessThan(200_000);
    expect(pdfFile.length).toBeLessThan(200_000);
  });
});
