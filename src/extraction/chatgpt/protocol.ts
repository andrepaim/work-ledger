import { createHash } from "node:crypto";
import {
  type Check,
  fieldOf,
  invalidField,
  invalidRow,
  isCount,
  isText,
  parsed,
  type Unexpected,
  unexpected,
} from "../../core/fields.ts";
import { accepted, type Outcome, refused } from "../../core/outcome.ts";

/** OpenAI's addresses for signing in with ChatGPT and for using the plan: the only ones the model access asks. */
export const openAi = {
  authorize: "https://auth.openai.com/api/accounts/authorize",
  token: "https://auth.openai.com/api/accounts/oauth/token",
  discovery: "https://auth.openai.com/.well-known/openid-configuration",
  keys: "https://auth.openai.com/.well-known/jwks.json",
  responses: "https://api.openai.com/v1/responses",
  models: "https://api.openai.com/v1/models",
} as const;

/** Who signs the ID token, and the only origin a revocation is sent to. */
export const issuer = "https://auth.openai.com";

/** The scope without which a valid sign-in may not use the ChatGPT plan. */
export const planScope = "chatgpt.tokens.use.direct";

/** The path the browser comes back to on the loopback listener. */
export const callbackPath = "/auth/callback";

const resource = "https://api.openai.com/v1";

/** The entry point of a first registration, never the id of an issued client. */
const registration = "dynamic_agent_client";

/**
 * One sign-in: fresh random values, the exact loopback address the browser comes back to, and the client OpenAI issued
 * this host at its first sign-in, when it has signed in before.
 */
export type Attempt = {
  readonly state: string;
  readonly nonce: string;
  readonly verifier: string;
  readonly redirectUri: string;
  readonly clientId: string | undefined;
};

/** A request that reached the sign-in's listener: its method, its Host header, and its path with the query. */
export type Visit = {
  readonly method: string | undefined;
  readonly host: string | undefined;
  readonly target: string;
};

/** What this attempt's callback carries: the one-time code and the client OpenAI issued for this host. */
export type Authorized = { readonly code: string; readonly clientId: string };

/** What a refresh or a revocation needs of the credential. */
export type Renewable = { readonly clientId: string; readonly refreshToken: string };

/** What the token endpoint grants at sign-in. */
export type Grant = {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly idToken: string;
  /** Seconds the access token lives. */
  readonly expiresIn: number;
  readonly scopes: readonly string[];
};

/** What a refresh brings: a new access token, and a new refresh token and scopes when OpenAI replaces them. */
export type Renewal = {
  readonly accessToken: string;
  readonly expiresIn: number;
  readonly refreshToken: string | undefined;
  readonly scopes: readonly string[] | undefined;
};

/** What OpenAI said when it refused something. None of it is secret, so it can be shown. */
export type Refusal = {
  readonly status: number | undefined;
  readonly code: string | undefined;
  readonly param: string | undefined;
};

/** A refusal by OpenAI, named so a person can act on it. */
export type Refused = {
  readonly problem: "not-entitled" | "usage-limit" | "unsupported-capability" | "signed-out" | "refused";
} & Refusal;

/**
 * Why the kept sign-in could not be read or written, and the file or folder at fault. It never holds the content, so it
 * can be shown.
 */
export type Unkept = {
  readonly problem: "kept-sign-in";
  readonly path: string;
  readonly why: "open-to-others" | "not-a-file" | "not-a-folder" | "unexpected-content" | "unreadable" | "unwritable";
};

/** What stopped the sign-in or a call, named so a person can act on it. */
export type Problem =
  | Refused
  | Unkept
  | {
      readonly problem:
        | "declined"
        | "timed-out"
        | "cancelled"
        | "id-token-not-verified"
        | "no-answer"
        | "interrupted"
        | "not-json";
    }
  | Unexpected;

/** One part of what the model is asked to read: text, an image or a PDF, sent inline. */
export type Part =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "image"; readonly mimeType: "image/png" | "image/jpeg"; readonly data: Uint8Array }
  | { readonly kind: "file"; readonly filename: string; readonly data: Uint8Array };

/** A JSON schema the answer must follow, by name. */
export type Format = { readonly name: string; readonly schema: Readonly<Record<string, unknown>> };

/** One question to the model: what it is told, and the parts of one user message, with an optional schema. */
export type Request = {
  readonly model: string;
  readonly instructions: string;
  readonly parts: readonly Part[];
  readonly format?: Format;
};

/** The model's answer and how the response ended. */
export type Answer = { readonly text: string } & (
  | { readonly ended: "completed" }
  | { readonly ended: "incomplete"; readonly reason: string | undefined }
);

type Named = Refused["problem"];

/** The problem each code of OpenAI's errors names, from its page on errors and recovery and RFC 6749. */
const byCode: ReadonlyMap<string | undefined, Named> = new Map<string | undefined, Named>([
  ["subscription_sharing_user_not_eligible", "not-entitled"],
  ["chatpass_v2_scope_not_authorized", "not-entitled"],
  ["chatpass_v2_invalid_authorization_context", "not-entitled"],
  ["subscription_sharing_usage_limit_exceeded", "usage-limit"],
  ["subscription_sharing_unsupported_capability", "unsupported-capability"],
  ["subscription_sharing_invalid_user", "signed-out"],
  ["invalid_grant", "signed-out"],
  ["invalid_refresh_token", "signed-out"],
  ["token_expired", "signed-out"],
  ["refresh_token_expired", "signed-out"],
  ["refresh_token_invalidated", "signed-out"],
  ["refresh_token_reused", "signed-out"],
  ["invalid_client", "signed-out"],
  // A 403 that says the method or address is wrong, not that the plan may not be used.
  ["subscription_sharing_route_not_supported", "refused"],
]);

/** The problem a status names when the answer carries no known code. */
const byStatus: ReadonlyMap<number | undefined, Named> = new Map<number | undefined, Named>([
  [401, "signed-out"],
  [403, "not-entitled"],
  [429, "usage-limit"],
]);

/**
 * The address the browser opens: OpenAI's sign-in, asking for plan use. A first sign-in registers a new client for this
 * host and names it; a later one signs in with the client that registration issued.
 */
export function authorizationUrl(attempt: Attempt, hostId: string): string {
  const query = new URLSearchParams({
    client_id: attempt.clientId ?? registration,
    ...(attempt.clientId === undefined ? { agent_name_hint: "work-ledger" } : {}),
    ext_agent_host_id: hostId,
    response_type: "code",
    redirect_uri: attempt.redirectUri,
    scope: `openid profile email offline_access resource.invoke ${planScope}`,
    resource,
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
  });
  return `${openAi.authorize}?${query}`;
}

/**
 * What a request to the listener brings for `attempt`: nothing when it is not this attempt's callback, so the sign-in
 * keeps waiting, or else the code, or what went wrong. Only a GET addressed to the listener's own host and port, to the
 * exact callback path, is the callback, and only when no parameter is repeated: a second value could slip past a check
 * of the first. A later sign-in's callback may leave out the client, but may not name another.
 */
export function callbackOf(attempt: Attempt, visit: Visit): Outcome<Authorized, Problem> | undefined {
  const [path, ...rest] = visit.target.split("?");
  const query = new URLSearchParams(rest.join("?"));
  const names = [...query.keys()];
  const own = visit.method === "GET" && visit.host === new URL(attempt.redirectUri).host && path === callbackPath;
  if (!own || new Set(names).size !== names.length || query.get("state") !== attempt.state) {
    return undefined;
  }
  const error = query.get("error");
  if (error !== null) {
    return refused(error === "access_denied" ? { problem: "declined" } : named(undefined, error, undefined));
  }
  const code = query.get("code");
  if (!code) {
    return refused(unexpected("code"));
  }
  const clientId = query.get("client_id") ?? attempt.clientId;
  const fits = attempt.clientId === undefined ? clientId !== registration : clientId === attempt.clientId;
  return clientId && fits ? accepted({ code, clientId }) : refused(unexpected("client_id"));
}

/** The form that exchanges the callback's code for the credential. */
export function exchangeForm(attempt: Attempt, authorized: Authorized): URLSearchParams {
  return new URLSearchParams({
    grant_type: "authorization_code",
    client_id: authorized.clientId,
    code: authorized.code,
    code_verifier: attempt.verifier,
    redirect_uri: attempt.redirectUri,
    resource,
  });
}

/** The form that refreshes the access token. It asks no scope, so the grant keeps what was approved. */
export function refreshForm(credential: Renewable): URLSearchParams {
  return new URLSearchParams({
    grant_type: "refresh_token",
    client_id: credential.clientId,
    refresh_token: credential.refreshToken,
    resource,
  });
}

/** The form that revokes the renewable session. */
export function revocationForm(credential: Renewable): URLSearchParams {
  return new URLSearchParams({
    token: credential.refreshToken,
    token_type_hint: "refresh_token",
    client_id: credential.clientId,
  });
}

/** The token endpoint's answer to the exchange: every token, its lifetime and the granted scopes, all required. */
export function grantOf(text: string): Outcome<Grant, Problem> {
  const answer = checked(text, [
    ["access_token", isToken],
    ["expires_in", isLifetime],
    ["refresh_token", isToken],
    ["id_token", isToken],
    ["scope", isText],
  ]);
  if (!answer.ok) {
    return answer;
  }
  const { access_token, expires_in, refresh_token, id_token, scope } = answer.value as {
    readonly access_token: string;
    readonly expires_in: number;
    readonly refresh_token: string;
    readonly id_token: string;
    readonly scope: string;
  };
  return accepted({
    accessToken: access_token,
    refreshToken: refresh_token,
    idToken: id_token,
    expiresIn: expires_in,
    scopes: scope.split(" "),
  });
}

/** The token endpoint's answer to a refresh, where the refresh token and the scopes may be left out. */
export function renewalOf(text: string): Outcome<Renewal, Problem> {
  const answer = checked(text, [
    ["access_token", isToken],
    ["expires_in", isLifetime],
    ["refresh_token", (value) => value === undefined || isToken(value)],
    ["scope", (value) => value === undefined || isText(value)],
  ]);
  if (!answer.ok) {
    return answer;
  }
  const { access_token, expires_in, refresh_token, scope } = answer.value as {
    readonly access_token: string;
    readonly expires_in: number;
    readonly refresh_token?: string;
    readonly scope?: string;
  };
  return accepted({
    accessToken: access_token,
    expiresIn: expires_in,
    refreshToken: refresh_token,
    scopes: scope?.split(" "),
  });
}

/** The slugs of the models the account may use, in OpenAI's order: those it lists, not those it hides. */
export function modelsOf(text: string): Outcome<readonly string[], Problem> {
  const answer = parsed(text);
  if (!answer.ok) {
    return answer;
  }
  const models = fieldOf(answer.value, "models");
  if (!Array.isArray(models)) {
    return refused(unexpected("models"));
  }
  const checks: readonly Check[] = [
    ["slug", isToken],
    ["visibility", isText],
  ];
  const invalid = invalidRow(models, checks, "models", 0);
  if (invalid !== undefined) {
    return refused(unexpected(invalid));
  }
  return accepted(
    (models as readonly { readonly slug: string; readonly visibility: string }[])
      .filter((model) => model.visibility === "list")
      .map((model) => model.slug),
  );
}

/** The revocation endpoint OpenAI's discovery names, when it is on OpenAI's sign-in origin. */
export function revocationEndpointOf(text: string): string | undefined {
  const answer = parsed(text);
  const endpoint = answer.ok ? fieldOf(answer.value, "revocation_endpoint") : undefined;
  return isText(endpoint) && URL.canParse(endpoint) && new URL(endpoint).origin === issuer ? endpoint : undefined;
}

/**
 * The problem an error answer names, from its status and its body: `{ error: { code, param } }` as the Responses API
 * sends it, `{ error: "invalid_grant" }` as the token endpoint does, or anything else, which leaves only the status.
 */
export function refusalOf(status: number, text: string): Refused {
  const answer = parsed(text);
  const error = answer.ok ? fieldOf(answer.value, "error") : undefined;
  return named(status, isText(error) ? error : textOr(fieldOf(error, "code")), textOr(fieldOf(error, "param")));
}

/** The problem OpenAI's code names, or else its status. */
export function named(status: number | undefined, code: string | undefined, param: string | undefined): Refused {
  return { problem: byCode.get(code) ?? byStatus.get(status) ?? "refused", status, code, param };
}

/** A refusal OpenAI did not explain with a status or a code, such as a sign-in granted without the plan's use. */
export function unexplained(problem: Refused["problem"]): Refused {
  return { problem, status: undefined, code: undefined, param: undefined };
}

/**
 * The body of a request: one user message holding the parts, with the images and the PDF inline as data URLs, the
 * schema when one is given, and nothing stored. It has no tools, so it can carry no hosted tool.
 */
export function requestBody(request: Request): string {
  return JSON.stringify({
    model: request.model,
    instructions: request.instructions,
    input: [{ role: "user", content: request.parts.map(contentOf) }],
    ...(request.format === undefined
      ? {}
      : {
          text: {
            format: { type: "json_schema", name: request.format.name, schema: request.format.schema, strict: true },
          },
        }),
    store: false,
    stream: true,
  });
}

function contentOf(part: Part): Readonly<Record<string, string>> {
  switch (part.kind) {
    case "text":
      return { type: "input_text", text: part.text };
    case "image":
      return { type: "input_image", image_url: dataUrl(part.mimeType, part.data) };
    case "file":
      return { type: "input_file", filename: part.filename, file_data: dataUrl("application/pdf", part.data) };
  }
}

function dataUrl(mimeType: string, data: Uint8Array): string {
  return `data:${mimeType};base64,${Buffer.from(data).toString("base64")}`;
}

function checked(text: string, checks: readonly Check[]): Outcome<unknown, Problem> {
  const answer = parsed(text);
  if (!answer.ok) {
    return answer;
  }
  const invalid = invalidField(answer.value, checks);
  return invalid === undefined ? answer : refused(unexpected(invalid));
}

function isToken(value: unknown): boolean {
  return isText(value) && value !== "";
}

function isLifetime(value: unknown): boolean {
  return isCount(value) && Number(value) > 0;
}

function textOr(value: unknown): string | undefined {
  return isText(value) ? value : undefined;
}
