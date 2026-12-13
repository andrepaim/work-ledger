import { describe, expect, it } from "vitest";
import { accepted, refused } from "../../src/core/outcome.ts";
import type { Client } from "../../src/extraction/chatgpt/client.ts";
import type { Request } from "../../src/extraction/chatgpt/protocol.ts";
import { modelQuestionReader } from "../../src/extraction/question-reader.ts";

const question = "Quanto a Marina me pagou pela obra cozinha esta semana?";
const answer = { what: "recebido", when: "semana", who: "Marina", job: "cozinha", about: "" };

function answerWith(text: string): Pick<Client, "call"> {
  return { call: async () => accepted({ ended: "completed", text }) };
}

describe("accept-model-question: only a typed question and fixed instructions reach the model", () => {
  it("sends neither any local data nor history or tools, and asks for closed filters only", async () => {
    const received: Request[] = [];
    const read = modelQuestionReader(
      {
        call: async (request) => {
          received.push(request);
          return accepted({ ended: "completed", text: JSON.stringify(answer) });
        },
      },
      "invented",
    );
    expect(await read(question)).toEqual(answer);
    const text = { type: "string" };
    expect(received).toEqual([
      {
        model: "invented",
        instructions: expect.stringContaining("Never answer"),
        parts: [{ kind: "text", text: question }],
        format: {
          name: "ledger_question",
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["what", "who", "job", "when", "about"],
            properties: {
              what: {
                type: "string",
                enum: ["recebido", "pago", "movimentos", "receber", "pagar", "conversa", "unknown"],
              },
              who: text,
              job: text,
              when: {
                type: "string",
                enum: [
                  "total",
                  "dia",
                  "semana",
                  "15dias",
                  "mes",
                  "janeiro",
                  "fevereiro",
                  "marco",
                  "abril",
                  "maio",
                  "junho",
                  "julho",
                  "agosto",
                  "setembro",
                  "outubro",
                  "novembro",
                  "dezembro",
                ],
              },
              about: text,
            },
          },
        },
      },
    ]);
  });
  it("accepts a quoted subject from the question", async () => {
    const chat = { ...answer, what: "conversa", about: "cozinha", job: "" };
    expect(await modelQuestionReader(answerWith(JSON.stringify(chat)), "invented")(question)).toEqual(chat);
  });
  it.each([
    "not JSON",
    ...[
      { what: "unknown" },
      { what: "other" },
      { who: "Carlos" },
      { job: "loja" },
      { about: "custos" },
      { who: 0 },
      { when: "ontem" },
      { sum: 10 },
      { about: "cozinha" },
    ].map((fields) => JSON.stringify({ ...answer, ...fields })),
  ])("declines invalid or invented filters %s", async (text) => {
    expect(await modelQuestionReader(answerWith(text), "invented")(question)).toBeUndefined();
  });
  it("rejects a partial answer or failed call", async () => {
    for (const response of [
      accepted({ ended: "incomplete" as const, reason: undefined, text: JSON.stringify(answer) }),
      refused({ problem: "no-answer" as const }),
    ]) {
      expect(await modelQuestionReader({ call: async () => response }, "invented")(question)).toBeUndefined();
    }
  });
});
