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
  type Refused,
  type Renewable,
  refreshForm,
  refusalOf,
  renewalOf,
  revocationEndpointOf,
  revocationForm,
  type Unkept,
  unexplained,
} from "./protocol.ts";

/** What lets the model be used on the operator's plan: the tokens of the client OpenAI issued. */
export type Credential = {
  readonly accessToken: string;
  readonly refreshToken: string;
  /** When the access token expires, in milliseconds since the epoch. */
  readonly expiresAt: number;
};

/**
 * What is kept between sign-ins: this host's id, which every sign-in names; the client OpenAI issued at the first one,
 * which later ones reuse, also after signing out; and the credential, while signed in.
 */
export type Kept =
  | { readonly hostId: string; readonly clientId: undefined; readonly credential: undefined }
  | { readonly hostId: string; readonly clientId: string; readonly credential: Credential | undefined };

/** Where what a session keeps lives between calls: in memory, or in a file that outlives the program. */
export type Keeper = {
  /** What is kept, nothing before this host's first sign-in, or the problem that stops it being read. */
  readonly held: () => Outcome<Kept | undefined, Unkept>;
  /** Keeps `kept` in place of what was kept, or names the problem that stopped it. */
  readonly keep: (kept: Kept) => Outcome<undefined, Unkept>;
};

/** How disconnecting ended: revoked at OpenAI, forgotten here without OpenAI confirming it, or never signed in. */
export type Disconnection = "revoked" | "not-confirmed" | "not-signed-in";

/** Whether OpenAI confirmed that a refresh token it had issued was revoked. */
export type Revocation = "revoked" | "not-confirmed";

/** A sign-in OpenAI issued tokens for that was then refused: why, and whether revoking those tokens was confirmed. */
export type Abandoned = { readonly problem: "abandoned"; readonly why: Problem; readonly revocation: Revocation };

/** What stopped a sign-in. */
export type SignInProblem = Problem | Abandoned;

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
  /** A new identifier for this host, which OpenAI asks of every sign-in: asked for only when none is kept. */
  readonly hostId: () => string;
  readonly keeper: Keeper;
};

/** The sign-in with ChatGPT and the credential it gives. */
export type Session = {
  /**
   * Signs in: listens on 127.0.0.1, opens OpenAI's sign-in in the browser and waits for it to come back, for five
   * minutes at most or until `signal` aborts while it waits. The credential is kept only when the callback is this
   * attempt's, the ID token is verified and the plan's use is granted; tokens OpenAI issued for a sign-in refused after
   * that are revoked.
   */
  readonly connect: (signal: AbortSignal) => Promise<Outcome<undefined, SignInProblem>>;
  /** The access token for a call, refreshed first when it expires within two minutes. */
  readonly token: () => Promise<Outcome<string, Problem>>;
  /** Refreshes the access token now. Refreshes asked at the same time are one. */
  readonly refresh: () => Promise<Outcome<string, Problem>>;
  /** Forgets the credential and revokes it at OpenAI, after any refresh under way. */
  readonly disconnect: () => Promise<Outcome<Disconnection, Unkept>>;
};

/** A credential kept now, with the host and the client it belongs to. */
type SignedIn = { readonly hostId: string; readonly clientId: string; readonly credential: Credential };

const signInLimit = 5 * 60_000;
const refreshMargin = 2 * 60_000;

/** A keeper that holds everything in memory only: nothing is written anywhere, and nothing outlives the program. */
export function inMemory(): Keeper {
  let held: Kept | undefined;
  return {
    held: () => accepted(held),
    keep: (kept) => {
      held = kept;
      return accepted(undefined);
    },
  };
}

/** A session over `dependencies`, signed in when its keeper holds a credential. */
export function openSession(dependencies: Dependencies): Session {
  const { fetch, now, keeper } = dependencies;
  const keys = createRemoteJWKSet(new URL(openAi.keys), { [customFetch]: fetch });
  let renewing: Promise<Outcome<string, Problem>> | undefined;

  async function connect(signal: AbortSignal): Promise<Outcome<undefined, SignInProblem>> {
    const registered = registration();
    if (!registered.ok) {
      return registered;
    }
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { address, port } = server.address() as AddressInfo;
    const attempt: Attempt = {
      state: dependencies.random(),
      nonce: dependencies.random(),
      verifier: dependencies.random(),
      redirectUri: `http://${address}:${port}${callbackPath}`,
      clientId: registered.value.clientId,
    };
    const ended = Promise.race([
      callback(server, attempt),
      dependencies.wait(signInLimit).then(() => refused({ problem: "timed-out" as const })),
      new Promise<Outcome<never, Problem>>((resolve) => {
        signal.addEventListener("abort", () => resolve(refused({ problem: "cancelled" })));
      }),
    ]);
    dependencies.open(authorizationUrl(attempt, registered.value.hostId));
    const authorized = await ended;
    server.close();
    return authorized.ok ? signIn(registered.value.hostId, attempt, authorized.value) : authorized;
  }

  /** What is kept, after keeping a new host id when there is none, so that every sign-in from here names the same host. */
  function registration(): Outcome<Kept, Unkept> {
    const held = keeper.held();
    if (!held.ok) {
      return held;
    }
    if (held.value !== undefined) {
      return accepted(held.value);
    }
    const kept: Kept = { hostId: dependencies.hostId(), clientId: undefined, credential: undefined };
    const written = keeper.keep(kept);
    return written.ok ? accepted(kept) : written;
  }

  /**
   * Exchanges the code and keeps the credential when it holds. Once the code is sent it is no longer interrupted: the
   * credential it brings is kept, so that disconnecting revokes it instead of leaving it valid at OpenAI. A grant
   * refused, or one that cannot be kept, is revoked at once. The client is kept once the ID token proves OpenAI issued
   * it, even when the plan's use is not granted, so that the next sign-in reuses it.
   */
  async function signIn(
    hostId: string,
    attempt: Attempt,
    authorized: Authorized,
  ): Promise<Outcome<undefined, SignInProblem>> {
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
    const { clientId } = authorized;
    const issued = { clientId, refreshToken: grant.value.refreshToken };
    if (!(await verified(grant.value.idToken, clientId, attempt.nonce))) {
      return abandoned(issued, { problem: "id-token-not-verified" });
    }
    const entitled = grant.value.scopes.includes(planScope);
    const written = keeper.keep({ hostId, clientId, credential: entitled ? credentialOf(grant.value) : undefined });
    if (!entitled) {
      return abandoned(issued, unexplained("not-entitled"));
    }
    return written.ok ? accepted(undefined) : abandoned(issued, written.refusal);
  }

  function credentialOf(grant: Grant): Credential {
    return {
      accessToken: grant.accessToken,
      refreshToken: grant.refreshToken,
      expiresAt: now() + grant.expiresIn * 1000,
    };
  }

  /** Revokes what OpenAI issued for a sign-in that is refused, and names why with what became of it. */
  async function abandoned(issued: Renewable, why: Problem): Promise<Outcome<never, Abandoned>> {
    return refused({ problem: "abandoned", why, revocation: await revoked(issued) });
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
    const signedIn = signedInNow();
    if (!signedIn.ok) {
      return signedIn;
    }
    const credential = signedIn.value?.credential;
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

  /**
   * Refreshes the access token, reading the credential again first, since another program may have changed it, and
   * keeps what the refresh brings at once: OpenAI may refuse the refresh token it replaced.
   */
  async function renew(): Promise<Outcome<string, Problem>> {
    const signedIn = signedInNow();
    if (!signedIn.ok) {
      return signedIn;
    }
    if (signedIn.value === undefined) {
      return refused(signedOut());
    }
    const { hostId, clientId, credential } = signedIn.value;
    const reply = await replied(fetch, openAi.token, {
      method: "POST",
      body: refreshForm({ clientId, refreshToken: credential.refreshToken }),
    });
    if (!reply.ok) {
      return reply;
    }
    if (!reply.value.succeeded) {
      return refreshRefused(signedIn.value, refusalOf(reply.value.status, reply.value.text));
    }
    const renewal = renewalOf(reply.value.text);
    if (!renewal.ok) {
      return renewal;
    }
    const { accessToken, expiresIn, refreshToken = credential.refreshToken, scopes = [planScope] } = renewal.value;
    if (!scopes.includes(planScope)) {
      return forgotten(signedIn.value, unexplained("not-entitled"));
    }
    const written = keeper.keep({
      hostId,
      clientId,
      credential: { accessToken, refreshToken, expiresAt: now() + expiresIn * 1000 },
    });
    return written.ok ? accepted(accessToken) : written;
  }

  /**
   * Names a refresh OpenAI refused, forgetting a credential that can never work again. When OpenAI no longer knows the
   * client, the client is forgotten too, so that the next sign-in registers a new one.
   */
  function refreshRefused(signedIn: SignedIn, refusal: Refused): Outcome<never, Problem> {
    if (refusal.code === "invalid_client") {
      keeper.keep({ hostId: signedIn.hostId, clientId: undefined, credential: undefined });
      return refused(refusal);
    }
    return refusal.problem === "signed-out" ? forgotten(signedIn, refusal) : refused(refusal);
  }

  /** The credential kept now, with its client and host, read again each time; nothing when signed out. */
  function signedInNow(): Outcome<SignedIn | undefined, Unkept> {
    const held = keeper.held();
    if (!held.ok) {
      return held;
    }
    const kept = held.value;
    return accepted(
      kept?.credential === undefined
        ? undefined
        : { hostId: kept.hostId, clientId: kept.clientId, credential: kept.credential },
    );
  }

  /** Forgets a credential that can never work again, keeping the host id and the client, and names why. */
  function forgotten(signedIn: SignedIn, problem: Problem): Outcome<never, Problem> {
    keeper.keep({ hostId: signedIn.hostId, clientId: signedIn.clientId, credential: undefined });
    return refused(problem);
  }

  async function disconnect(): Promise<Outcome<Disconnection, Unkept>> {
    await renewing;
    const signedIn = signedInNow();
    if (!signedIn.ok) {
      return signedIn;
    }
    if (signedIn.value === undefined) {
      return accepted("not-signed-in");
    }
    const { hostId, clientId, credential } = signedIn.value;
    const forgot = keeper.keep({ hostId, clientId, credential: undefined });
    if (!forgot.ok) {
      return forgot;
    }
    return accepted(await revoked({ clientId, refreshToken: credential.refreshToken }));
  }

  /** Revokes the refresh token at the endpoint OpenAI's discovery names, and says whether OpenAI confirmed it. */
  async function revoked(credential: Renewable): Promise<Revocation> {
    const discovery = await replied(fetch, openAi.discovery, {});
    const endpoint = discovery.ok ? revocationEndpointOf(discovery.value.text) : undefined;
    if (endpoint === undefined) {
      return "not-confirmed";
    }
    const reply = await replied(fetch, endpoint, { method: "POST", body: revocationForm(credential) });
    return reply.ok && reply.value.succeeded ? "revoked" : "not-confirmed";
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
      const outcome = callbackOf(attempt, {
        method: request.method,
        host: request.headers.host,
        target: String(request.url),
      });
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
