import { instantsOf, jobTimeZone, type Period } from "../core/days.ts";
import { formFrom, malformed, seeOther } from "./own-form.ts";
import type { Response } from "./respond.ts";

/** The executable wires up the two existing import commands. Demo servers have no importer. */
export type ImportRequest = Period &
  ({ readonly source: "bank" } | { readonly source: "chat"; readonly conversation: string; readonly job: string });
export type Importer = (request: ImportRequest) => Promise<boolean>;
export type TakeImport = (body: Uint8Array) => Promise<Response>;

function requested(form: URLSearchParams): ImportRequest | undefined {
  const from = form.get("de");
  const to = form.get("ate");
  if (from === null || to === null || !instantsOf({ from, to }, jobTimeZone).ok) return undefined;
  const source = form.get("fonte");
  if (source === "banco") return { source: "bank", from, to };
  if (source !== "conversa" || form.get("leitura") !== "sim") return undefined;
  const conversation = form.get("conversa")?.trim();
  const job = form.get("trabalho")?.trim();
  if (
    conversation === undefined ||
    !job ||
    !/^\d[\d-]*@(?:g\.us|s\.whatsapp\.net|lid)$/.test(conversation) ||
    job.includes("\0")
  )
    return undefined;
  return { source: "chat", from, to, conversation, job };
}

/** One importer per running server. The source may take a while, so never hold a transaction while it runs. */
export function takeImports(run: Importer, secret: string): TakeImport {
  let busy = false;
  return async (body) => {
    const form = formFrom(body, secret);
    if (!form.ok) return form.refusal;
    const ask = requested(form.value);
    if (ask === undefined) return malformed;
    if (busy) return { status: 409, type: "text/plain; charset=utf-8", body: "Já há uma importação em andamento." };
    busy = true;
    try {
      const ok = await run(ask);
      return seeOther(ok ? "/fontes?resultado=ok" : "/fontes?resultado=falhou");
    } finally {
      busy = false;
    }
  };
}
