import fc from "fast-check";
import type { WorkWord } from "../../src/core/profile.ts";

// Invented words a business may call a piece of work.

/** The letters an invented word is made of: plain and accented, as Portuguese writes them. */
const letters = [..."abcdefghijklmnopqrstuvwxyzáàâãçéêíóôõúü"];

/**
 * A well-formed word, as it is kept, of either gender: lower-case letters with maybe a space or a hyphen between them,
 * the word for many the word for one and an `s`, each of at most 30 characters.
 */
export function wellFormedWorkWord(): fc.Arbitrary<WorkWord> {
  const part = fc.array(fc.constantFrom(...letters), { minLength: 1, maxLength: 8 }).map((each) => each.join(""));
  return fc
    .record({
      parts: fc.array(part, { minLength: 1, maxLength: 3 }),
      joiner: fc.constantFrom(" ", "-"),
      gender: fc.constantFrom("f" as const, "m" as const),
    })
    .map(({ parts, joiner, gender }) => {
      const singular = parts.join(joiner);
      return { singular, plural: `${singular}s`, gender };
    });
}
