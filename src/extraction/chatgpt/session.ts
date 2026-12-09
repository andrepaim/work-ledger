import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createRemoteJWKSet, customFetch, jwtVerify } from "jose";
import { accepted, type Outcome, refused } from "../../core/outcome.ts";
import { type Fetch, replied } from "./http.ts";
import {
  type Attempt,
  type Authorized,
  authorizationUrl,
  callbackOf,
  callbackPath,
  exchangeForm,
  type Grant,
  grantOf,
  issuer,
  openAi,
  type Problem,
  planScope,
  refreshForm,
  refusalOf,
  renewalOf,
  revocationEndpointOf,
  revocationForm,
  unexplained,
} from "./protocol.ts";

/** What lets the model be used on the operator's plan: the issued client and its tokens. */
export type Credential = {
  readonly clientId: string;
  readonly accessToken: string;
  readonly refreshToken: string;
  /** When the access token expires, in milliseconds since the epoch. */
  readonly expiresAt: number;
};

/** Where the credential is kept between calls. A later slice can keep it in an encrypted store instead of memory. */
export type Keeper = {
  readonly held: () => Credential | undefined;
  readonly keep: (credential: Credential) => void;
  readonly forget: () => void;
};

/** How disconnecting ended: revoked at OpenAI, forgotten here without OpenAI confirming it, or never signed in. */
export type Disconnection = "revoked" | "not-confirmed" | "not-signed-in";

/** What a session is given: everything it would otherwise take from the machine, so tests decide all of it. */
export type Dependencies = {
  readonly fetch: Fetch;
  /** The current time, in milliseconds since the epoch. */
  readonly now: () => number;
  /** A fresh random value, safe in a URL, for the state, the nonce and the PKCE verifier. */
  readonly random: () => string;
  /** Opens the sign-in address in the browser. */
  readonly open: (url: string) => void;
  /** Settles once `ms` milliseconds have passed. */
  readonly wait: (ms: number) => Promise<void>;
  /** The host's own identifier, which OpenAI asks of every sign-in. */
  readonly hostId: string;
  readonly keeper: Keeper;
};

/** The sign-in with ChatGPT and the credential it gives. */
export type Session = {
  /**
   * Signs in: listens on 127.0.0.1, opens OpenAI's sign-in in the browser and waits for it to come back, for five
   * minutes at most or until `signal` aborts while it waits. The credential is kept only when the callback is this
   * attempt's, the ID token is verified and the plan's use is granted.
   */
  readonly connect: (signal: AbortSignal) => Promise<Outcome<undefined, Problem>>;
  /** The access token for a call, refreshed first when it expires within two minutes. */
  readonly token: () => Promise<Outcome<string, Problem>>;
  /** Refreshes the access token now. Refreshes asked at the same time are one. */
  readonly refresh: () => Promise<Outcome<string, Problem>>;
  /** Forgets the credential and revokes it at OpenAI, after any refresh under way. */
  readonly disconnect: () => Promise<Disconnection>;
};

const signInLimit = 5 * 60_000;
const refreshMargin = 2 * 60_000;

/** A keeper that holds the credential in memory only: nothing is written anywhere. */
export function inMemory(): Keeper {
  let held: Credential | undefined;
  return {
    held: () => held,
    keep: (credential) => {
      held = credential;
    },
    forget: () => {
      held = undefined;
    },
  };
}

/** A session over `dependencies`, signed out until `connect` succeeds. */
export function openSession(dependencies: Dependencies): Session {
  const { fetch, now, keeper } = dependencies;
  const keys = createRemoteJWKSet(new URL(openAi.keys), { [customFetch]: fetch });
  let renewing: Promise<Outcome<string, Problem>> | undefined;

  async function connect(signal: AbortSignal): Promise<Outcome<undefined, Problem>> {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { address, port } = server.address() as AddressInfo;
    const attempt: Attempt = {
      state: dependencies.random(),
      nonce: dependencies.random(),
      verifier: dependencies.random(),
      redirectUri: `http://${address}:${port}${callbackPath}`,
    };
    const ended = Promise.race([
      callback(server, attempt),
      dependencies.wait(signInLimit).then(() => refused({ problem: "timed-out" as const })),
      new Promise<Outcome<never, Problem>>((resolve) => {
        signal.addEventListener("abort", () => resolve(refused({ problem: "cancelled" })));
      }),
    ]);
    dependencies.open(authorizationUrl(attempt, dependencies.hostId));
    const authorized = await ended;
    server.close();
    return authorized.ok ? signIn(attempt, authorized.value) : authorized;
  }

  /**
   * Exchanges the code and keeps the credential when it holds. Once the code is sent it is no longer interrupted: the
   * credential it brings is kept, so that disconnecting revokes it instead of leaving it valid at OpenAI.
   */
  async function signIn(attempt: Attempt, authorized: Authorized): Promise<Outcome<undefined, Problem>> {
    const reply = await replied(fetch, openAi.token, { method: "POST", body: exchangeForm(attempt, authorized) });
    if (!reply.ok) {
      return reply;
    }
    if (!reply.value.succeeded) {
      return refused(refusalOf(reply.value.status, reply.value.text));
    }
    const grant = grantOf(reply.value.text);
    if (!grant.ok) {
      return grant;
    }
    const problem = await problemOf(grant.value, authorized.clientId, attempt.nonce);
    if (problem !== undefined) {
      return refused(problem);
    }
    keeper.keep({
      clientId: authorized.clientId,
      accessToken: grant.value.accessToken,
      refreshToken: grant.value.refreshToken,
      expiresAt: now() + grant.value.expiresIn * 1000,
    });
    return accepted(undefined);
  }

  /** What is wrong with a grant: an ID token not OpenAI's for this client and attempt, or no plan use granted. */
  async function problemOf(grant: Grant, clientId: string, nonce: string): Promise<Problem | undefined> {
    if (!(await verified(grant.idToken, clientId, nonce))) {
      return { problem: "id-token-not-verified" };
    }
    return grant.scopes.includes(planScope) ? undefined : unexplained("not-entitled");
  }

  /** Whether OpenAI's published keys sign the ID token, for this client, unexpired by the session's clock, with the nonce. */
  async function verified(idToken: string, clientId: string, nonce: string): Promise<boolean> {
    try {
      const { payload } = await jwtVerify(idToken, keys, {
        issuer,
        audience: clientId,
        requiredClaims: ["exp"],
        currentDate: new Date(now()),
      });
      return payload["nonce"] === nonce;
    } catch {
      return false;
    }
  }

  async function token(): Promise<Outcome<string, Problem>> {
    const credential = keeper.held();
    if (credential === undefined) {
      return refused(signedOut());
    }
    return credential.expiresAt - refreshMargin > now() ? accepted(credential.accessToken) : refresh();
  }

  function refresh(): Promise<Outcome<string, Problem>> {
    renewing ??= renew().finally(() => {
      renewing = undefined;
    });
    return renewing;
  }

  async function renew(): Promise<Outcome<string, Problem>> {
    const credential = keeper.held();
    if (credential === undefined) {
      return refused(signedOut());
    }
    const reply = await replied(fetch, openAi.token, { method: "POST", body: refreshForm(credential) });
    if (!reply.ok) {
      return reply;
    }
    if (!reply.value.succeeded) {
      const refusal = refusalOf(reply.value.status, reply.value.text);
      return refusal.problem === "signed-out" ? forgotten(refusal) : refused(refusal);
    }
    const renewal = renewalOf(reply.value.text);
    if (!renewal.ok) {
      return renewal;
    }
    const { accessToken, expiresIn, refreshToken = credential.refreshToken, scopes = [planScope] } = renewal.value;
    if (!scopes.includes(planScope)) {
      return forgotten(unexplained("not-entitled"));
    }
    keeper.keep({ clientId: credential.clientId, accessToken, refreshToken, expiresAt: now() + expiresIn * 1000 });
    return accepted(accessToken);
  }

  /** Forgets a credential that can never work again, and names why. */
  function forgotten(problem: Problem): Outcome<never, Problem> {
    keeper.forget();
    return refused(problem);
  }

  async function disconnect(): Promise<Disconnection> {
    await renewing;
    const credential = keeper.held();
    if (credential === undefined) {
      return "not-signed-in";
    }
    keeper.forget();
    const discovery = await replied(fetch, openAi.discovery, {});
    const endpoint = discovery.ok ? revocationEndpointOf(discovery.value.text) : undefined;
    if (endpoint === undefined) {
      return "not-confirmed";
    }
    const revoked = await replied(fetch, endpoint, { method: "POST", body: revocationForm(credential) });
    return revoked.ok && revoked.value.succeeded ? "revoked" : "not-confirmed";
  }

  return { connect, token, refresh, disconnect };
}

/**
 * Waits for this attempt's callback. Anything else is turned away and the listener keeps waiting; the callback is
 * answered, and the browser told it can be closed.
 */
function callback(server: Server, attempt: Attempt): Promise<Outcome<Authorized, Problem>> {
  return new Promise((resolve) => {
    server.on("request", (request, response) => {
      const outcome = callbackOf(attempt, String(request.url));
      response
        .writeHead(outcome === undefined ? 400 : 200, { "content-type": "text/plain; charset=utf-8" })
        .end(
          outcome === undefined
            ? "work-ledger is not waiting for this."
            : "work-ledger has the answer. You can close this tab and return to the terminal.",
        );
      if (outcome !== undefined) {
        resolve(outcome);
      }
    });
  });
}

function signedOut(): Problem {
  return unexplained("signed-out");
}
