import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { daySent } from "../../src/core/conversation-day.ts";
import { dayHash } from "../../src/store/day-hash.ts";
import { dayMessage, dayWith } from "../core/day-support.ts";

// The key a day's reading is kept under, for invented days. Every text is invented.

describe("accept-conversation-day: a day is kept under the SHA-256 of exactly the text sent for it", () => {
  it("hashes the UTF-8 bytes of the text sent, so that a day changed in any way sent has another hash", () => {
    const day = dayWith([dayMessage(1, "Paguei a nota da brita, R$ 480,00")]);
    const changed = dayWith([dayMessage(1, "Paguei a nota da brita, R$ 480,01")]);
    const renumbered = dayWith([dayMessage(1, "Paguei a nota da brita, R$ 480,00", { id: "another-id" })]);

    expect(dayHash(day)).toBe(
      createHash("sha256")
        .update(Buffer.from(daySent(day), "utf8"))
        .digest("hex"),
    );
    expect(dayHash(day)).toMatch(/^[0-9a-f]{64}$/);
    expect(dayHash(changed)).not.toBe(dayHash(day));
    expect(dayHash(renumbered)).toBe(dayHash(day));
  });
});
