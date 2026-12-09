import { accepted, type Outcome, refused } from "../../core/outcome.ts";
import type { Problem } from "./protocol.ts";

/** How the model access reaches the network. Tests and the dry run give one that answers from a stand-in. */
export type Fetch = typeof fetch;

/** What OpenAI answered: the status, whether it is a success, and the whole body as text. */
export type Reply = { readonly status: number; readonly succeeded: boolean; readonly text: string };

/**
 * Sends a request and never follows a redirect: a redirect could carry the credential, or what is sent to the model,
 * to wherever it points. A request that gets no answer, is redirected or is interrupted is named as unanswered.
 */
export async function sent(fetch: Fetch, url: string, init: RequestInit): Promise<Outcome<Response, Problem>> {
  try {
    return accepted(await fetch(url, { ...init, redirect: "error" }));
  } catch {
    return refused({ problem: "no-answer" });
  }
}

/** The whole of an answer, or no answer when its body breaks before its end. */
export async function replyOf(response: Response): Promise<Outcome<Reply, Problem>> {
  try {
    return accepted({ status: response.status, succeeded: response.ok, text: await response.text() });
  } catch {
    return refused({ problem: "no-answer" });
  }
}

/** Sends a request, as `sent` does, and reads the whole answer. */
export async function replied(fetch: Fetch, url: string, init: RequestInit): Promise<Outcome<Reply, Problem>> {
  const response = await sent(fetch, url, init);
  return response.ok ? replyOf(response.value) : response;
}
