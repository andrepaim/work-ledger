import { describe, expect, it } from "vitest";
import { checkAcceptance } from "../../scripts/acceptance.ts";

// Built at run time so this file cites no identifier of its own.
const id = (slug: string) => `accept-${slug}`;
const claim = (slug: string) => `- Something a person can check. {#${id(slug)}}`;
const test = (slug: string) => `describe("${id(slug)}: something", () => {});`;

describe("the acceptance check", () => {
  it("passes when every claim is cited by a test and every citation is a claim", () => {
    expect(
      checkAcceptance([claim("one"), claim("two")].join("\n"), { "a.test.ts": test("one"), "b.test.ts": test("two") }),
    ).toEqual([]);
  });

  it("reports a claim no test cites", () => {
    expect(checkAcceptance([claim("one"), claim("two")].join("\n"), { "a.test.ts": test("one") })).toEqual([
      `docs/acceptance.md: no test cites ${id("two")}`,
    ]);
  });

  it("reports a test citing an identifier that is not a claim, with its file", () => {
    expect(checkAcceptance(claim("one"), { "a.test.ts": test("one"), "b.test.ts": test("gone") })).toEqual([
      `b.test.ts: cites ${id("gone")}, which is not in docs/acceptance.md`,
    ]);
  });

  it("reports a claim identifier used twice", () => {
    expect(checkAcceptance([claim("one"), claim("one")].join("\n"), { "a.test.ts": test("one") })).toEqual([
      `docs/acceptance.md: ${id("one")} is used by 2 claims`,
    ]);
  });

  it("reports a ledger with no claims, since nothing would then be checked", () => {
    expect(checkAcceptance("# Acceptance\n", {})).toEqual(["docs/acceptance.md: no claims found"]);
  });

  it("reads an identifier only from a claim's anchor, not from prose that mentions one", () => {
    expect(checkAcceptance(`Prose about ${id("prose")}.\n${claim("one")}`, { "a.test.ts": test("one") })).toEqual([]);
  });

  it("does not take a longer identifier for a shorter one", () => {
    expect(checkAcceptance(claim("one"), { "a.test.ts": test("one-more") })).toEqual([
      `docs/acceptance.md: no test cites ${id("one")}`,
      `a.test.ts: cites ${id("one-more")}, which is not in docs/acceptance.md`,
    ]);
  });

  it("lists problems in a stable order: claims in ledger order, then files by name", () => {
    expect(
      checkAcceptance([claim("b"), claim("a")].join("\n"), { "z.test.ts": test("y"), "m.test.ts": test("x") }),
    ).toEqual([
      `docs/acceptance.md: no test cites ${id("b")}`,
      `docs/acceptance.md: no test cites ${id("a")}`,
      `m.test.ts: cites ${id("x")}, which is not in docs/acceptance.md`,
      `z.test.ts: cites ${id("y")}, which is not in docs/acceptance.md`,
    ]);
  });
});
