import { type Outcome, refused } from "../../core/outcome.ts";
import { type Fetch, replyOf, sent } from "./http.ts";
import { type Answer, modelsOf, openAi, type Problem, type Request, refusalOf, requestBody } from "./protocol.ts";
import type { Session } from "./session.ts";
import { answerFrom } from "./stream.ts";

/** The model on the operator's plan: which models the account may use, and one question at a time. */
export type Client = {
  /** The slugs of the models the account may use, in OpenAI's order. */
  readonly models: () => Promise<Outcome<readonly string[], Problem>>;
  /** Asks one question and reads the streamed answer, or names what stopped it. `signal` interrupts it. */
  readonly call: (request: Request, signal: AbortSignal) => Promise<Outcome<Answer, Problem>>;
};

/**
 * A client that sends the session's access token with every request, follows no redirect, and after a 401 refreshes
 * the sign-in once and sends the same request once more. The body of a call is built from a `Request` only, so it
 * holds no tool.
 */
export function openClient(session: Pick<Session, "token" | "refresh">, fetch: Fetch): Client {
  async function authorized(send: (token: string) => Promise<Outcome<Response, Problem>>) {
    const token = await session.token();
    if (!token.ok) {
      return token;
    }
    const first = await send(token.value);
    if (!first.ok || first.value.status !== 401) {
      return first;
    }
    const renewed = await session.refresh();
    return renewed.ok ? send(renewed.value) : renewed;
  }

  return {
    async models() {
      const response = await authorized((token) =>
        sent(fetch, openAi.models, { headers: { authorization: `Bearer ${token}` } }),
      );
      const reply = response.ok ? await replyOf(response.value) : response;
      if (!reply.ok) {
        return reply;
      }
      return reply.value.succeeded
        ? modelsOf(reply.value.text)
        : refused(refusalOf(reply.value.status, reply.value.text));
    },

    async call(request, signal) {
      const body = requestBody(request);
      const response = await authorized((token) =>
        sent(fetch, openAi.responses, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
            accept: "text/event-stream",
          },
          body,
          signal,
        }),
      );
      if (!response.ok) {
        return response;
      }
      if (response.value.ok) {
        return answerFrom(response.value.body);
      }
      const reply = await replyOf(response.value);
      return reply.ok ? refused(refusalOf(reply.value.status, reply.value.text)) : reply;
    },
  };
}
