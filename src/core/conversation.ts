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
