import { createHash } from "node:crypto";
import { type Day, daySent } from "../core/conversation-day.ts";

// The key a day's reading is kept under, made in one place for the run that reads the days and the pages that ask what
// they asked: a day read is current for both only while both make the same key. It is made here, beside the records it
// keys, since the core takes no hash.

/**
 * The SHA-256 in hex of the UTF-8 bytes of the text `daySent` sends for `day`, which the reading of the day is kept
 * under, so that a day whose messages did not change is not read again and one that did is.
 */
export function dayHash(day: Day): string {
  return createHash("sha256").update(daySent(day)).digest("hex");
}
