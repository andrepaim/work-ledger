import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, type JWTPayload, SignJWT } from "jose";

// A scripted OpenAI on the loopback address, for the tests and for `npm run check:model -- --dry-run`. Its `fetch` sends
// every request meant for auth.openai.com or api.openai.com to this server instead, and refuses any other address. Each
// route answers as OpenAI's pages and Saldo's code describe it, unless a test scripts it otherwise. Every token, code and
// identifier here is invented and says so.

/** The clock of the tests: a fixed instant, in milliseconds. */
export const at = Date.parse("2026-01-14T12:00:00Z");

/** The OpenAI addresses this stand-in answers for. */
export const urls = {
  token: "https://auth.openai.com/api/accounts/oauth/token",
  keys: "https://auth.openai.com/.well-known/jwks.json",
  discovery: "https://auth.openai.com/.well-known/openid-configuration",
  revocation: "https://auth.openai.com/oauth/revoke",
  models: "https://api.openai.com/v1/models",
  responses: "https://api.openai.com/v1/responses",
} as const;

export const plan = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
export const issuedClient = "invented-client-id";
export const firstCode = "invented-authorization-code";

/** The tokens the stand-in hands out: the first at sign-in, then one more of each at every refresh. */
export const access = (index: number) => `invented-access-token-${index}`;
export const refresh = (index: number) => `invented-refresh-token-${index}`;

/** A request the stand-in received, under the OpenAI address it was meant for. */
export type Seen = {
  readonly method: string;
  readonly url: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
};

/** How the stand-in answers one request. */
export type Scripted = {
  readonly status?: number;
  readonly json?: unknown;
  readonly text?: string;
  /** Events of a Responses stream, each sent as one `data:` frame. */
  readonly events?: readonly unknown[];
  /** A redirect to this OpenAI address. */
  readonly location?: string;
  /** Headers and the start of a body, then the connection is cut. */
  readonly broken?: true;
  /** Answer only once this settles. */
  readonly after?: Promise<unknown>;
};

export type Route = (seen: Seen, standIn: StandIn) => Scripted | Promise<Scripted>;

export type StandIn = {
  readonly fetch: typeof fetch;
  /** Every request received, in order. */
  readonly seen: Seen[];
  /** The URLs asked for that are neither OpenAI's nor the sign-in listener's: there should be none. */
  readonly strays: string[];
  /** The authorization URLs the browser was asked to open. */
  readonly opened: URL[];
  /** The requests received for `url`, in order. */
  readonly to: (url: string) => Seen[];
  /** A browser that opens the authorization URL and comes back to the listener with this query, after the state. */
  readonly browser: (query?: Readonly<Record<string, string | null>>) => (url: string) => void;
  /** An ID token signed by the stand-in's key, or by another one, with these claims over the usual ones. */
  readonly idToken: (claims?: Readonly<Record<string, unknown>>, foreign?: boolean) => Promise<string>;
  readonly close: () => Promise<void>;
};

const encoder = new TextEncoder();

/** The stand-in's answers to the five receipt variants of the probe: files are refused, everything else is read. */
function responses(seen: Seen): Scripted {
  const body = JSON.parse(seen.body) as { readonly text?: unknown; readonly input: unknown };
  if (JSON.stringify(body.input).includes('"input_file"')) {
    return {
      status: 400,
      json: {
        error: {
          code: "subscription_sharing_unsupported_capability",
          param: "input[0].content[1]",
          message: "Refused by the dry run.",
        },
      },
    };
  }
  const answer =
    body.text === undefined
      ? "O total é R$ 480,00, ou seja 48000 centavos (dry run)."
      : JSON.stringify({ total_centavos: 48000, supplier: "Depósito Exemplo Ltda" });
  return { events: answerEvents(answer.slice(0, 9), answer.slice(9)) };
}

/** The events of a response that completes with `deltas` as its text, as the Responses API streams one. */
export function answerEvents(...deltas: readonly string[]): unknown[] {
  return [
    { type: "response.created", response: { id: "resp_invented", status: "in_progress" } },
    ...deltas.map((delta) => ({ type: "response.output_text.delta", item_id: "msg_invented", delta })),
    { type: "response.completed", response: { id: "resp_invented", status: "completed", output: [] } },
  ];
}

/**
 * Starts the stand-in on a random loopback port. `now` is its clock, which signs the ID tokens; `routes` replace its
 * answers for the given OpenAI addresses.
 */
export async function standIn(
  options: { readonly now?: () => number; readonly routes?: Readonly<Record<string, Route>> } = {},
): Promise<StandIn> {
  const now = options.now ?? (() => at);
  const keys = await generateKeyPair("ES256");
  const foreignKeys = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: "invented-key", alg: "ES256", use: "sig" };
  const seen: Seen[] = [];
  const strays: string[] = [];
  const opened: URL[] = [];
  let refreshes = 0;

  const idToken = (claims: Readonly<Record<string, unknown>> = {}, foreign = false) =>
    new SignJWT({
      iss: "https://auth.openai.com",
      aud: issuedClient,
      sub: "invented-subject",
      nonce: opened.at(-1)?.searchParams.get("nonce") ?? undefined,
      iat: Math.floor(now() / 1000),
      exp: Math.floor(now() / 1000) + 3600,
      ...claims,
    } as JWTPayload)
      .setProtectedHeader({ alg: "ES256", kid: "invented-key" })
      .sign(foreign ? foreignKeys.privateKey : keys.privateKey);

  const defaults: Readonly<Record<string, Route>> = {
    [urls.token]: async (request) => {
      const form = new URLSearchParams(request.body);
      if (form.get("grant_type") === "refresh_token") {
        refreshes += 1;
        return {
          json: {
            access_token: access(refreshes + 1),
            refresh_token: refresh(refreshes + 1),
            expires_in: 3600,
            scope: plan,
          },
        };
      }
      return {
        json: {
          access_token: access(1),
          refresh_token: refresh(1),
          id_token: await idToken(),
          token_type: "Bearer",
          expires_in: 3600,
          scope: plan,
        },
      };
    },
    [urls.keys]: () => ({ json: { keys: [jwk] } }),
    [urls.discovery]: () => ({ json: { issuer: "https://auth.openai.com", revocation_endpoint: urls.revocation } }),
    [urls.revocation]: () => ({ text: "" }),
    [urls.models]: () => ({
      json: {
        models: [
          { slug: "invented-model-a", display_name: "Invented A", visibility: "list" },
          { slug: "invented-model-hidden", display_name: "Invented hidden", visibility: "hide" },
          { slug: "invented-model-b", display_name: "Invented B", visibility: "list" },
        ],
      },
    }),
    [urls.responses]: responses,
  };
  const routes = { ...defaults, ...options.routes };

  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const url = openAiUrl(String(request.url));
      const received = {
        method: String(request.method),
        url,
        headers: request.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      };
      seen.push(received);
      const route = routes[url];
      if (route === undefined) {
        response.writeHead(404).end();
        return;
      }
      void Promise.resolve(route(received, stand)).then((scripted) => answer(response, scripted));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  async function answer(response: ServerResponse, scripted: Scripted): Promise<void> {
    await scripted.after;
    const status = scripted.status ?? (scripted.location === undefined ? 200 : 302);
    if (scripted.location !== undefined) {
      response.writeHead(status, { location: standInUrl(scripted.location) }).end();
    } else if (scripted.broken) {
      response.writeHead(status, { "content-length": "1000" });
      response.write('{"access_token":');
      setTimeout(() => response.destroy(), 5);
    } else {
      written(response, status, scripted);
    }
  }

  function standInUrl(url: string): string {
    const target = new URL(url);
    const prefix = { "https://auth.openai.com": "/auth", "https://api.openai.com": "/api" }[target.origin];
    return prefix === undefined ? url : `${base}${prefix}${target.pathname}${target.search}`;
  }

  function openAiUrl(path: string): string {
    const [prefix, ...rest] = path.slice(1).split("/");
    const origin = prefix === "auth" ? "https://auth.openai.com" : "https://api.openai.com";
    return `${origin}/${rest.join("/")}`;
  }

  const standFetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const local = standInUrl(url);
    const listener = /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback/.test(url);
    if (local === url && !listener) {
      strays.push(url);
      return Promise.reject(new TypeError(`the stand-in does not answer for ${url}`));
    }
    return fetch(local, init);
  }) as typeof fetch;

  const stand: StandIn = {
    fetch: standFetch,
    seen,
    strays,
    opened,
    to: (url) => seen.filter((request) => request.url === url),
    browser:
      (query = {}) =>
      (url) => {
        const authorization = new URL(url);
        opened.push(authorization);
        const callback = new URL(String(authorization.searchParams.get("redirect_uri")));
        const params: Record<string, string | null> = {
          state: authorization.searchParams.get("state"),
          code: firstCode,
          client_id: issuedClient,
          scope: plan,
          ...query,
        };
        for (const [name, value] of Object.entries(params)) {
          if (value !== null) {
            callback.searchParams.set(name, value);
          }
        }
        void fetch(callback).then(
          (reply) => reply.text(),
          () => undefined,
        );
      },
    idToken,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
  return stand;
}

/** Writes a whole answer: the events of a stream, JSON, or text. */
function written(response: ServerResponse, status: number, scripted: Scripted): void {
  if (scripted.events === undefined) {
    response.writeHead(status).end(scripted.json === undefined ? (scripted.text ?? "") : JSON.stringify(scripted.json));
    return;
  }
  response.writeHead(status, { "content-type": "text/event-stream" });
  for (const event of scripted.events) {
    response.write(`event: ${String((event as { type?: unknown }).type)}\ndata: ${JSON.stringify(event)}\n\n`);
  }
  response.end();
}

/** A promise that settles when `open` is called. */
export function gate(): { readonly opened: Promise<void>; readonly open: () => void } {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/** The bytes of `text`, split into pieces at the given positions. */
export function pieces(text: string, cuts: readonly number[]): Uint8Array[] {
  const bytes = encoder.encode(text);
  const at = [
    0,
    ...[...new Set(cuts)].filter((cut) => cut > 0 && cut < bytes.length).sort((a, b) => a - b),
    bytes.length,
  ];
  return at.slice(1).map((end, index) => bytes.slice(at[index], end));
}

/** A body that delivers `chunks` in order. */
export function body(chunks: readonly Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

/** The frames of a Responses stream for `events`, as the API sends them. */
export function frames(events: readonly unknown[]): string {
  return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
}
