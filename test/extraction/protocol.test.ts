import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  authorizationUrl,
  callbackOf,
  exchangeForm,
  grantOf,
  modelsOf,
  refreshForm,
  refusalOf,
  renewalOf,
  requestBody,
  revocationEndpointOf,
  revocationForm,
} from "../../src/extraction/chatgpt/protocol.ts";

const attempt = {
  state: "invented-state",
  nonce: "invented-nonce",
  verifier: "invented-verifier",
  redirectUri: "http://127.0.0.1:1455/auth/callback",
  clientId: undefined,
} as const;
const returning = { ...attempt, clientId: "invented-client" } as const;
/** A request a browser sends to the listener: a GET to its own address, with `target` as the path and query. */
const visit = (target: string) => ({ method: "GET", host: "127.0.0.1:1455", target });
const callback = (query: string, to: typeof attempt | typeof returning = attempt) =>
  callbackOf(to, visit(`/auth/callback?${query}`));
const unexpected = (field: string) => ({ ok: false, refusal: { problem: "unexpected-answer", field } });
const notJson = { ok: false, refusal: { problem: "not-json" } };
const grant = {
  access_token: "invented-access",
  refresh_token: "invented-refresh",
  id_token: "invented-id",
  token_type: "Bearer",
  expires_in: 3600,
  scope: "openid chatgpt.tokens.use.direct",
};
const json = (value: unknown) => JSON.stringify(value);
const formOf = (form: URLSearchParams) => [...form.entries()];

describe("accept-model-sign-in: the sign-in asks OpenAI for plan use and accepts only its own answer", () => {
  it("opens OpenAI's authorization page for a new client of this host, with PKCE, state, nonce and the plan's scopes", () => {
    const url = new URL(authorizationUrl(attempt, "urn:uuid:00000000-0000-4000-8000-000000000001"));

    expect(`${url.origin}${url.pathname}`).toBe("https://auth.openai.com/api/accounts/authorize");
    expect([...url.searchParams.entries()]).toEqual([
      ["client_id", "dynamic_agent_client"],
      ["agent_name_hint", "work-ledger"],
      ["ext_agent_host_id", "urn:uuid:00000000-0000-4000-8000-000000000001"],
      ["response_type", "code"],
      ["redirect_uri", "http://127.0.0.1:1455/auth/callback"],
      ["scope", "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"],
      ["resource", "https://api.openai.com/v1"],
      ["state", "invented-state"],
      ["nonce", "invented-nonce"],
      ["code_challenge_method", "S256"],
      // The SHA-256 of "invented-verifier", in base64url without padding.
      ["code_challenge", "td3eRcHetWBk_GxZ2qoqDjdRiYP-aDGV1uGnopD9EhA"],
    ]);
  });

  it("takes the code and the issued client from this attempt's callback", () => {
    expect(callback("state=invented-state&code=invented-code&client_id=invented-client&scope=openid")).toEqual({
      ok: true,
      value: { code: "invented-code", clientId: "invented-client" },
    });
  });

  it("reads a value that holds a question mark whole", () => {
    expect(callback("state=invented-state&code=invented?code&client_id=invented-client")).toEqual({
      ok: true,
      value: { code: "invented?code", clientId: "invented-client" },
    });
  });

  it.each([
    ["another state", "/auth/callback?state=forged&code=c&client_id=x"],
    ["no state", "/auth/callback?code=c&client_id=x"],
    ["another state that declines", "/auth/callback?state=forged&error=access_denied"],
  ])("does not take a request to the listener with %s for this attempt's answer", (_what, target) => {
    expect(callbackOf(attempt, visit(target))).toBeUndefined();
  });

  it("names a sign-in the person declined, and any other error OpenAI sent back", () => {
    expect(callback("state=invented-state&error=access_denied")).toEqual({
      ok: false,
      refusal: { problem: "declined" },
    });
    expect(callback("state=invented-state&error=server_error&error_description=x")).toEqual({
      ok: false,
      refusal: { problem: "refused", status: undefined, code: "server_error", param: undefined },
    });
  });

  it.each([
    ["no code", "client_id=invented-client", "code"],
    ["an empty code", "code=&client_id=invented-client", "code"],
    ["no issued client", "code=invented-code", "client_id"],
    ["an empty issued client", "code=invented-code&client_id=", "client_id"],
    [
      "the registration entry point for the issued client",
      "code=invented-code&client_id=dynamic_agent_client",
      "client_id",
    ],
  ])("names the field of a callback with %s", (_what, query, field) => {
    expect(callback(`state=invented-state&${query}`)).toEqual(unexpected(field));
  });
});

describe("accept-model-sign-in-reused: a later sign-in reuses the host id and the client OpenAI issued", () => {
  it("opens OpenAI's authorization page for the issued client, without naming a new one", () => {
    const url = new URL(authorizationUrl(returning, "urn:uuid:00000000-0000-4000-8000-000000000001"));

    expect([...url.searchParams.entries()]).toEqual([
      ["client_id", "invented-client"],
      ["ext_agent_host_id", "urn:uuid:00000000-0000-4000-8000-000000000001"],
      ["response_type", "code"],
      ["redirect_uri", "http://127.0.0.1:1455/auth/callback"],
      ["scope", "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"],
      ["resource", "https://api.openai.com/v1"],
      ["state", "invented-state"],
      ["nonce", "invented-nonce"],
      ["code_challenge_method", "S256"],
      ["code_challenge", "td3eRcHetWBk_GxZ2qoqDjdRiYP-aDGV1uGnopD9EhA"],
    ]);
  });

  it("takes the callback of a later sign-in with the same client, or with none named", () => {
    const value = { code: "invented-code", clientId: "invented-client" };

    expect(callback("state=invented-state&code=invented-code&client_id=invented-client", returning)).toEqual({
      ok: true,
      value,
    });
    expect(callback("state=invented-state&code=invented-code", returning)).toEqual({ ok: true, value });
  });

  it.each([
    ["another client", "code=invented-code&client_id=invented-other-client"],
    ["an empty client", "code=invented-code&client_id="],
    ["the registration entry point", "code=invented-code&client_id=dynamic_agent_client"],
  ])("names the client of a later sign-in's callback that names %s", (_what, query) => {
    expect(callback(`state=invented-state&${query}`, returning)).toEqual(unexpected("client_id"));
  });
});

describe("accept-model-listener-strict: the listener answers only its own callback", () => {
  const good = "/auth/callback?state=invented-state&code=invented-code&client_id=invented-client";

  it.each([
    ["a POST", { method: "POST" }],
    ["a HEAD", { method: "HEAD" }],
    ["no method", { method: undefined }],
    ["the host named localhost", { host: "localhost:1455" }],
    ["another port", { host: "127.0.0.1:1456" }],
    ["another host", { host: "invented.example" }],
    ["no host", { host: undefined }],
  ])("does not take %s for the callback", (_what, change) => {
    expect(callbackOf(attempt, { ...visit(good), ...change })).toBeUndefined();
  });

  it.each([
    ["another path", "/favicon.ico?state=invented-state&code=c&client_id=x"],
    ["the path with a slash after it", "/auth/callback/?state=invented-state&code=c&client_id=x"],
    ["the path in capitals", "/AUTH/callback?state=invented-state&code=c&client_id=x"],
    ["the path through another folder", "/auth/../auth/callback?state=invented-state&code=c&client_id=x"],
    ["the path with an encoded slash", "/auth%2Fcallback?state=invented-state&code=c&client_id=x"],
    ["another host in the path", "//invented.example/auth/callback?state=invented-state&code=c&client_id=x"],
    ["a full address", "http://127.0.0.1:1455/auth/callback?state=invented-state&code=c&client_id=x"],
    ["the state twice", "/auth/callback?state=invented-state&state=invented-state&code=c&client_id=x"],
    ["the code twice", "/auth/callback?state=invented-state&code=c&code=d&client_id=x"],
    ["the client twice", "/auth/callback?state=invented-state&code=c&client_id=x&client_id=y"],
    ["the error twice", "/auth/callback?state=invented-state&error=access_denied&error=server_error"],
    ["an empty parameter twice", "/auth/callback?state=invented-state&code=c&client_id=x&scope=&scope="],
  ])("does not take a request with %s for the callback", (_what, target) => {
    expect(callbackOf(attempt, visit(target))).toBeUndefined();
  });

  it("takes the exact callback only, whatever else is asked of the listener", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("GET", "POST", "PUT", undefined),
        fc.constantFrom("127.0.0.1:1455", "127.0.0.1:80", "localhost:1455", undefined),
        fc.constantFrom("/auth/callback", "/auth/callback/", "/", "//x/auth/callback"),
        fc.boolean(),
        (method, host, path, twice) => {
          const query = `state=invented-state${twice ? "&state=invented-state" : ""}&code=c&client_id=x`;
          const taken = callbackOf(attempt, { method, host, target: `${path}?${query}` }) !== undefined;

          expect(taken).toBe(method === "GET" && host === "127.0.0.1:1455" && path === "/auth/callback" && !twice);
        },
      ),
    );
  });

  it("exchanges the code for the issued client, with the verifier, the same redirect and the API as the resource", () => {
    expect(formOf(exchangeForm(attempt, { code: "invented-code", clientId: "invented-client" }))).toEqual([
      ["grant_type", "authorization_code"],
      ["client_id", "invented-client"],
      ["code", "invented-code"],
      ["code_verifier", "invented-verifier"],
      ["redirect_uri", "http://127.0.0.1:1455/auth/callback"],
      ["resource", "https://api.openai.com/v1"],
    ]);
  });

  it("reads the tokens and the granted scopes of the exchange's answer", () => {
    expect(grantOf(json(grant))).toEqual({
      ok: true,
      value: {
        accessToken: "invented-access",
        refreshToken: "invented-refresh",
        idToken: "invented-id",
        expiresIn: 3600,
        scopes: ["openid", "chatgpt.tokens.use.direct"],
      },
    });
  });
});

describe("accept-model-credential-refreshed: refreshing and revoking speak OpenAI's forms", () => {
  const credential = { clientId: "invented-client", refreshToken: "invented-refresh" };

  it("refreshes for the issued client with the refresh token and the API as the resource, asking no scope", () => {
    expect(formOf(refreshForm(credential))).toEqual([
      ["grant_type", "refresh_token"],
      ["client_id", "invented-client"],
      ["refresh_token", "invented-refresh"],
      ["resource", "https://api.openai.com/v1"],
    ]);
  });

  it("revokes the refresh token for the issued client", () => {
    expect(formOf(revocationForm(credential))).toEqual([
      ["token", "invented-refresh"],
      ["token_type_hint", "refresh_token"],
      ["client_id", "invented-client"],
    ]);
  });

  it("reads a refresh's answer, with or without a new refresh token and scopes", () => {
    expect(renewalOf(json({ access_token: "invented-access-2", expires_in: 60 }))).toEqual({
      ok: true,
      value: { accessToken: "invented-access-2", expiresIn: 60, refreshToken: undefined, scopes: undefined },
    });
    expect(renewalOf(json({ ...grant, id_token: undefined }))).toEqual({
      ok: true,
      value: {
        accessToken: "invented-access",
        expiresIn: 3600,
        refreshToken: "invented-refresh",
        scopes: ["openid", "chatgpt.tokens.use.direct"],
      },
    });
  });

  it("revokes at the endpoint OpenAI's discovery names, only when it is on OpenAI's sign-in origin", () => {
    const endpoint = (value: unknown) => revocationEndpointOf(json({ revocation_endpoint: value }));

    expect(endpoint("https://auth.openai.com/oauth/revoke")).toBe("https://auth.openai.com/oauth/revoke");
    expect(endpoint("https://auth.openai.com.example/oauth/revoke")).toBeUndefined();
    expect(endpoint("http://auth.openai.com/oauth/revoke")).toBeUndefined();
    expect(endpoint("https://api.openai.com/oauth/revoke")).toBeUndefined();
    expect(endpoint("not an address")).toBeUndefined();
    expect(endpoint(42)).toBeUndefined();
    expect(revocationEndpointOf("<html>")).toBeUndefined();
  });
});

describe("accept-model-problems-named: a refusal by OpenAI is named, and an answer of another shape names the field", () => {
  it.each([
    [403, { code: "subscription_sharing_user_not_eligible" }, "not-entitled"],
    [400, { code: "chatpass_v2_scope_not_authorized" }, "not-entitled"],
    [400, { code: "chatpass_v2_invalid_authorization_context" }, "not-entitled"],
    [400, { code: "subscription_sharing_user_not_eligible" }, "not-entitled"],
    [403, {}, "not-entitled"],
    [429, { code: "subscription_sharing_usage_limit_exceeded" }, "usage-limit"],
    [400, { code: "subscription_sharing_usage_limit_exceeded" }, "usage-limit"],
    [429, {}, "usage-limit"],
    [
      400,
      { code: "subscription_sharing_unsupported_capability", param: "input[0].content[1]" },
      "unsupported-capability",
    ],
    [401, {}, "signed-out"],
    [401, { code: "subscription_sharing_invalid_user" }, "signed-out"],
    [400, { code: "subscription_sharing_invalid_user" }, "signed-out"],
    [400, { code: "invalid_grant" }, "signed-out"],
    [400, { code: "invalid_refresh_token" }, "signed-out"],
    [400, { code: "token_expired" }, "signed-out"],
    [400, { code: "refresh_token_expired" }, "signed-out"],
    [400, { code: "refresh_token_invalidated" }, "signed-out"],
    [400, { code: "refresh_token_reused" }, "signed-out"],
    [400, { code: "invalid_client" }, "signed-out"],
    [403, { code: "subscription_sharing_route_not_supported" }, "refused"],
    [503, { code: "subscription_sharing_usage_unavailable" }, "refused"],
    [400, { code: "invalid_request_error", param: "text.format" }, "refused"],
    [500, {}, "refused"],
  ])("names a %i answer with %o as %s", (status, error, problem) => {
    const { code, param } = error as { readonly code?: string; readonly param?: string };

    expect(refusalOf(status, json({ error: { message: "Invented.", ...error } }))).toEqual({
      problem,
      status,
      code,
      param,
    });
  });

  it("reads an OAuth error given as text, and keeps the status of an answer that holds no code", () => {
    expect(refusalOf(400, json({ error: "invalid_grant", error_description: "Invented." }))).toEqual({
      problem: "signed-out",
      status: 400,
      code: "invalid_grant",
      param: undefined,
    });
    const none = { code: undefined, param: undefined };
    expect(refusalOf(503, json({ detail: "Invented." }))).toEqual({ problem: "refused", status: 503, ...none });
    expect(refusalOf(403, "<html>Forbidden</html>")).toEqual({ problem: "not-entitled", status: 403, ...none });
    expect(refusalOf(500, json({ error: { code: 7, param: ["input"] } }))).toEqual({
      problem: "refused",
      status: 500,
      ...none,
    });
  });

  it.each([
    ["no access token", { access_token: undefined }, "access_token"],
    ["an empty access token", { access_token: "" }, "access_token"],
    ["no lifetime", { expires_in: undefined }, "expires_in"],
    ["a lifetime of zero", { expires_in: 0 }, "expires_in"],
    ["a lifetime that is text", { expires_in: "3600" }, "expires_in"],
    ["a fractional lifetime", { expires_in: 1.5 }, "expires_in"],
    ["no refresh token", { refresh_token: undefined }, "refresh_token"],
    ["an empty refresh token", { refresh_token: "" }, "refresh_token"],
    ["no ID token", { id_token: undefined }, "id_token"],
    ["an ID token that is not text", { id_token: 1 }, "id_token"],
    ["no scopes", { scope: undefined }, "scope"],
    ["scopes in a list", { scope: ["openid"] }, "scope"],
  ])("names the field when the exchange's answer has %s", (_what, changes, field) => {
    expect(grantOf(json({ ...grant, ...changes }))).toEqual(unexpected(field));
  });

  it.each([
    ["no access token", { access_token: undefined }, "access_token"],
    ["no lifetime", { expires_in: undefined }, "expires_in"],
    ["a negative lifetime", { expires_in: -1 }, "expires_in"],
    ["an empty refresh token", { refresh_token: "" }, "refresh_token"],
    ["a refresh token that is not text", { refresh_token: 1 }, "refresh_token"],
    ["scopes that are not text", { scope: null }, "scope"],
  ])("names the field when a refresh's answer has %s", (_what, changes, field) => {
    expect(renewalOf(json({ ...grant, ...changes }))).toEqual(unexpected(field));
  });

  it("names a token answer that is not JSON", () => {
    expect(grantOf("<html>")).toEqual(notJson);
    expect(renewalOf("")).toEqual(notJson);
  });

  it("lists the models offered to the account, leaving out the hidden ones, in OpenAI's order", () => {
    const models = [
      { slug: "invented-b", display_name: "B", visibility: "list" },
      { slug: "invented-hidden", display_name: "H", visibility: "hide" },
      { slug: "invented-a", visibility: "list" },
    ];

    expect(modelsOf(json({ models }))).toEqual({ ok: true, value: ["invented-b", "invented-a"] });
    expect(modelsOf(json({ models: [] }))).toEqual({ ok: true, value: [] });
  });

  it.each([
    ["no list", {}, "models"],
    ["a list that is a record", { models: { slug: "invented" } }, "models"],
    [
      "a model with no slug",
      { models: [{ slug: "invented", visibility: "list" }, { visibility: "list" }] },
      "models[1].slug",
    ],
    ["a model with an empty slug", { models: [{ slug: "", visibility: "list" }] }, "models[0].slug"],
    ["a model with no visibility", { models: [{ slug: "invented" }] }, "models[0].visibility"],
  ])("names the field when the list of models has %s", (_what, answer, field) => {
    expect(modelsOf(json(answer))).toEqual(unexpected(field));
  });

  it("names a list of models that is not JSON", () => {
    expect(modelsOf("<html>")).toEqual(notJson);
  });
});

describe("accept-model-call: a request sends text, inline images and inline files, unstored and streamed", () => {
  const png = new Uint8Array([137, 80, 78, 71]);
  const pdf = new Uint8Array([37, 80, 68, 70]);

  it("sends the parts as one user message: text, the image and the file each inline as a data URL", () => {
    const body = requestBody({
      model: "invented-model",
      instructions: "Invented instructions.",
      parts: [
        { kind: "text", text: "What is the total?" },
        { kind: "image", mimeType: "image/png", data: png },
        { kind: "file", filename: "receipt.pdf", data: pdf },
      ],
    });

    expect(JSON.parse(body)).toEqual({
      model: "invented-model",
      instructions: "Invented instructions.",
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: "What is the total?" },
            { type: "input_image", image_url: "data:image/png;base64,iVBORw==" },
            { type: "input_file", filename: "receipt.pdf", file_data: "data:application/pdf;base64,JVBERg==" },
          ],
        },
      ],
      store: false,
      stream: true,
    });
  });

  it("asks for structured output with a strict JSON schema when a format is given", () => {
    const schema = { type: "object", properties: { total: { type: "integer" } }, required: ["total"] };
    const body = requestBody({
      model: "invented-model",
      instructions: "Invented.",
      parts: [{ kind: "image", mimeType: "image/jpeg", data: png }],
      format: { name: "invented_total", schema },
    });

    expect(JSON.parse(body)).toMatchObject({
      input: [{ role: "user", content: [{ type: "input_image", image_url: "data:image/jpeg;base64,iVBORw==" }] }],
      text: { format: { type: "json_schema", name: "invented_total", schema, strict: true } },
      store: false,
      stream: true,
    });
  });

  it("never sends tools, stored state or anything but the model, instructions, input, format, store and stream", () => {
    const part = fc.oneof(
      fc.record({ kind: fc.constant("text" as const), text: fc.string() }),
      fc.record({
        kind: fc.constant("image" as const),
        mimeType: fc.constant("image/png" as const),
        data: fc.uint8Array(),
      }),
      fc.record({ kind: fc.constant("file" as const), filename: fc.string(), data: fc.uint8Array() }),
    );
    const format = fc.option(fc.record({ name: fc.string(), schema: fc.dictionary(fc.string(), fc.jsonValue()) }), {
      nil: undefined,
    });
    fc.assert(
      fc.property(fc.string(), fc.string(), fc.array(part), format, (model, instructions, parts, chosen) => {
        const body = JSON.parse(
          requestBody({ model, instructions, parts, ...(chosen === undefined ? {} : { format: chosen }) }),
        ) as Readonly<Record<string, unknown>>;

        expect(Object.keys(body)).toEqual(
          chosen === undefined
            ? ["model", "instructions", "input", "store", "stream"]
            : ["model", "instructions", "input", "text", "store", "stream"],
        );
        expect(body["store"]).toBe(false);
        expect(body["stream"]).toBe(true);
      }),
    );
  });
});
