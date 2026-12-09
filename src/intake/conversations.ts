import type { Run } from "../connectors/run.ts";
import { type Problem, type Range, readConversation } from "../connectors/wacli.ts";
import {
  type ConversationImport,
  type ConversationImportRefusal,
  recordConversationImport,
} from "../core/conversation.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { Records, Store } from "../store/store.ts";

/** An import of a conversation to make: its range to read, the id to record it under, and when wacli is asked. */
export type ConversationIntakeRequest = Range & { readonly id: string; readonly at: string };

/**
 * Why an import of a conversation was not made, by the step that stopped it: another one was still running, wacli
 * could not be read, or what it read does not hold together.
 */
export type ConversationIntakeRefusal =
  | { readonly step: "start"; readonly reason: "another-import-running" }
  | { readonly step: "read"; readonly problem: Problem }
  | { readonly step: "record"; readonly refusal: ConversationImportRefusal };

/** Makes an import of a conversation and returns it as recorded, with its result. */
export type ImportConversation = (
  request: ConversationIntakeRequest,
) => Promise<Outcome<ConversationImport, ConversationIntakeRefusal>>;

/**
 * The import of conversations into `store`, reading wacli through `run`. An import already recorded is returned as it
 * was, without asking wacli. Otherwise the conversation's range is read and the import is written in one transaction
 * with every observation it touches, or nothing is written. While one import of a conversation is running another is
 * refused at once.
 */
export function conversationImporter(store: Store, run: Run): ImportConversation {
  let running = false;
  return async (request) => {
    if (running) {
      return refused({ step: "start", reason: "another-import-running" });
    }
    running = true;
    try {
      return await importOnce(store, run, request);
    } finally {
      running = false;
    }
  };
}

async function importOnce(
  store: Store,
  run: Run,
  request: ConversationIntakeRequest,
): Promise<Outcome<ConversationImport, ConversationIntakeRefusal>> {
  const earlier = recordedIn(store.read(), request.id);
  if (earlier !== undefined) {
    return accepted(earlier);
  }
  const { id, conversation, from, to, at } = request;
  const reading = await readConversation(run, { conversation, from, to });
  if (!reading.ok) {
    return refused({ step: "read", problem: reading.refusal });
  }
  const { messages, rows, leftOut, syncedAt } = reading.value;
  const made = { id, source: "wacli", conversation, from, to, at, syncedAt, rows, leftOut, messages } as const;
  const changed = store.change((records) => {
    const conversations = recordConversationImport(records.conversations, made);
    return conversations.ok ? accepted({ ...records, conversations: conversations.value }) : conversations;
  });
  return changed.ok
    ? accepted(recordedIn(changed.value, id) as ConversationImport)
    : refused({ step: "record", refusal: changed.refusal });
}

function recordedIn(records: Records, id: string): ConversationImport | undefined {
  return records.conversations.imports.find((each) => each.id === id);
}
