import { exactMatches, settleMatches } from "../core/exact.ts";
import { accepted, refused } from "../core/outcome.ts";
import type { Store } from "../store/store.ts";
import { stamp } from "./exact-page.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import type { Response } from "./respond.ts";

export function confirmExact(store: Store, body: Uint8Array, secret: string, at: string): Response {
  const fields = formFrom(body, secret);
  if (!fields.ok) return fields.refusal;
  const id = requestIdOf(fields.value);
  const version = fields.value.get("lote");
  if (!id || version === null) return malformed;
  const result = store.change((records) => {
    const matches = exactMatches(records);
    if (!matches.length || stamp(matches) !== version) return refused("conflict" as const);
    const settled = settleMatches(records, matches, id, at);
    return settled.ok ? accepted({ ...records, ...settled.value }) : settled;
  });
  return result.ok
    ? seeOther("/conferir?tipo=decididas")
    : { status: 409, type: "text/plain; charset=utf-8", body: "Os pagamentos mudaram. Confira novamente." };
}
