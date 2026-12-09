import { describe, expect, it, onTestFinished } from "vitest";
import { openClient } from "../../src/extraction/chatgpt/client.ts";
import type { Request } from "../../src/extraction/chatgpt/protocol.ts";
import { inMemory, openSession } from "../../src/extraction/chatgpt/session.ts";
import {
  access,
  answerEvents,
  at,
  gate,
  issuedClient,
  type Route,
  refresh,
  type Scripted,
  standIn,
  urls,
} from "./stand-in.ts";

const request: Request = {
  model: "invented-model-a",
  instructions: "Invented instructions.",
  parts: [
    { kind: "text", text: "What is the total?" },
    { kind: "image", mimeType: "image/png", data: new Uint8Array([137, 80, 78, 71]) },
  ],
};
const sentBody = {
  model: "invented-model-a",
  instructions: "Invented instructions.",
  input: [
    {
      role: "user",
      content: [
        { type: "input_text", text: "What is the total?" },
        { type: "input_image", image_url: "data:image/png;base64,iVBORw==" },
      ],
    },
  ],
  store: false,
  stream: true,
};
const answered = { ok: true, value: { text: "O total é 48000.", ended: "completed" } };

/** The answers a route gives, one per request, the last one again for any request after. */
const inTurn = (...answers: readonly Scripted[]): Route => {
  let index = 0;
  return () => {
    index += 1;
    return answers[Math.min(index, answers.length) - 1] ?? {};
  };
};

/** A client over a session signed in through a fresh stand-in, with the given routes, or not signed in. */
async function setUp(routes: Readonly<Record<string, Route>> = {}, signIn = true) {
  const stand = await standIn({
    routes: { [urls.responses]: () => ({ events: answerEvents("O total é ", "48000.") }), ...routes },
  });
  onTestFinished(() => stand.close());
  const keeper = inMemory();
  if (signIn) {
    keeper.keep({
      hostId: "urn:uuid:00000000-0000-4000-8000-000000000001",
      clientId: issuedClient,
      credential: { accessToken: access(1), refreshToken: refresh(1), expiresAt: at + 3_600_000 },
    });
  }
  const session = openSession({
    fetch: stand.fetch,
    now: () => at,
    random: () => "invented-random",
    open: stand.browser(),
    wait: () => new Promise(() => undefined),
    hostId: () => "urn:uuid:00000000-0000-4000-8000-000000000001",
    keeper,
  });
  return { stand, keeper, client: openClient(session, stand.fetch) };
}

const unauthorized: Scripted = { status: 401, json: { detail: "Invented." } };
const call = (client: Awaited<ReturnType<typeof setUp>>["client"]) =>
  client.call(request, new AbortController().signal);

describe("accept-model-call: a call sends the request unstored, streams the answer, follows no redirect, and retries a 401 once", () => {
  it("posts the request as JSON with the access token, asks for an event stream, and gives the streamed answer", async () => {
    const { stand, client } = await setUp();

    expect(await call(client)).toEqual(answered);
    const [sent] = stand.to(urls.responses);
    expect(sent?.method).toBe("POST");
    expect(sent?.headers).toMatchObject({
      authorization: `Bearer ${access(1)}`,
      "content-type": "application/json",
      accept: "text/event-stream",
    });
    expect(JSON.parse(String(sent?.body))).toEqual(sentBody);
  });

  it("refreshes the sign-in once after a 401 and sends the same request again with the new token", async () => {
    const { stand, client } = await setUp({
      [urls.responses]: inTurn(unauthorized, { events: answerEvents("O total é ", "48000.") }),
    });

    expect(await call(client)).toEqual(answered);
    const sent = stand.to(urls.responses);
    expect(sent.map(({ headers }) => headers.authorization)).toEqual([`Bearer ${access(1)}`, `Bearer ${access(2)}`]);
    expect(sent[1]?.body).toBe(sent[0]?.body);
    expect(stand.to(urls.token)).toHaveLength(1);
  });

  it("names a second 401 as signed out, without refreshing again", async () => {
    const { stand, client } = await setUp({ [urls.responses]: () => unauthorized });

    expect(await call(client)).toEqual({
      ok: false,
      refusal: { problem: "signed-out", status: 401, code: undefined, param: undefined },
    });
    expect(stand.to(urls.responses)).toHaveLength(2);
    expect(stand.to(urls.token)).toHaveLength(1);
  });

  it("does not send the request again when the refresh after a 401 fails", async () => {
    const { stand, client } = await setUp({
      [urls.responses]: () => unauthorized,
      [urls.token]: () => ({ status: 400, json: { error: "invalid_grant" } }),
    });

    expect(await call(client)).toEqual({
      ok: false,
      refusal: { problem: "signed-out", status: 400, code: "invalid_grant", param: undefined },
    });
    expect(stand.to(urls.responses)).toHaveLength(1);
  });

  it("does not follow a redirect", async () => {
    const elsewhere = "https://api.openai.com/v1/elsewhere";
    const { stand, client } = await setUp({
      [urls.responses]: () => ({ location: elsewhere }),
      [elsewhere]: () => ({ events: answerEvents("O total é ", "48000.") }),
    });

    expect(await call(client)).toEqual({ ok: false, refusal: { problem: "no-answer" } });
    expect(stand.to(elsewhere)).toEqual([]);
  });

  it("stops a call when interrupted", async () => {
    const interrupt = new AbortController();
    const { opened: released, open: release } = gate();
    const { client } = await setUp({
      [urls.responses]: () => {
        interrupt.abort();
        release();
        return { events: answerEvents("O total é ", "48000."), after: released };
      },
    });

    expect(await client.call(request, interrupt.signal)).toEqual({ ok: false, refusal: { problem: "no-answer" } });
  });
});

describe("accept-model-problems-named: a call OpenAI refuses is named, with the status, code and parameter", () => {
  it.each([
    [
      400,
      { code: "subscription_sharing_unsupported_capability", param: "input[0].content[1]" },
      "unsupported-capability",
    ],
    [429, { code: "subscription_sharing_usage_limit_exceeded" }, "usage-limit"],
    [403, { code: "subscription_sharing_user_not_eligible" }, "not-entitled"],
  ])("names a %i answer with %o as %s", async (status, error, problem) => {
    const { client } = await setUp({
      [urls.responses]: () => ({ status, json: { error: { message: "Invented.", ...error } } }),
    });

    expect(await call(client)).toEqual({ ok: false, refusal: { problem, status, param: undefined, ...error } });
  });

  it("names a refusal whose body breaks, a call that is not signed in, and a call that gets no answer", async () => {
    const broken = await setUp({ [urls.responses]: () => ({ status: 400, broken: true }) });
    const signedOut = await setUp({}, false);
    const silent = await setUp({ [urls.responses]: () => ({ broken: true }) });

    expect(await call(broken.client)).toEqual({ ok: false, refusal: { problem: "no-answer" } });
    expect(await call(signedOut.client)).toEqual({
      ok: false,
      refusal: { problem: "signed-out", status: undefined, code: undefined, param: undefined },
    });
    expect(signedOut.stand.seen).toEqual([]);
    expect(await call(silent.client)).toEqual({ ok: false, refusal: { problem: "interrupted" } });
  });

  it("lists the models offered to the account, with the access token", async () => {
    const { stand, client } = await setUp();

    expect(await client.models()).toEqual({ ok: true, value: ["invented-model-a", "invented-model-b"] });
    expect(stand.to(urls.models).map(({ method, headers }) => [method, headers.authorization])).toEqual([
      ["GET", `Bearer ${access(1)}`],
    ]);
  });

  it("lists the models again after a 401 and one refresh", async () => {
    const { stand, client } = await setUp({
      [urls.models]: inTurn(unauthorized, { json: { models: [{ slug: "invented-model-c", visibility: "list" }] } }),
    });

    expect(await client.models()).toEqual({ ok: true, value: ["invented-model-c"] });
    expect(stand.to(urls.models).map(({ headers }) => headers.authorization)).toEqual([
      `Bearer ${access(1)}`,
      `Bearer ${access(2)}`,
    ]);
  });

  it("names a list of models that is refused, garbled, broken or not signed in", async () => {
    const refusing = await setUp({ [urls.models]: () => ({ status: 403, json: { detail: "Invented." } }) });
    const garbled = await setUp({ [urls.models]: () => ({ json: { data: [] } }) });
    const broken = await setUp({ [urls.models]: () => ({ broken: true }) });
    const signedOut = await setUp({}, false);

    expect(await refusing.client.models()).toEqual({
      ok: false,
      refusal: { problem: "not-entitled", status: 403, code: undefined, param: undefined },
    });
    expect(await garbled.client.models()).toEqual({
      ok: false,
      refusal: { problem: "unexpected-answer", field: "models" },
    });
    expect(await broken.client.models()).toEqual({ ok: false, refusal: { problem: "no-answer" } });
    expect((await signedOut.client.models()).ok).toBe(false);
    expect(signedOut.stand.seen).toEqual([]);
  });
});
