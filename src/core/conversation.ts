import type { ImportResult } from "./bank.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";

/** What a message carries besides its text, as far as its source knows without downloading it. */
export type Attachment = {
  /** The kind of media; `other` for any the product does not yet tell apart, such as a location or a GIF. */
  readonly kind: "image" | "document" | "audio" | "video" | "other";
  readonly mimeType: string | undefined;
  readonly fileName: string | undefined;
  readonly caption: string | undefined;
  /** Whether the file is already on this machine, so it can be read without asking WhatsApp for it. */
  readonly onMachine: boolean;
};

/** An ordinary message of a conversation, text or media, as its source reported it. */
export type Message = {
  readonly source: "wacli";
  /** The conversation's stable id, such as `550000000000-1700000000@g.us` for a group. */
  readonly conversation: string;
  /** The source's id for the message, unique within its conversation. */
  readonly message: string;
  /** The instant the source gives, as it gives it, in whole seconds: `2026-01-09T15:05:10Z`. */
  readonly at: string;
  /** Whether the owner of the source sent it. */
  readonly fromOwner: boolean;
  readonly sender: string | undefined;
  readonly senderName: string | undefined;
  /** The words of the message; for media, the source repeats the caption here. */
  readonly text: string | undefined;
  /** The id of the message it quotes, when it quotes one. */
  readonly quotes: string | undefined;
  readonly forwarded: boolean;
  readonly edited: boolean;
  readonly attachment: Attachment | undefined;
};

/** How many rows of a read were not made messages, by reason. A row is counted under the first that applies. */
export type MessagesLeftOut = {
  readonly reaction: number;
  readonly revoked: number;
  readonly deletedForMe: number;
  readonly sticker: number;
  /** Rows with neither text nor media, such as the notices the source keeps among the messages. */
  readonly empty: number;
};

/**
 * One completed read of a conversation over a range of instants, from `from`, included, to `to`, excluded, both UTC
 * instants in whole seconds as wacli writes them: `2026-01-09T03:00:00Z`. `at` is when the source was asked, and
 * `syncedAt` when its archive was last synchronised, if ever. `rows` and `leftOut` are how many rows it returned and how
 * many of them were not messages.
 */
export type ConversationImport = {
  readonly id: string;
  readonly source: Message["source"];
  readonly conversation: string;
  readonly from: string;
  readonly to: string;
  readonly at: string;
  readonly syncedAt: string | undefined;
  readonly rows: number;
  readonly leftOut: MessagesLeftOut;
  readonly result: ImportResult;
};

/**
 * What is kept about one message, under its source, conversation and message id. `missingSince` is the import that
 * first found it gone, while it is; `previous` holds the earlier contents it had under the same key, oldest first.
 */
export type MessageObservation = {
  readonly message: Message;
  readonly firstImport: string;
  readonly missingSince: string | undefined;
  readonly previous: readonly Message[];
};

/** Every import of a conversation made and every message they brought. Nothing is ever removed from either. */
export type Conversations = {
  readonly imports: readonly ConversationImport[];
  readonly observations: readonly MessageObservation[];
};

/** A completed read to import: the import without its result, and the messages read. */
export type ConversationImportRequest = Omit<ConversationImport, "result"> & { readonly messages: readonly Message[] };

/** What makes a message of a request inconsistent with the request. */
export type MessageFault =
  | "other-source"
  | "other-conversation"
  | "malformed-time"
  | "outside-range"
  | "repeated-message";

export type ConversationImportRefusal =
  | { readonly reason: "malformed-instant"; readonly field: "from" | "to" }
  | { readonly reason: "range-empty" | "range-reversed" }
  | { readonly reason: MessageFault; readonly message: string };

export const emptyConversations: Conversations = { imports: [], observations: [] };

type Scope = Pick<ConversationImport, "source" | "conversation" | "from" | "to">;

const instant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

type Condition = (request: ConversationImportRequest, message: Message, index: number) => boolean;

/** Each fault, with what the message at `index` of a request must hold not to have it, in the order checked. */
const conditions: readonly (readonly [MessageFault, Condition])[] = [
  ["other-source", (request, message) => message.source === request.source],
  ["other-conversation", (request, message) => message.conversation === request.conversation],
  ["malformed-time", (_request, message) => instant.test(message.at)],
  ["outside-range", withinRange],
  [
    "repeated-message",
    (request, message, index) => request.messages.findIndex((other) => sameMessage(other, message)) === index,
  ],
];

/**
 * Keeps what a read of a conversation brought. A message not seen before becomes an observation; one already kept
 * takes the message read, keeping the earlier one if its content differs, and is no longer missing. One of the
 * conversation in the range that the read did not bring is marked missing since this import, never removed; everything
 * else stays as it was. An import already recorded changes nothing, and a request that does not hold together is
 * refused.
 */
export function recordConversationImport(
  conversations: Conversations,
  request: ConversationImportRequest,
): Outcome<Conversations, ConversationImportRefusal> {
  if (conversations.imports.some((each) => each.id === request.id)) {
    return accepted(conversations);
  }
  const refusal = refusalOf(request);
  if (refusal !== undefined) {
    return refused(refusal);
  }
  const pairs = conversations.observations.map((was) => ({ was, now: observed(was, request) }));
  const added = request.messages
    .filter((message) => !conversations.observations.some((each) => sameMessage(each.message, message)))
    .map((message) => ({ message, firstImport: request.id, missingSince: undefined, previous: [] }));
  const result: ImportResult = {
    added: added.length,
    changed: pairs.filter(({ was, now }) => now.previous.length > was.previous.length).length,
    missing: pairs.filter(({ was, now }) => was.missingSince === undefined && now.missingSince !== undefined).length,
    returned: pairs.filter(({ was, now }) => was.missingSince !== undefined && now.missingSince === undefined).length,
  };
  const { messages: _, ...made } = request;
  return accepted({
    imports: [...conversations.imports, { ...made, result }],
    observations: [...pairs.map(({ now }) => now), ...added],
  });
}

function refusalOf(request: ConversationImportRequest): ConversationImportRefusal | undefined {
  const field = (["from", "to"] as const).find((each) => !instant.test(request[each]));
  if (field !== undefined) {
    return { reason: "malformed-instant", field };
  }
  if (request.from >= request.to) {
    return { reason: request.from === request.to ? "range-empty" : "range-reversed" };
  }
  for (const [index, message] of request.messages.entries()) {
    const fault = conditions.find(([, holds]) => !holds(request, message, index));
    if (fault !== undefined) {
      return { reason: fault[0], message: message.message };
    }
  }
  return undefined;
}

/** The observation after the import of `request`. */
function observed(observation: MessageObservation, request: ConversationImportRequest): MessageObservation {
  const message = request.messages.find((each) => sameMessage(each, observation.message));
  if (message === undefined) {
    return inScope(request, observation.message)
      ? { ...observation, missingSince: observation.missingSince ?? request.id }
      : observation;
  }
  const previous = sameContent(message, observation.message)
    ? observation.previous
    : [...observation.previous, observation.message];
  return { ...observation, message, missingSince: undefined, previous };
}

function inScope(scope: Scope, message: Message): boolean {
  return message.source === scope.source && message.conversation === scope.conversation && withinRange(scope, message);
}

/** Whether the message's instant is within the range. Instants of the same format compare as their text does. */
function withinRange(scope: Scope, message: Message): boolean {
  return scope.from <= message.at && message.at < scope.to;
}

function sameMessage(left: Message, right: Message): boolean {
  return left.source === right.source && left.conversation === right.conversation && left.message === right.message;
}

/**
 * Whether two versions of a message say the same. The sender's display name changes whenever the owner renames a
 * contact, and an attachment's file comes to this machine when it is downloaded: neither changes what the message says.
 */
function sameContent(left: Message, right: Message): boolean {
  return (
    sameFields(left, right, ["senderName", "attachment"]) &&
    (left.attachment === undefined || right.attachment === undefined
      ? left.attachment === right.attachment
      : sameFields(left.attachment, right.attachment, ["onMachine"]))
  );
}

/** Whether `left` and `right` hold the same value in every field but those `aside`. */
function sameFields<Value extends Readonly<Record<string, unknown>>>(
  left: Value,
  right: Value,
  aside: readonly (keyof Value)[],
): boolean {
  return Object.entries(left).every(([field, value]) => aside.some((each) => each === field) || right[field] === value);
}
