import { readFileSync, writeFileSync } from "node:fs";
import type { Message } from "../../src/core/conversation.ts";
import { failed, type Json, printed, type Reply } from "./support.ts";

// Everything wacli "says" in these tests is either a recorded answer with invented content, from fixtures/wacli/, or
// built from one.

/** The text of a recorded answer. */
export function recorded(name: string): string {
  return readFileSync(new URL(`./fixtures/wacli/${name}`, import.meta.url), "utf8");
}

/** What a recorded answer holds under `data`. */
export function recordedData(name: string): unknown {
  return (JSON.parse(recorded(name)) as Json)["data"];
}

export const doctor = recordedData("doctor.json") as Json;
export const store = doctor["store"] as Json;
export const chats = recordedData("chats.json") as readonly Json[];
export const friday = recordedData("messages-friday.json") as Json;
export const fridayRows = friday["messages"] as readonly Json[];

export const kitchen = "550000000000-1700000000@g.us";

/** The Friday of the invented job, in São Paulo, as a range of instants. */
export const fridayRange = { conversation: kitchen, from: "2026-01-09T03:00:00Z", to: "2026-01-10T03:00:00Z" } as const;

/** wacli printing `data` as the answer of a command that succeeded. */
export function answered(data: unknown): Reply {
  return printed({ success: true, data, error: null });
}

/** wacli refusing a command with `error`, as it prints a failure. */
export function refusing(error: string): Reply {
  return failed(1, JSON.stringify({ success: false, data: null, error }));
}

/** The answer of `doctor` with some fields changed, and some of its store's. */
export function doctorWith(changes: Json = {}, storeChanges: Json = {}): Json {
  return { ...doctor, store: { ...store, ...storeChanges }, ...changes };
}

/** A copy of the Friday's row at `index` with some fields changed. */
export function fridayRow(index: number, changes: Json = {}): Json {
  return { ...(fridayRows[index] as Json), ...changes };
}

/** `count` rows like the Friday's request to be reimbursed, one second apart from the start of the Friday. */
export function manyRows(count: number): Json[] {
  return Array.from({ length: count }, (_, index) =>
    fridayRow(2, { MsgID: invented(index), Timestamp: secondsInto(index) }),
  );
}

/** A made-up message id, different for each `index`. */
export function invented(index: number): string {
  return `AC${index.toString(16).toUpperCase().padStart(30, "0")}`;
}

/** The instant `seconds` after the Friday's range starts. */
export function secondsInto(seconds: number): string {
  return new Date(Date.parse(fridayRange.from) + seconds * 1000).toISOString().replace(".000Z", "Z");
}

/** Which command a call asked for: the argument after `--json --read-only`. */
export function commandOf(args: readonly string[]): string | undefined {
  return args[2];
}

/** A page of `messages list` as wacli prints it, with the Friday's synchronisation. */
export function page(rows: readonly unknown[], nextCursor: string | null): Json {
  return {
    ...friday,
    messages: rows.length === 0 ? null : rows,
    page: { has_more: nextCursor !== null, next_cursor: nextCursor },
  };
}

/**
 * A wacli whose archive holds `rows` and nothing else. It answers `doctor` with as many messages as that, `chats list`
 * with the recorded conversations, and `messages list` with the rows from where the cursor points, `size` at a time:
 * by default as many as asked for.
 */
export function holding(rows: readonly unknown[], size?: number): (args: readonly string[]) => Reply {
  return (args) => {
    if (commandOf(args) === "doctor") {
      return answered(doctorWith({}, { messages: rows.length }));
    }
    if (commandOf(args) === "chats") {
      return answered(chats);
    }
    const cursor = flagValue(args, "--cursor");
    const from = cursor === undefined ? 0 : Number(cursor.slice("after-".length));
    const to = from + (size ?? Number(flagValue(args, "--limit")));
    return answered(page(rows.slice(from, to), to < rows.length ? `after-${to}` : null));
  };
}

/** The value given to `flag` in a call. */
export function flagValue(args: readonly string[], flag: string): string | undefined {
  const at = args.indexOf(flag);
  return at === -1 ? undefined : args[at + 1];
}

export const asksDoctor = ["--json", "--read-only", "doctor"];

/** What `media download` answers for the contractor's photo of the receipt for gravel. */
export const download = recordedData("media-download.json") as Json;

/** The invented content of the contractor's photo of the receipt for gravel, and its SHA-256 in hex. */
export const gravel = "invented receipt for gravel";
export const gravelHash = "c35196c9ebf5b2103bc9c2baad3fd70a82dc65d04853917e933b2877bb3f8794";

/**
 * A wacli that holds `content` as the file of every message. Asked for a download, it writes the file to the
 * `--output` path it was given, as wacli does, with `mode`, and answers with the recorded answer for that message, path
 * and size, with `changes`.
 */
export function serving(content: string, changes: Json = {}, mode = 0o600): (args: readonly string[]) => Reply {
  return (args) => {
    const path = flagValue(args, "--output") ?? "";
    writeFileSync(path, content, { mode });
    return answered({
      ...download,
      chat: flagValue(args, "--chat"),
      id: flagValue(args, "--id"),
      path,
      bytes: Buffer.byteLength(content),
      ...changes,
    });
  };
}

/** The arguments of the call that reads a page of the kitchen group on the Friday, after `cursor` when given. */
export function reading(cursor?: string): string[] {
  return [
    "--json",
    "--read-only",
    "messages",
    "list",
    "--chat",
    kitchen,
    "--after",
    "2026-01-09T02:59:59Z",
    "--before",
    "2026-01-10T03:00:00Z",
    "--asc",
    "--limit",
    "500",
    ...(cursor === undefined ? [] : ["--cursor", cursor]),
  ];
}

const contractor = { sender: "5500000000001@s.whatsapp.net", senderName: "Empreiteiro Inventado" };
const owner = { sender: "5500000000009@s.whatsapp.net", senderName: "Cliente Inventada" };
const plain = { source: "wacli", conversation: kitchen, quotes: undefined, forwarded: false, edited: false } as const;
const notMine = { ...plain, ...contractor, fromOwner: false } as const;

/** The messages the Friday's rows hold, as the connector should read them. */
export const fridayMessages: readonly Message[] = [
  {
    ...notMine,
    message: "3EB00000000000000001",
    at: "2026-01-09T15:05:10Z",
    text: "Nota da brita: R$ 480,00",
    attachment: {
      kind: "image",
      mimeType: "image/jpeg",
      fileName: undefined,
      caption: "Nota da brita: R$ 480,00",
      onMachine: false,
    },
  },
  {
    ...notMine,
    message: "3EB00000000000000002",
    at: "2026-01-09T15:05:42Z",
    text: "Nota da areia: R$ 320,00",
    attachment: {
      kind: "image",
      mimeType: "image/jpeg",
      fileName: undefined,
      caption: "Nota da areia: R$ 320,00",
      onMachine: true,
    },
  },
  {
    ...notMine,
    message: "3EB00000000000000003",
    at: "2026-01-09T15:07:03Z",
    text: "Pode me reembolsar as duas notas hoje? Brita e areia, R$ 800,00 no total.",
    attachment: undefined,
  },
  {
    ...plain,
    ...owner,
    fromOwner: true,
    message: "3EB00000000000000004",
    at: "2026-01-09T15:31:15Z",
    text: "Pago hoje à tarde, junto com a etapa.",
    quotes: "3EB00000000000000003",
    attachment: undefined,
  },
  {
    ...notMine,
    message: "3EB00000000000000007",
    at: "2026-01-09T15:40:00Z",
    text: undefined,
    attachment: {
      kind: "audio",
      mimeType: "audio/ogg; codecs=opus",
      fileName: undefined,
      caption: undefined,
      onMachine: true,
    },
  },
  {
    ...notMine,
    message: "3EB00000000000000008",
    at: "2026-01-09T15:45:30Z",
    text: undefined,
    forwarded: true,
    attachment: {
      kind: "document",
      mimeType: "application/pdf",
      fileName: "orcamento-etapa-2.pdf",
      caption: undefined,
      onMachine: false,
    },
  },
  {
    ...plain,
    ...owner,
    fromOwner: true,
    message: "3EB0000000000000000A",
    at: "2026-01-09T16:02:44Z",
    text: "Comprovante do Pix de R$ 800,00",
    attachment: {
      kind: "image",
      mimeType: "image/jpeg",
      fileName: undefined,
      caption: "Comprovante do Pix de R$ 800,00",
      onMachine: true,
    },
  },
  {
    ...notMine,
    message: "3EB0000000000000000B",
    at: "2026-01-09T16:03:10Z",
    text: "Recebido, obrigado! Segunda começo o piso.",
    edited: true,
    attachment: undefined,
  },
];

/** What the Friday's other rows are. */
export const fridayLeftOut = { reaction: 1, revoked: 1, deletedForMe: 0, sticker: 1, empty: 1 } as const;
