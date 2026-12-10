import { readFileSync, writeFileSync } from "node:fs";
import type { Run } from "../../src/connectors/run.ts";
import {
  failed,
  fridayRows as fridayWeekRows,
  holding,
  printed,
  type Reply,
  status as saldoStatus,
} from "../connectors/support.ts";
import {
  answered,
  chats,
  commandOf,
  doctor,
  download,
  flagValue,
  fridayRows,
  kitchen,
  page,
} from "../connectors/wacli-support.ts";

// The invented archive that `npm run conversations -- --dry-run` lists and `npm run import -- --dry-run` imports, served
// by a scripted wacli: the recorded conversations of ../connectors/fixtures/wacli/, and in the kitchen group the
// invented Friday, whose attachments hold the invented documents of ../extraction/fixtures/: the receipt's photo, the
// receipt of two pages, the quote and the proof of payment, and a voice message of a few invented bytes. And the
// invented bank that `npm run import:bank -- --dry-run` imports, served by a scripted Saldo: the recorded week of the
// Friday of ../connectors/fixtures/saldo/. Everything in them is invented and says so.

/** The kitchen group of the invented job, which the dry run imports. */
export const dryRunConversation = kitchen;

/** The file each attachment of the Friday holds, by the id of its message, and its mime type. */
const files: Readonly<Record<string, { readonly bytes: () => Uint8Array; readonly mimeType: string }>> = {
  "3EB00000000000000001": { bytes: () => invented("receipt.png"), mimeType: "image/png" },
  "3EB00000000000000002": { bytes: () => invented("two-pages.pdf"), mimeType: "application/pdf" },
  "3EB00000000000000007": {
    bytes: () => new TextEncoder().encode("invented voice message"),
    mimeType: "audio/ogg; codecs=opus",
  },
  "3EB00000000000000008": { bytes: () => invented("quote.png"), mimeType: "image/png" },
  "3EB0000000000000000A": { bytes: () => invented("proof.png"), mimeType: "image/png" },
};

/** The bytes of one of the invented documents, by its file name. */
export function invented(name: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`../extraction/fixtures/${name}`, import.meta.url)));
}

/**
 * A wacli in its read-only mode, signed in, whose archive holds the recorded conversations and the invented Friday.
 * It reads the messages of a conversation and range as wacli does, and downloads the file of a message's attachment to
 * the `--output` it is given, with mode 600. It answers as wacli does when it holds no such message.
 */
export function dryRunWacli(): Run {
  return async (args) => {
    switch (commandOf(args)) {
      case "doctor":
        return answered(doctor);
      case "chats":
        return answered(chats);
      case "messages":
        return messages(args);
      default:
        return downloaded(args);
    }
  };
}

/** A page of the rows of the conversation and range asked for, from where the cursor points, as many as asked. */
function messages(args: readonly string[]): Reply {
  const after = flagValue(args, "--after") ?? "";
  const before = flagValue(args, "--before") ?? "";
  const rows = fridayRows.filter(
    (row) =>
      row["ChatJID"] === flagValue(args, "--chat") &&
      String(row["Timestamp"]) > after &&
      String(row["Timestamp"]) < before,
  );
  const cursor = flagValue(args, "--cursor");
  const from = cursor === undefined ? 0 : Number(cursor.slice("after-".length));
  const to = from + Number(flagValue(args, "--limit"));
  return answered(page(rows.slice(from, to), to < rows.length ? `after-${to}` : null));
}

/** The download of the file of the message asked for, written where wacli is told to write it. */
function downloaded(args: readonly string[]): Reply {
  const chat = flagValue(args, "--chat");
  const id = flagValue(args, "--id") ?? "";
  const file = chat === kitchen ? files[id] : undefined;
  if (file === undefined) {
    return failed(1, JSON.stringify({ success: false, data: null, error: "sql: no rows in result set" }));
  }
  const path = flagValue(args, "--output") ?? "";
  const bytes = file.bytes();
  writeFileSync(path, bytes, { mode: 0o600 });
  return answered({
    ...download,
    chat,
    id,
    path,
    bytes: bytes.length,
    media_type: fridayRows.find((row) => row["MsgID"] === id)?.["MediaType"],
    mime_type: file.mimeType,
  });
}

/**
 * A Saldo in its read-only mode, whose latest synchronisation completed on the Saturday after the invented Friday, and
 * which holds the rows of the Friday's week, 5 to 11 January 2026: two received by transfer and a bill paid, posted in
 * reais, and a pending card purchase and one in dollars; and on the Saturday morning, posted in reais, an investment
 * redeemed, the card's bill paid, a transfer to the owner's savings and a purchase on the card. It answers
 * `transaction list` as Saldo does, with the rows of the days and accounts asked for, by the UTC day of each, from the
 * offset asked.
 */
export function dryRunSaldo(): Run {
  return async (args) => {
    if (args[2] === "status") {
      return printed(saldoStatus);
    }
    const from = flagValue(args, "--from") ?? "";
    const to = flagValue(args, "--to") ?? "";
    const accounts = args.filter((_, index) => args[index - 1] === "--account");
    const rows = fridayWeekRows.filter((row) => {
      const day = String(row["date"]).slice(0, 10);
      return from <= day && day <= to && (accounts.length === 0 || accounts.includes(String(row["accountId"])));
    });
    return holding(rows)(args);
  };
}
