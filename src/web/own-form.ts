import { createHash, timingSafeEqual } from "node:crypto";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { Response } from "./respond.ts";

// A form sent with POST from the application's own page: a decision of A conferir, a person registered from an entry
// of Pessoas, or a payment of a document said from its page. Each is taken only from that page, told by the headers the
// browser sends and by the secret of this run the form carries (`form-fields.ts`), and is a small form, under the id of
// the page's request. This module only works out answers: the server reads the headers and the body.

const plain = "text/plain; charset=utf-8";

/** The answer to a request that did not come from the application's own page. Nothing is read or written for it. */
export const notFromHere: Response = { status: 403, type: plain, body: "Pedido recusado: não veio desta tela." };

/** The answer to a form whose fields are not those its page sends. Nothing is read or written for it. */
export const malformed: Response = { status: 400, type: plain, body: "Pedido malformado." };

/** The answer to a form taken, or taken already, that sends the browser on to `location` with `303 See Other`. */
export function seeOther(location: string): Response {
  return { status: 303, type: plain, body: "", location };
}

/** The most bytes a form's body may hold. */
export const bodyLimit = 4096;

/** The answer to a body longer than `bodyLimit`. */
export const tooLarge: Response = { status: 413, type: plain, body: "Pedido grande demais." };

/**
 * The headers of a POST that tell where it comes from and what it holds: the name it was addressed to, which the
 * server has checked already as the application's own, `127.0.0.1` or `localhost` with its port; and the `Origin`,
 * `Sec-Fetch-Site` and `Content-Type` the browser sent, if it sent them.
 */
export type Sender = {
  readonly host: string;
  readonly origin: string | undefined;
  readonly fetchSite: string | undefined;
  readonly contentType: string | undefined;
};

/**
 * Why a form is refused before its body is read, if it is: when its `Origin` is not the application's own address, the
 * name it was addressed to after `http://`, or is missing, or the browser says it comes from another site; and when it
 * does not say it holds a form, `application/x-www-form-urlencoded`, whatever its parameters.
 */
export function refusedUnread(sender: Sender): Response | undefined {
  const { host, origin, fetchSite, contentType } = sender;
  if (origin !== `http://${host}` || (fetchSite !== undefined && fetchSite !== "same-origin")) {
    return notFromHere;
  }
  if (contentType?.split(";")[0]?.trim().toLowerCase() !== "application/x-www-form-urlencoded") {
    return { status: 415, type: plain, body: "Este pedido precisa vir de um formulário." };
  }
  return undefined;
}

/**
 * The fields of the form `body` holds, once its `chave`, by its first value, is `secret`, compared in constant time;
 * refused as not from here, before any other field is used, when it is not.
 */
export function formFrom(body: Uint8Array, secret: string): Outcome<URLSearchParams, Response> {
  const form = new URLSearchParams(new TextDecoder().decode(body));
  const given = form.get("chave");
  return given !== null && sameSecret(given, secret) ? accepted(form) : refused(notFromHere);
}

/** The id of the request a form gives in `pedido`, by its first value, when it has 1 to 100 characters; else none. */
export function requestIdOf(form: URLSearchParams): string | undefined {
  const id = form.get("pedido") ?? "";
  return id === "" || [...id].length > 100 ? undefined : id;
}

/** Whether `given` is `secret`, compared through their digests in a time that does not depend on where they differ. */
function sameSecret(given: string, secret: string): boolean {
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(given), digest(secret));
}
