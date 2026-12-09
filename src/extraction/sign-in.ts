import type { Keeper, Session } from "./chatgpt/session.ts";
import { disconnected, explained } from "./probe.ts";

// What `npm run sign-in` and `npm run sign-out` do: sign in through the browser and keep the sign-in in its file, say
// what is kept, and sign out. They print where the sign-in is kept, never a token, a code or anything about the account.

/** What `npm run sign-in` runs with: a session on the file's keeper, the file's path, and whether to sign in anew. */
export type SignIn = {
  readonly session: Pick<Session, "connect" | "refresh" | "disconnect">;
  readonly file: string;
  /** Sign in again even when the kept sign-in works. */
  readonly again: boolean;
  readonly print: (line: string) => void;
  readonly signal: AbortSignal;
};

/** What `npm run sign-in -- --status` reads: the keeper, the file's path and the current time in milliseconds. */
export type Status = {
  readonly keeper: Keeper;
  readonly file: string;
  readonly now: number;
  readonly print: (line: string) => void;
};

/**
 * Signs in and keeps the sign-in, and says whether a working sign-in is kept at the end. A kept sign-in that a refresh
 * shows to work is left as it is, unless `again` asks for a new one. A kept sign-in about to be replaced is revoked
 * first, so that no credential is left valid at OpenAI.
 */
export async function signIn(options: SignIn): Promise<boolean> {
  const { session, print } = options;
  print(`The sign-in is kept in ${options.file}, which only you can read.`);
  if (!options.again && (await session.refresh()).ok) {
    print("already signed in: the kept sign-in works. To replace it, run npm run sign-in -- --again");
    return true;
  }
  // Revokes what a refresh could not show to work; a file that cannot be used is named here, and nothing is replaced.
  const before = await session.disconnect();
  if (!before.ok) {
    print(disconnected(before));
    return false;
  }
  if (before.value !== "not-signed-in") {
    print(`the sign-in kept before: ${disconnected(before)}`);
  }
  const connected = await session.connect(options.signal);
  print(
    connected.ok ? "signed in, with use of the plan granted, and kept" : `sign-in: ${explained(connected.refusal)}`,
  );
  return connected.ok;
}

/** Says whether a sign-in is kept, whether its file may be used, and when its access token expires, asking OpenAI nothing. */
export function signInStatus(options: Status): boolean {
  const { file, print } = options;
  const held = options.keeper.held();
  if (!held.ok) {
    print(`kept sign-in: ${explained(held.refusal)}`);
    return false;
  }
  const credential = held.value?.credential;
  if (credential === undefined) {
    print(
      held.value?.clientId === undefined
        ? `no sign-in is kept in ${file}: run npm run sign-in`
        : `no sign-in is kept in ${file}: run npm run sign-in, which reuses work-ledger's registration with OpenAI`,
    );
    return false;
  }
  const expiry = new Date(credential.expiresAt).toISOString();
  print(`a sign-in is kept in ${file}, and only you can read it`);
  print(
    credential.expiresAt > options.now
      ? `its access token expires at ${expiry}`
      : `its access token expired at ${expiry}, and is refreshed on the next call`,
  );
  return true;
}

/** Signs out: revokes the kept sign-in at OpenAI and forgets it, and says whether OpenAI confirmed it. */
export async function signOut(options: {
  readonly session: Pick<Session, "disconnect">;
  readonly print: (line: string) => void;
}): Promise<boolean> {
  const ended = await options.session.disconnect();
  options.print(disconnected(ended));
  return ended.ok && ended.value !== "not-confirmed";
}
