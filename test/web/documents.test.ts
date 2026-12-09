import { describe, expect, it } from "vitest";
import { documentsOf } from "../../src/web/documents.ts";
import { fetchedFile, hashOf, unavailableFile } from "../core/conversation-support.ts";
import { readFile } from "../core/reading-support.ts";
import {
  contents,
  forwarded,
  friday,
  gravel,
  itemProposal,
  kept,
  late,
  proof,
  proposedItem,
  quote,
  readingOf,
  recordsOf,
  sand,
  voice,
} from "./support.ts";

// The records here are invented: the Friday's messages, the files they brought and what reading them gave.

const hashes = (records: Parameters<typeof documentsOf>[0]) => documentsOf(records).map(({ record }) => record.hash);

describe("accept-documents-listed: the documents are the files read or tried, in the order of the messages that brought them", () => {
  it("lists every file read or tried once, in the order of the oldest message that brought it, whatever the order kept", () => {
    expect(hashes(friday())).toEqual([contents.gravel, contents.sand, contents.quote, contents.proof, contents.late]);
  });

  it("gives each document what reading it gave", () => {
    const records = friday();

    expect(documentsOf(records).map(({ record }) => record)).toEqual(
      [contents.gravel, contents.sand, contents.quote, contents.proof, contents.late].map((hash) =>
        records.readings.find((each) => each.hash === hash),
      ),
    );
  });

  it("gives each document every message that brought it, oldest first, including one no longer in the conversation", () => {
    const records = recordsOf({
      observations: [kept(forwarded, "invented-import-2"), kept(sand), kept(gravel)],
      attachments: [
        fetchedFile(forwarded, contents.gravel),
        fetchedFile(sand, contents.sand),
        fetchedFile(gravel, contents.gravel),
      ],
      readings: [readFile(contents.sand, readingOf()), readFile(contents.gravel, readingOf())],
    });

    expect(documentsOf(records).map(({ messages }) => messages)).toEqual([
      [kept(gravel), kept(forwarded, "invented-import-2")],
      [kept(sand)],
    ]);
  });

  it("keeps the messages of the same instant in the order they were kept", () => {
    const twin = { ...sand, message: "3EB0000000000000000E", at: gravel.at };
    const records = recordsOf({
      observations: [kept(twin), kept(gravel)],
      attachments: [fetchedFile(gravel, contents.gravel), fetchedFile(twin, contents.sand)],
      readings: [readFile(contents.gravel, readingOf()), readFile(contents.sand, readingOf())],
    });

    expect(hashes(records)).toEqual([contents.sand, contents.gravel]);
  });

  it("leaves out a file fetched and never tried, and a message whose file was never fetched or is unavailable", () => {
    const records = recordsOf({
      observations: [kept(gravel), kept(sand), kept(voice), kept(quote)],
      attachments: [fetchedFile(voice, contents.voice), unavailableFile(sand), fetchedFile(quote, contents.quote)],
      readings: [readFile(contents.quote, readingOf()), readFile(hashOf(99), readingOf())],
    });

    expect(hashes(records)).toEqual([contents.quote]);
  });

  it("gives each document the proposal of an item made from it, and none to the others", () => {
    const records = friday();
    const proposal = itemProposal(proposedItem(contents.gravel));
    const others = { ...records, proposals: [itemProposal(proposedItem(hashOf(99))), proposal] };

    expect(documentsOf(others).map((each) => each.proposal)).toEqual([
      proposal,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("lists nothing when nothing was read or tried", () => {
    expect(documentsOf(recordsOf({ observations: [kept(late), kept(proof)] }))).toEqual([]);
  });
});
