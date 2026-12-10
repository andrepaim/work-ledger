import { describe, expect, it } from "vitest";
import type { Records } from "../../src/store/rows.ts";
import { type FileReader, respond } from "../../src/web/respond.ts";
import { fetchedFile, hashOf, unavailableFile } from "../core/conversation-support.ts";
import {
  contents,
  friday,
  gif,
  gravel,
  holding,
  jpeg,
  kept,
  keys,
  pdf,
  png,
  recordsOf,
  sand,
  voice,
} from "./support.ts";

// The records and files here are invented: the Friday's messages and a few bytes that start as a PNG, a JPEG, a PDF or
// a GIF. The records say the gravel's photo is a JPEG, the quote a PDF and the voice message an audio; what a file is
// served as comes from its content alone.

const voiceBytes = new TextEncoder().encode("invented voice message");

const fridayFiles = () =>
  holding({
    [contents.gravel]: png,
    [contents.quote]: pdf,
    [contents.proof]: gif,
    [contents.late]: jpeg,
    [contents.voice]: voiceBytes,
  });

const fileAt = (hash: string, records: Records = friday(), file: FileReader = fridayFiles()) =>
  respond(
    records,
    { business: undefined, file, today: "2026-01-10", keys },
    { method: "GET", path: `/arquivos/${hash}`, query: "" },
  );

describe("accept-file-served-by-content: a file the records hold as fetched is served under its hash, as the type its content shows", () => {
  it.each([
    ["a PNG the records call a JPEG", contents.gravel, png, "image/png"],
    ["a PDF", contents.quote, pdf, "application/pdf"],
    ["a JPEG", contents.late, jpeg, "image/jpeg"],
  ])("serves %s as its content shows, with its bytes as they are", async (_what, hash, bytes, type) => {
    expect(await fileAt(hash)).toEqual({ status: 200, type, body: bytes });
  });

  it("serves the file of a message that was never read, once its content is a document", async () => {
    const records = recordsOf({ observations: [kept(voice)], attachments: [fetchedFile(voice, contents.voice)] });

    expect(await fileAt(contents.voice, records, holding({ [contents.voice]: pdf }))).toEqual({
      status: 200,
      type: "application/pdf",
      body: pdf,
    });
  });

  it("asks for the file by the hash the records hold, once", async () => {
    const file = fridayFiles();

    await fileAt(contents.quote, friday(), file);

    expect(file.asked).toEqual([contents.quote]);
  });

  it.each([
    ["a GIF", contents.proof],
    ["a voice message", contents.voice],
    ["a file that is missing or whose content differs from its hash", contents.sand],
  ])("does not find %s", async (_what, hash) => {
    const answer = await fileAt(hash);

    expect(answer).toMatchObject({ status: 404, type: "text/html; charset=utf-8" });
    expect(answer.body).toContain("<h1>Página não encontrada</h1>");
  });

  it.each([
    ["a content the records do not hold", hashOf(0xff)],
    ["a hash in capitals", contents.gravel.toUpperCase()],
    ["a hash cut short", contents.gravel.slice(1)],
    ["a hash with more after it", `${contents.gravel}0`],
    ["a hash under another folder", `x/${contents.gravel}`],
    ["nothing", ""],
  ])("does not find %s, without asking for any file", async (_what, hash) => {
    const file = fridayFiles();
    const answer = await fileAt(hash, friday(), file);

    expect(answer).toMatchObject({ status: 404, type: "text/html; charset=utf-8" });
    expect(file.asked).toEqual([]);
  });

  it("does not find a file only read, or only in an attachment that is unavailable", async () => {
    const records = recordsOf({
      observations: [kept(gravel), kept(sand)],
      attachments: [unavailableFile(sand)],
      readings: friday().readings,
    });
    const file = fridayFiles();

    expect(await fileAt(contents.gravel, records, file)).toMatchObject({ status: 404 });
    expect(file.asked).toEqual([]);
  });
});
