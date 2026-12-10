import { escapeHtml } from "./markup.ts";

// The fields every form the application's pages send with POST carries, so that the server can tell the form is from
// its own page (`own-form.ts`), and the hidden fields of a form.

/** What the form of a page carries for the server to know it: the secret of this run, and the id of its request. */
export type FormKeys = { readonly secret: string; readonly decisionId: string };

/** A hidden field of a form, named `name`, holding `value`. */
export function hiddenField(name: string, value: string): string {
  return `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
}

/** The hidden fields every form of the application carries: the id of its request and the secret of this run. */
export function requestFields(keys: FormKeys): string {
  return `${hiddenField("pedido", keys.decisionId)}${hiddenField("chave", keys.secret)}`;
}
