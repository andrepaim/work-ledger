import { fieldOf, isText, parsed } from "../core/fields.ts";
import type { Outcome } from "../core/outcome.ts";
import type { Client } from "./chatgpt/client.ts";
import type { Answer, Part, Problem, Refused, Request, Unkept } from "./chatgpt/protocol.ts";
import type { Disconnection, Session, SignInProblem } from "./chatgpt/session.ts";

// The live probe of `npm run check:model`: it signs in with ChatGPT, or uses the sign-in kept by `npm run sign-in`, asks
// the model for the total of an invented receipt in five ways, and says for each whether the plan's route accepted it.
// It prints no token, code or account detail: only the address to sign in at, the models' slugs, the verdicts and the
// model's answers about the invented receipt.

/** The invented receipt as the image and the PDF sent to the model. */
export type Receipt = { readonly png: Uint8Array; readonly pdf: Uint8Array };

/**
 * What the probe runs with. `model` is the slug asked for, or else the first one listed; `signal` interrupts it. With
 * `kept`, it uses the sign-in its session's keeper holds, and neither signs in nor signs out.
 */
export type Probe = {
  readonly session: Pick<Session, "connect" | "disconnect" | "token">;
  readonly client: Client;
  readonly receipt: Receipt;
  readonly model: string | undefined;
  readonly print: (line: string) => void;
  readonly signal: AbortSignal;
  readonly kept: boolean;
};

/** Whether the route accepted a variant and the model gave the total, refused it, or something else went wrong. */
type Verdict = { readonly verdict: "PASS" } | { readonly verdict: "REFUSED" | "FAIL"; readonly why: string };

/** One way of asking for the total. */
type Variant = { readonly name: string; readonly parts: readonly Part[]; readonly structured: boolean };

/** The invented receipt's total, in centavos. */
const total = 48000;

/**
 * Runs the probe and says whether every variant passed. When it signed in itself, whatever happens, also when it is
 * interrupted, it ends by disconnecting, which revokes the sign-in, and says whether OpenAI confirmed the revocation. On
 * the kept sign-in it opens no browser and leaves the sign-in as it is.
 */
export async function probe(options: Probe): Promise<boolean> {
  if (options.kept) {
    options.print("Using the kept sign-in, without a browser. It is not signed out at the end.");
    return onKept(options);
  }
  options.print("Signing in with ChatGPT. The sign-in is kept in memory only, and revoked at the end.");
  try {
    return await signedIn(options);
  } finally {
    options.print(disconnected(await options.session.disconnect()));
  }
}

/** Opens the sign-in address with `launch`, printing it first, since a browser may not open by itself. */
export function opener(print: (line: string) => void, launch: (url: string) => void): (url: string) => void {
  return (url) => {
    print("Sign in at this address, which is also being opened in your browser:");
    print(`  ${url}`);
    launch(url);
  };
}

/**
 * A problem in words that carry nothing secret: never a token, a code, a message of OpenAI's or an account. The path of
 * the kept sign-in is not secret, and is named.
 */
export function explained(problem: SignInProblem): string {
  if (problem.problem === "abandoned") {
    return `${explained(problem.why)}; ${
      problem.revocation === "revoked"
        ? "the tokens OpenAI issued for it were revoked"
        : "OpenAI did not confirm the revocation of the tokens it issued for it: remove work-ledger's access in ChatGPT's settings"
    }`;
  }
  return "status" in problem ? `${described(problem)} (${details(problem)})` : described(problem);
}

/** How disconnecting ended, in words: the same three a sign-out prints, or the kept sign-in's problem. */
export function disconnected(outcome: Outcome<Disconnection, Unkept>): string {
  if (!outcome.ok) {
    return `kept sign-in: ${explained(outcome.refusal)}`;
  }
  switch (outcome.value) {
    case "revoked":
      return "signed out: the sign-in was revoked at OpenAI and forgotten here";
    case "not-confirmed":
      return "signed out here, but OpenAI did not confirm the revocation: remove work-ledger's access in ChatGPT's settings";
    case "not-signed-in":
      return "signed out: there was no sign-in to revoke";
  }
}

async function signedIn(options: Probe): Promise<boolean> {
  const connected = await options.session.connect(options.signal);
  if (!connected.ok) {
    options.print(`sign-in: ${explained(connected.refusal)}`);
    return false;
  }
  options.print("signed in, with use of the plan granted");
  return asked(options);
}

/**
 * Whether the kept sign-in can be used, refreshed first when it is about to expire; when it cannot, says why, and to
 * sign in when that would help.
 */
export async function keptSignIn(session: Pick<Session, "token">, print: (line: string) => void): Promise<boolean> {
  const token = await session.token();
  if (!token.ok) {
    print(`kept sign-in: ${explained(token.refusal)}`);
    if (token.refusal.problem === "signed-out") {
      print("run npm run sign-in first, then try again");
    }
  }
  return token.ok;
}

/**
 * The model to use: `model` when it is named, else the first the account lists. It prints the models listed and the
 * one used, or why there is none.
 */
export async function modelToUse(
  client: Pick<Client, "models">,
  model: string | undefined,
  print: (line: string) => void,
): Promise<string | undefined> {
  const models = await client.models();
  if (!models.ok) {
    print(`models: ${explained(models.refusal)}`);
    return undefined;
  }
  print(`models listed: ${models.value.join(", ") || "none"}`);
  const chosen = model ?? models.value[0];
  if (chosen === undefined) {
    print("no model to use: none is listed for this account");
    return undefined;
  }
  if (!models.value.includes(chosen)) {
    print(`no model to use: ${chosen} is not listed for this account`);
    return undefined;
  }
  print(`using ${chosen}`);
  return chosen;
}

/** Runs on the kept sign-in, or says why it cannot. */
async function onKept(options: Probe): Promise<boolean> {
  return (await keptSignIn(options.session, options.print)) && asked(options);
}

/** Picks a model, and tries every variant with it. */
async function asked(options: Probe): Promise<boolean> {
  const { print } = options;
  const model = await modelToUse(options.client, options.model, print);
  if (model === undefined) {
    return false;
  }
  print(`each variant asks for the total of an invented receipt: R$ 480,00, which is ${total} centavos`);
  const verdicts = await tried(options, model);
  print("summary:");
  for (const [name, verdict] of verdicts) {
    print(`  ${name.padEnd(36)}${verdict.verdict}`);
  }
  return verdicts.every(([, verdict]) => verdict.verdict === "PASS");
}

/** Tries the variants one after the other, until interrupted, printing each verdict, and gives them. */
async function tried(options: Probe, model: string): Promise<readonly (readonly [string, Verdict])[]> {
  const verdicts: (readonly [string, Verdict])[] = [];
  for (const variant of variantsOf(options.receipt)) {
    const outcome = await options.client.call(requestOf(variant, model), options.signal);
    const verdict: Verdict = options.signal.aborted
      ? { verdict: "FAIL", why: "interrupted" }
      : verdictOf(variant, outcome);
    options.print(`${variant.name}: ${verdict.verdict === "PASS" ? "PASS" : `${verdict.verdict} (${verdict.why})`}`);
    if (outcome.ok && outcome.value.text !== "" && !options.signal.aborted) {
      options.print(`  answer: ${String(outcome.value.text.split("\n", 1)).slice(0, 120)}`);
    }
    verdicts.push([variant.name, verdict]);
    if (options.signal.aborted) {
      options.print("interrupted: the variants not yet tried are left out");
      break;
    }
  }
  return verdicts;
}

function variantsOf(receipt: Receipt): readonly Variant[] {
  const question = "What is the total of this receipt, in centavos? Answer with the number only.";
  const written: Part = { kind: "text", text: `${question}\n\n${receiptText()}` };
  const asked: Part = { kind: "text", text: question };
  const image: Part = { kind: "image", mimeType: "image/png", data: receipt.png };
  const file: Part = { kind: "file", filename: "recibo-inventado.pdf", data: receipt.pdf };
  return [
    { name: "(a) text only", parts: [written], structured: false },
    { name: "(b) inline PNG", parts: [asked, image], structured: false },
    { name: "(c) inline PDF", parts: [asked, file], structured: false },
    { name: "(d) text, structured output", parts: [written], structured: true },
    { name: "(e) inline PNG, structured output", parts: [asked, image], structured: true },
  ];
}

/** The invented receipt as text, the same one the PNG and the PDF show. */
function receiptText(): string {
  return [
    "Depósito Exemplo Ltda",
    "Rua Inventada, 123 - Bairro Fictício",
    "INVENTADO",
    "Data: 14/01/2026 09:42",
    "Brita 2 m³    4 x 120,00    480,00",
    "TOTAL    R$ 480,00",
    "Pagamento: PIX",
  ].join("\n");
}

function requestOf(variant: Variant, model: string): Request {
  const request = {
    model,
    instructions:
      "You read receipts for the books of a small business in Brazil. The receipt in this message is invented, for a test.",
    parts: variant.parts,
  };
  return variant.structured
    ? {
        ...request,
        format: {
          name: "receipt_total",
          schema: {
            type: "object",
            properties: { total_centavos: { type: "integer" }, supplier: { type: "string" } },
            required: ["total_centavos", "supplier"],
            additionalProperties: false,
          },
        },
      }
    : request;
}

function verdictOf(variant: Variant, outcome: Outcome<Answer, Problem>): Verdict {
  if (!outcome.ok) {
    const problem = outcome.refusal;
    return "status" in problem
      ? { verdict: "REFUSED", why: `${problem.problem}: ${details(problem)}` }
      : { verdict: "FAIL", why: explained(problem) };
  }
  const answer = outcome.value;
  if (answer.ended === "incomplete") {
    return { verdict: "FAIL", why: `the answer ended incomplete: ${answer.reason ?? "no reason given"}` };
  }
  if (variant.structured) {
    return holdsStructured(answer.text)
      ? { verdict: "PASS" }
      : { verdict: "FAIL", why: `the answer is not the JSON asked for, with total_centavos ${total}` };
  }
  return answer.text.replace(/\D/g, "").includes(String(total))
    ? { verdict: "PASS" }
    : { verdict: "FAIL", why: `the answer does not give the total, ${total} centavos` };
}

function holdsStructured(text: string): boolean {
  const answer = parsed(text);
  return answer.ok && fieldOf(answer.value, "total_centavos") === total && isText(fieldOf(answer.value, "supplier"));
}

function described(problem: Problem): string {
  switch (problem.problem) {
    case "not-entitled":
      return "ChatGPT plan use is not granted to this sign-in";
    case "usage-limit":
      return "the plan's usage limit is reached";
    case "unsupported-capability":
      return "this route does not support something the request holds";
    case "signed-out":
      return "signed out or revoked: sign in again";
    case "refused":
      return "OpenAI refused";
    case "declined":
      return "access was not allowed in the browser";
    case "timed-out":
      return "the sign-in was not finished within five minutes";
    case "cancelled":
      return "interrupted";
    case "id-token-not-verified":
      return "the sign-in's ID token could not be verified";
    case "no-answer":
      return "OpenAI could not be reached, or answered with a redirect";
    case "interrupted":
      return "the answer stopped before its end";
    case "not-json":
      return "an answer that is not JSON";
    case "unexpected-answer":
      return `an unexpected answer in the field ${problem.field}`;
    case "kept-sign-in":
      return keptWords(problem);
  }
}

function keptWords({ path, why }: Unkept): string {
  switch (why) {
    case "open-to-others":
      return `${path} is open to others: only you may read, write or enter it (chmod 600 for the file, 700 for its folder)`;
    case "not-a-file":
      return `${path} is not a plain file`;
    case "not-a-folder":
      return `${path} is not a folder`;
    case "unexpected-content":
      return `${path} does not hold a sign-in as work-ledger writes it`;
    case "unreadable":
      return `${path} cannot be read`;
    case "unwritable":
      return `${path} cannot be written`;
  }
}

function details(refusal: Refused): string {
  return `status ${refusal.status ?? "-"}, code ${refusal.code ?? "-"}, param ${refusal.param ?? "-"}`;
}
