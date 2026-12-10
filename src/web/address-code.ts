import { createHash } from "node:crypto";

// The code that names a proposal, an entry of Pessoas or a job in an address without holding what it names: a
// proposal's id, an entry's key and a job's name hold names, tax numbers and a chat sender's id, and an address ends up
// in the browser's history, which a browser may send elsewhere. Nothing else makes a code, and none is kept: the page
// asked for is found by working out the codes of what there is.

/** The code of `text`: the first 32 hexadecimal characters, in lowercase, of the SHA-256 of its UTF-8 bytes. */
export function addressCode(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}

/** The first of `things`, in their order, whose code, the code of the text `textOf` gives of it, is `code`. */
export function coded<Thing>(
  things: readonly Thing[],
  code: string,
  textOf: (thing: Thing) => string,
): Thing | undefined {
  return things.find((thing) => addressCode(textOf(thing)) === code);
}
