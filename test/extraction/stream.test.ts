import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { answerFrom } from "../../src/extraction/chatgpt/stream.ts";
import { answerEvents, body, frames, pieces } from "./stand-in.ts";

const read = (text: string, cuts: readonly number[] = []) => answerFrom(body(pieces(text, cuts)));
const completed = { type: "response.completed", response: { status: "completed", output: [] } };
const delta = (text: string) => ({ type: "response.output_text.delta", delta: text });
const unexpected = (field: string) => ({ ok: false, refusal: { problem: "unexpected-answer", field } });
const interrupted = { ok: false, refusal: { problem: "interrupted" } };

describe("accept-model-call: the answer is read from the event stream as it arrives", () => {
  it("joins the text deltas into the answer and says it completed", async () => {
    expect(await read(frames(answerEvents("O total é ", "R$ 480,00.")))).toEqual({
      ok: true,
      value: { text: "O total é R$ 480,00.", ended: "completed" },
    });
  });

  it("reads the same answer however the stream is cut, inside a frame, a line ending or a character", async () => {
    const events = answerEvents("Brita 2 m³: ", "R$ 480,00 ", "— Depósito Exemplo");
    const text = `event: response.created\r\n${frames(events).replaceAll("\n", "\r\n")}`;
    const length = new TextEncoder().encode(text).length;
    await fc.assert(
      fc.asyncProperty(fc.array(fc.integer({ min: 1, max: length - 1 }), { maxLength: 40 }), async (cuts) => {
        expect(await read(text, cuts)).toEqual({
          ok: true,
          value: { text: "Brita 2 m³: R$ 480,00 — Depósito Exemplo", ended: "completed" },
        });
      }),
    );
  });

  it.each(["³", "é", "—"])("reads the character %s when its bytes come in two pieces", async (character) => {
    const text = frames(answerEvents(`Brita 2 m${character} entregue`));
    const before = new TextEncoder().encode(text.slice(0, text.indexOf(character))).length;

    expect(await read(text, [before + 1])).toEqual({
      ok: true,
      value: { text: `Brita 2 m${character} entregue`, ended: "completed" },
    });
  });

  it("reads an event whose data comes on several lines, and passes over named events, comments and unknown types", async () => {
    const text = [
      ": a comment",
      "event: response.in_progress",
      'data: {"type": "response.in_progress", "response": {}}',
      "",
      'data:{"type":',
      'data: "response.output_text.delta", "delta": "a b"}',
      "",
      "id: 7",
      "",
      `data: ${JSON.stringify(completed)}`,
      "",
      "",
    ].join("\n");

    expect(await read(text)).toEqual({ ok: true, value: { text: "a b", ended: "completed" } });
  });

  it("stops at the first event that ends the response and reads nothing after it", async () => {
    const text = `${frames([delta("first"), completed, delta("after")])}data: not json\n\n`;

    expect(await read(text)).toEqual({ ok: true, value: { text: "first", ended: "completed" } });
  });

  it("says when the response ended incomplete, and why when OpenAI says", async () => {
    const incomplete = (details: unknown) => ({
      type: "response.incomplete",
      response: { status: "incomplete", incomplete_details: details },
    });

    expect(await read(frames([delta("Brita"), incomplete({ reason: "max_output_tokens" })]))).toEqual({
      ok: true,
      value: { text: "Brita", ended: "incomplete", reason: "max_output_tokens" },
    });
    expect(await read(frames([incomplete(null)]))).toEqual({
      ok: true,
      value: { text: "", ended: "incomplete", reason: undefined },
    });
  });
});

describe("accept-model-problems-named: a stream that fails or breaks is named", () => {
  it("names a response that failed by its code", async () => {
    const failed = (error: unknown) => ({ type: "response.failed", response: { status: "failed", error } });

    expect(await read(frames([delta("a"), failed({ code: "subscription_sharing_usage_limit_exceeded" })]))).toEqual({
      ok: false,
      refusal: {
        problem: "usage-limit",
        status: undefined,
        code: "subscription_sharing_usage_limit_exceeded",
        param: undefined,
      },
    });
    expect(await read(frames([failed({ code: "server_error", message: "Invented." })]))).toEqual({
      ok: false,
      refusal: { problem: "refused", status: undefined, code: "server_error", param: undefined },
    });
    expect(await read(frames([failed(null)]))).toEqual({
      ok: false,
      refusal: { problem: "refused", status: undefined, code: undefined, param: undefined },
    });
  });

  it("names an error event by its code and parameter", async () => {
    const error = {
      type: "error",
      code: "subscription_sharing_unsupported_capability",
      param: "input[0].content[1]",
      message: "Invented.",
    };

    expect(await read(frames([error]))).toEqual({
      ok: false,
      refusal: {
        problem: "unsupported-capability",
        status: undefined,
        code: "subscription_sharing_unsupported_capability",
        param: "input[0].content[1]",
      },
    });
    expect(await read(frames([{ type: "error" }]))).toEqual({
      ok: false,
      refusal: { problem: "refused", status: undefined, code: undefined, param: undefined },
    });
    expect(await read(frames([{ type: "error", code: "server_error", param: null }]))).toEqual({
      ok: false,
      refusal: { problem: "refused", status: undefined, code: "server_error", param: undefined },
    });
  });

  it("says the answer was interrupted when the stream ends or breaks before the response does", async () => {
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(frames([delta("a")])));
        controller.error(new Error("connection reset"));
      },
    });

    expect(await read(frames([delta("a")]))).toEqual(interrupted);
    expect(await read("")).toEqual(interrupted);
    expect(await read(`data: ${JSON.stringify(completed)}\n`)).toEqual(interrupted);
    expect(await answerFrom(broken)).toEqual(interrupted);
    expect(await answerFrom(null)).toEqual(interrupted);
  });

  it("joins the data lines of an event with a line break, as the event-stream format says", async () => {
    const split = 'data: {"type": "response.output_text.delta", "delta": "a", "n": 1\ndata:2}\n\n';

    expect(await read(split)).toEqual({ ok: false, refusal: { problem: "not-json" } });
  });

  it("names an event that is not JSON", async () => {
    expect(await read(`${frames([delta("a")])}data: {"type":\n\n`)).toEqual({
      ok: false,
      refusal: { problem: "not-json" },
    });
  });

  it.each([
    ["no type", { delta: "a" }, "type"],
    ["a type that is not text", { type: 1 }, "type"],
    ["a delta that is not text", { type: "response.output_text.delta", delta: 1 }, "delta"],
    ["no delta", { type: "response.output_text.delta" }, "delta"],
    [
      "a reason that is not text",
      { type: "response.incomplete", response: { incomplete_details: { reason: 1 } } },
      "response.incomplete_details.reason",
    ],
    [
      "a failure's code that is not text",
      { type: "response.failed", response: { error: { code: 1 } } },
      "response.error.code",
    ],
    ["an error's code that is not text", { type: "error", code: {} }, "code"],
    ["an error's parameter that is not text", { type: "error", code: "x", param: 1 }, "param"],
  ])("names the field of an event with %s", async (_what, event, field) => {
    expect(await read(frames([delta("a"), event, completed]))).toEqual(unexpected(field));
  });
});
