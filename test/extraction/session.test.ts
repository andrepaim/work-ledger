import { describe, expect, it, onTestFinished } from "vitest";
import { type Credential, inMemory, openSession } from "../../src/extraction/chatgpt/session.ts";
import {
  access,
  at,
  firstCode,
  gate,
  issuedClient,
  plan,
  type Route,
  refresh,
  type Scripted,
  type StandIn,
  standIn,
  urls,
} from "./stand-in.ts";

const hostId = "urn:uuid:00000000-0000-4000-8000-000000000001";
const never = () => new Promise<void>(() => undefined);
const exchanged =
  (overrides: Readonly<Record<string, unknown>>): Route =>
  async (_seen, stand) => ({
    json: {
      access_token: access(1),
      refresh_token: refresh(1),
      id_token: await stand.idToken(),
      expires_in: 3600,
      scope: plan,
      ...overrides,
    },
  });
const signedIn: Credential = {
  clientId: issuedClient,
  accessToken: access(1),
  refreshToken: refresh(1),
  expiresAt: at + 3_600_000,
};
const signedOut = {
  ok: false,
  refusal: { problem: "signed-out", status: undefined, code: undefined, param: undefined },
};

type Options = {
  readonly routes?: Readonly<Record<string, Route>>;
  readonly open?: (stand: StandIn) => (url: string) => void;
  readonly wait?: (ms: number) => Promise<void>;
};

/** A session over a fresh stand-in, its clock at `at` until a test moves it, with what it was given to record. */
async function setUp(options: Options = {}) {
  const stand = await standIn({ ...(options.routes === undefined ? {} : { routes: options.routes }) });
  onTestFinished(() => stand.close());
  const clock = { now: at };
  const keeper = inMemory();
  let drawn = 0;
  const session = openSession({
    fetch: stand.fetch,
    now: () => clock.now,
    random: () => {
      drawn += 1;
      return `invented-random-${drawn}`;
    },
    open: options.open?.(stand) ?? stand.browser(),
    wait: options.wait ?? never,
    hostId,
    keeper,
  });
  return { stand, clock, keeper, session };
}

/** A session already signed in through the stand-in. */
async function connected(options: Options = {}) {
  const set = await setUp(options);
  expect(await set.session.connect(new AbortController().signal)).toEqual({ ok: true, value: undefined });
  return set;
}

const formOf = (body: string | undefined) => Object.fromEntries(new URLSearchParams(body));

describe("accept-model-sign-in: the sign-in returns to this machine and keeps nothing unless the answer matches", () => {
  it("opens OpenAI's sign-in in the browser with a fresh state, nonce and verifier, and a listener on 127.0.0.1", async () => {
    const { stand } = await connected();
    const [opened] = stand.opened;

    expect(opened?.searchParams.get("redirect_uri")).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
    expect(opened?.searchParams.get("state")).toBe("invented-random-1");
    expect(opened?.searchParams.get("nonce")).toBe("invented-random-2");
    expect(opened?.searchParams.get("ext_agent_host_id")).toBe(hostId);
    expect(stand.opened).toHaveLength(1);
  });

  it("exchanges the callback's code for the issued client and keeps the credential it grants, in memory", async () => {
    const { stand, keeper } = await connected();
    const [exchange] = stand.to(urls.token);

    expect(exchange?.method).toBe("POST");
    expect(formOf(exchange?.body)).toEqual({
      grant_type: "authorization_code",
      client_id: issuedClient,
      code: firstCode,
      code_verifier: "invented-random-3",
      redirect_uri: stand.opened[0]?.searchParams.get("redirect_uri"),
      resource: "https://api.openai.com/v1",
    });
    expect(keeper.held()).toEqual(signedIn);
    expect(stand.strays).toEqual([]);
  });

  it("stops listening once the sign-in has its answer", async () => {
    let redirect = "";
    const { session } = await setUp({
      open: (stand) => (url) => {
        redirect = String(new URL(url).searchParams.get("redirect_uri"));
        stand.browser()(url);
      },
    });
    await session.connect(new AbortController().signal);

    await expect(fetch(`${redirect}?state=invented-random-1&code=again&client_id=${issuedClient}`)).rejects.toThrow();
  });

  it("turns away a request that is not this sign-in's callback, and keeps waiting for the one that is", async () => {
    const pages: { status: number; type: string | null; text: string }[] = [];
    const { session, keeper } = await setUp({
      open: (stand) => (url) => {
        const redirect = String(new URL(url).searchParams.get("redirect_uri"));
        const visit = async (target: string) => {
          const reply = await fetch(target);
          pages.push({ status: reply.status, type: reply.headers.get("content-type"), text: await reply.text() });
        };
        void (async () => {
          await visit(`${redirect}?state=forged&code=forged&client_id=${issuedClient}`);
          await visit(new URL("/favicon.ico", redirect).href);
          stand.browser()(url);
        })();
      },
    });

    expect(await session.connect(new AbortController().signal)).toEqual({ ok: true, value: undefined });
    const turnedAway = {
      status: 400,
      type: "text/plain; charset=utf-8",
      text: "work-ledger is not waiting for this.",
    };
    expect(pages).toEqual([turnedAway, turnedAway]);
    expect(keeper.held()).toEqual(signedIn);
  });

  it("tells the browser the sign-in reached work-ledger", async () => {
    const pages: { status: number; type: string | null; text: string }[] = [];
    const { session } = await setUp({
      open: () => (url) => {
        const authorization = new URL(url);
        const callback = new URL(String(authorization.searchParams.get("redirect_uri")));
        callback.search = new URLSearchParams({
          state: String(authorization.searchParams.get("state")),
          error: "access_denied",
        }).toString();
        void fetch(callback).then(async (reply) => {
          pages.push({ status: reply.status, type: reply.headers.get("content-type"), text: await reply.text() });
        });
      },
    });
    await session.connect(new AbortController().signal);
    await expect.poll(() => pages).toHaveLength(1);

    expect(pages).toEqual([
      {
        status: 200,
        type: "text/plain; charset=utf-8",
        text: "work-ledger has the answer. You can close this tab and return to the terminal.",
      },
    ]);
  });

  it("names a sign-in the person declined, and asks OpenAI nothing more", async () => {
    const { stand, session, keeper } = await setUp({
      open: (stand) => stand.browser({ error: "access_denied", code: null }),
    });

    expect(await session.connect(new AbortController().signal)).toEqual({
      ok: false,
      refusal: { problem: "declined" },
    });
    expect(keeper.held()).toBeUndefined();
    expect(stand.seen).toEqual([]);
  });

  it("names a callback without a code, and one that carries another error", async () => {
    const withoutCode = await setUp({ open: (stand) => stand.browser({ code: null }) });
    const failing = await setUp({ open: (stand) => stand.browser({ error: "server_error" }) });

    expect(await withoutCode.session.connect(new AbortController().signal)).toEqual({
      ok: false,
      refusal: { problem: "unexpected-answer", field: "code" },
    });
    expect(await failing.session.connect(new AbortController().signal)).toEqual({
      ok: false,
      refusal: { problem: "refused", status: undefined, code: "server_error", param: undefined },
    });
    expect(withoutCode.keeper.held()).toBeUndefined();
  });

  it("gives up after five minutes without a callback, and stops listening", async () => {
    const waited: number[] = [];
    let redirect = "";
    const { session, keeper } = await setUp({
      open: () => (url) => {
        redirect = String(new URL(url).searchParams.get("redirect_uri"));
      },
      wait: (ms) => {
        waited.push(ms);
        return Promise.resolve();
      },
    });

    expect(await session.connect(new AbortController().signal)).toEqual({
      ok: false,
      refusal: { problem: "timed-out" },
    });
    expect(waited).toEqual([300_000]);
    expect(keeper.held()).toBeUndefined();
    await expect(fetch(`${redirect}?state=invented-random-1&code=late&client_id=${issuedClient}`)).rejects.toThrow();
  });

  it("stops waiting when interrupted, and stops listening", async () => {
    const interrupt = new AbortController();
    let redirect = "";
    const { session } = await setUp({
      open: () => (url) => {
        redirect = String(new URL(url).searchParams.get("redirect_uri"));
        interrupt.abort();
      },
    });

    expect(await session.connect(interrupt.signal)).toEqual({ ok: false, refusal: { problem: "cancelled" } });
    await expect(fetch(`${redirect}?state=invented-random-1&code=late&client_id=${issuedClient}`)).rejects.toThrow();
  });

  it("keeps the credential of a sign-in interrupted while its code is exchanged, so that disconnecting revokes it", async () => {
    const interrupt = new AbortController();
    const { opened: released, open: release } = gate();
    const { session, keeper, stand } = await setUp({
      routes: {
        [urls.token]: async (seen, stand) => {
          interrupt.abort();
          release();
          return { ...(await exchanged({})(seen, stand)), after: released };
        },
      },
    });

    expect(await session.connect(interrupt.signal)).toEqual({ ok: true, value: undefined });
    expect(keeper.held()).toEqual(signedIn);
    expect(await session.disconnect()).toBe("revoked");
    expect(stand.to(urls.revocation)).toHaveLength(1);
  });

  it.each([
    ["another nonce", { nonce: "invented-other-nonce" }, false],
    ["no nonce", { nonce: undefined }, false],
    ["another issuer", { iss: "https://auth.openai.com.example" }, false],
    ["another audience", { aud: "invented-other-client" }, false],
    ["an expiry already past by the session's clock", { exp: Math.floor(at / 1000) - 1 }, false],
    ["no expiry", { exp: undefined }, false],
    ["a signature by another key", {}, true],
  ])("refuses an ID token with %s, and keeps nothing", async (_what, claims, foreign) => {
    const { session, keeper } = await setUp({
      routes: {
        [urls.token]: async (seen, stand) => exchanged({ id_token: await stand.idToken(claims, foreign) })(seen, stand),
      },
    });

    expect(await session.connect(new AbortController().signal)).toEqual({
      ok: false,
      refusal: { problem: "id-token-not-verified" },
    });
    expect(keeper.held()).toBeUndefined();
  });

  it("refuses an ID token that is not a signed token at all", async () => {
    const { session } = await setUp({ routes: { [urls.token]: exchanged({ id_token: "invented-not-a-jwt" }) } });

    expect(await session.connect(new AbortController().signal)).toEqual({
      ok: false,
      refusal: { problem: "id-token-not-verified" },
    });
  });

  it("refuses a sign-in that does not grant use of the plan, and keeps nothing", async () => {
    const { session, keeper } = await setUp({
      routes: { [urls.token]: exchanged({ scope: "openid profile email offline_access resource.invoke" }) },
    });

    expect(await session.connect(new AbortController().signal)).toEqual({
      ok: false,
      refusal: { problem: "not-entitled", status: undefined, code: undefined, param: undefined },
    });
    expect(keeper.held()).toBeUndefined();
  });

  it("names an exchange OpenAI refused, answered in another shape, or did not answer", async () => {
    const refusing = await setUp({
      routes: { [urls.token]: () => ({ status: 400, json: { error: "invalid_grant" } }) },
    });
    const garbled = await setUp({ routes: { [urls.token]: exchanged({ expires_in: "soon" }) } });
    const silent = await setUp({ routes: { [urls.token]: () => ({ broken: true }) } });
    const signal = new AbortController().signal;

    expect(await refusing.session.connect(signal)).toEqual({
      ok: false,
      refusal: { problem: "signed-out", status: 400, code: "invalid_grant", param: undefined },
    });
    expect(await garbled.session.connect(signal)).toEqual({
      ok: false,
      refusal: { problem: "unexpected-answer", field: "expires_in" },
    });
    expect(await silent.session.connect(signal)).toEqual({ ok: false, refusal: { problem: "no-answer" } });
    expect([refusing, garbled, silent].map(({ keeper }) => keeper.held())).toEqual([undefined, undefined, undefined]);
  });
});

describe("accept-model-credential-in-memory: the credential is refreshed before it expires, and revoked and forgotten", () => {
  it("gives the access token as it is until two minutes before it expires", async () => {
    const { session, clock, stand } = await connected();
    clock.now = at + 3_600_000 - 120_001;

    expect(await session.token()).toEqual({ ok: true, value: access(1) });
    expect(stand.to(urls.token)).toHaveLength(1);
  });

  it("refreshes it two minutes before it expires, and keeps the new one with its own expiry", async () => {
    const { session, clock, stand, keeper } = await connected();
    clock.now = at + 3_600_000 - 120_000;

    expect(await session.token()).toEqual({ ok: true, value: access(2) });
    expect(formOf(stand.to(urls.token)[1]?.body)).toEqual({
      grant_type: "refresh_token",
      client_id: issuedClient,
      refresh_token: refresh(1),
      resource: "https://api.openai.com/v1",
    });
    expect(keeper.held()).toEqual({
      clientId: issuedClient,
      accessToken: access(2),
      refreshToken: refresh(2),
      expiresAt: clock.now + 3_600_000,
    });
    expect(await session.token()).toEqual({ ok: true, value: access(2) });
  });

  it("refreshes on demand, and keeps the refresh token and the plan when the answer does not replace them", async () => {
    const { session, keeper, clock } = await connected({
      routes: {
        [urls.token]: (seen, stand) =>
          seen.body.includes("refresh_token=")
            ? { json: { access_token: access(9), expires_in: 60 } }
            : exchanged({})(seen, stand),
      },
    });
    clock.now = at + 1000;

    expect(await session.refresh()).toEqual({ ok: true, value: access(9) });
    expect(keeper.held()).toEqual({ ...signedIn, accessToken: access(9), expiresAt: at + 1000 + 60_000 });
  });

  it("refreshes once for calls that ask at the same time", async () => {
    const { session, clock, stand } = await connected();
    clock.now = at + 3_600_000;

    expect(await Promise.all([session.token(), session.token(), session.refresh()])).toEqual([
      { ok: true, value: access(2) },
      { ok: true, value: access(2) },
      { ok: true, value: access(2) },
    ]);
    expect(stand.to(urls.token)).toHaveLength(2);
    expect(await session.refresh()).toEqual({ ok: true, value: access(3) });
  });

  it("forgets the credential when OpenAI says the refresh token can never work again", async () => {
    const { session, keeper } = await connected({
      routes: {
        [urls.token]: (seen, stand) =>
          seen.body.includes("grant_type=refresh_token")
            ? { status: 400, json: { error: "refresh_token_reused" } }
            : exchanged({})(seen, stand),
      },
    });

    expect(await session.refresh()).toEqual({
      ok: false,
      refusal: { problem: "signed-out", status: 400, code: "refresh_token_reused", param: undefined },
    });
    expect(keeper.held()).toBeUndefined();
    expect(await session.token()).toEqual(signedOut);
  });

  it("keeps the credential when a refresh fails for another reason", async () => {
    let refreshed = 0;
    const { session, keeper } = await connected({
      routes: {
        [urls.token]: (seen, stand) => {
          if (!seen.body.includes("grant_type=refresh_token")) {
            return exchanged({})(seen, stand);
          }
          const failures: readonly Scripted[] = [
            { status: 503, json: { error: { code: "subscription_sharing_user_unavailable" } } },
            { broken: true },
            { json: { access_token: 1 } },
          ];
          refreshed += 1;
          return failures[refreshed - 1] ?? {};
        },
      },
    });

    expect(await session.refresh()).toEqual({
      ok: false,
      refusal: { problem: "refused", status: 503, code: "subscription_sharing_user_unavailable", param: undefined },
    });
    expect(await session.refresh()).toEqual({ ok: false, refusal: { problem: "no-answer" } });
    expect(await session.refresh()).toEqual({
      ok: false,
      refusal: { problem: "unexpected-answer", field: "access_token" },
    });
    expect(keeper.held()).toEqual(signedIn);
  });

  it("forgets the credential when a refresh no longer grants use of the plan", async () => {
    const { session, keeper } = await connected({
      routes: {
        [urls.token]: (seen, stand) =>
          seen.body.includes("grant_type=refresh_token")
            ? { json: { access_token: access(2), expires_in: 3600, scope: "openid" } }
            : exchanged({})(seen, stand),
      },
    });

    expect(await session.refresh()).toEqual({
      ok: false,
      refusal: { problem: "not-entitled", status: undefined, code: undefined, param: undefined },
    });
    expect(keeper.held()).toBeUndefined();
  });

  it("names a session that is not signed in", async () => {
    const { session, stand } = await setUp();

    expect(await session.token()).toEqual(signedOut);
    expect(await session.refresh()).toEqual(signedOut);
    expect(stand.seen).toEqual([]);
  });

  it("disconnecting revokes the refresh token at the endpoint OpenAI's discovery names, and forgets the credential", async () => {
    const { session, stand, keeper } = await connected();

    expect(await session.disconnect()).toBe("revoked");
    expect(stand.seen.slice(-2).map(({ method, url }) => [method, url])).toEqual([
      ["GET", urls.discovery],
      ["POST", urls.revocation],
    ]);
    expect(formOf(stand.to(urls.revocation)[0]?.body)).toEqual({
      token: refresh(1),
      token_type_hint: "refresh_token",
      client_id: issuedClient,
    });
    expect(keeper.held()).toBeUndefined();
    expect(await session.token()).toEqual(signedOut);
    expect(await session.disconnect()).toBe("not-signed-in");
  });

  it.each([
    ["OpenAI refuses the revocation", { [urls.revocation]: () => ({ status: 500, text: "" }) }],
    ["the revocation gets no answer", { [urls.revocation]: () => ({ broken: true as const }) }],
    ["discovery gets no answer", { [urls.discovery]: () => ({ broken: true as const }) }],
    [
      "discovery names no revocation endpoint",
      { [urls.discovery]: () => ({ json: { issuer: "https://auth.openai.com" } }) },
    ],
    [
      "discovery names an endpoint elsewhere",
      { [urls.discovery]: () => ({ json: { revocation_endpoint: "https://revoke.invented.example/oauth/revoke" } }) },
    ],
  ])("forgets the credential and says revocation is not confirmed when %s", async (_what, routes) => {
    const { session, keeper, stand } = await connected({ routes });

    expect(await session.disconnect()).toBe("not-confirmed");
    expect(keeper.held()).toBeUndefined();
    expect(stand.strays).toEqual([]);
  });

  it("disconnecting during a refresh waits for it, then revokes the refresh token it brought", async () => {
    const { session, stand, keeper, clock } = await connected();
    clock.now = at + 3_600_000;

    const [token, ended] = await Promise.all([session.token(), session.disconnect()]);

    expect(token).toEqual({ ok: true, value: access(2) });
    expect(ended).toBe("revoked");
    expect(formOf(stand.to(urls.revocation)[0]?.body)).toMatchObject({ token: refresh(2) });
    expect(keeper.held()).toBeUndefined();
  });

  it("says there is nothing to revoke when not signed in, and asks OpenAI nothing", async () => {
    const { session, stand } = await setUp();

    expect(await session.disconnect()).toBe("not-signed-in");
    expect(stand.seen).toEqual([]);
  });
});
