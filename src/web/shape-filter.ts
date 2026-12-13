import type { Obligation } from "../core/ledger.ts";
import { type Profile, type Shape, shapes } from "../core/profile.ts";
import { escapeHtml } from "./markup.ts";
import { addressOf } from "./period-query.ts";

/** Disabled shapes remain in Todas so a profile change cannot hide a previously recorded charge. */
export function shapeFilter(profile: Profile, query: string, out: boolean) {
  const available = profile.settings?.shapes;
  const asked = new URLSearchParams(query).get("forma");
  const selected = available?.find((shape) => shape === asked);
  const matches = (each: Obligation) => selected === undefined || (each.plan?.shape ?? "single") === selected;
  const address = (pays: boolean, shape: Shape | undefined) => {
    const pairs: [string, string][] = [];
    if (pays) pairs.push(["lado", "pagar"]);
    if (shape) pairs.push(["forma", shape]);
    return pairs.length === 0 ? "/combinados" : escapeHtml(addressOf("/combinados", pairs));
  };
  const chip = (shape: Shape | undefined) => {
    const here = shape === selected ? ' aria-current="true"' : "";
    const label = shape === undefined ? "Todas" : shapes[shape];
    return `<a href="${address(out, shape)}"${here}>${label}</a>`;
  };
  const filters =
    available === undefined
      ? ""
      : `<div class="chips" role="group" aria-label="Filtrar por forma">${chip(undefined)}${available.map(chip).join("")}</div>`;
  return { matches, filters, receive: address(false, selected), pay: address(true, selected) };
}
