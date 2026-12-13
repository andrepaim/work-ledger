import type { Centavos } from "../core/money.ts";
import { formatReais } from "./format.ts";

// The small parts every page is made of. Everything that comes from the data goes through `escapeHtml` before it
// enters a page.

/**
 * `text` as a page shows it, in its content or in an attribute: each character that markup gives a meaning to is
 * written as its reference, so nothing in it becomes markup.
 */
export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * An amount as the pages show it: the text `formatReais` writes, with `R$` smaller and muted and the number in the
 * monospaced face, never wrapping.
 */
export function amount(value: Centavos): string {
  const [sign, number] = formatReais(value).split("R$ ");
  return written(String(sign), String(number));
}

/**
 * An amount of money that came in or went out, `value` not below zero, as `amount` writes it with the sign of its
 * direction before it: `+` for money in, `−` (the minus sign, U+2212) for money out. The sign says the direction, never
 * a colour alone.
 */
export function signedAmount(value: Centavos, direction: "in" | "out"): string {
  return written(direction === "in" ? "+" : "\u2212", formatReais(value).slice("R$ ".length));
}

function written(sign: string, number: string): string {
  return `<span class="amt">${sign}<span class="cur">R$ </span>${number}</span>`;
}

/** The truth badge of what the product proposes and waits for a decision on: a small open circle and the word. */
export function suggestedBadge(): string {
  return (
    '<span class="badge ask"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">' +
    '<circle cx="6" cy="6" r="4.2"/></svg>Sugerido</span>'
  );
}

/** The truth badge of what the bank's statement shows: a solid check, in the ink on a quiet fill, and the words. */
export function bankBadge(): string {
  return (
    '<span class="badge bank"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">' +
    '<circle cx="6" cy="6" r="6"/><path d="M3.4 6.2 5.1 7.9 8.7 4.3"/></svg>No banco</span>'
  );
}

/** The icons the pages draw, by name: inline strokes, only where they speed recognition. */
export type Icon =
  | "home"
  | "review"
  | "people"
  | "jobs"
  | "money"
  | "agenda"
  | "documents"
  | "left"
  | "right"
  | "lock"
  | "clock"
  | "in"
  | "out"
  | "bank"
  | "chat"
  | "done"
  | "person"
  | "link"
  | "arrow"
  | "undo";

/** An icon, hidden from assistive technology: the words beside it say what it means. */
export function icon(name: Icon): string {
  return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${strokesOf(name)}</svg>`;
}

function strokesOf(name: Icon): string {
  switch (name) {
    case "home":
      return '<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>';
    case "review":
      return '<path d="M4 6h10M4 12h7M4 18h7"/><path d="m14 16 2.5 2.5L21 13"/>';
    case "people":
      return (
        '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/>' +
        '<path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.6c1.6.6 2.6 2 3 4.4"/>'
      );
    case "jobs":
      return '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 3.5V5h6V3.5M8.5 10h7M8.5 13.5h7M8.5 17h4"/>';
    case "agenda":
      return '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4M8 14h2m3 0h3"/>';
    case "money":
      return '<rect x="3" y="6.5" width="18" height="12" rx="2"/><path d="M3 10h18"/><path d="M16 14.5h2"/>';
    case "documents":
      return (
        '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/>' +
        '<path d="M13.5 3.5V8h4.5M8.5 12h7M8.5 15.5h5"/>'
      );
    case "left":
      return '<path d="m15 6-6 6 6 6"/>';
    case "right":
      return '<path d="m9 6 6 6-6 6"/>';
    case "lock":
      return '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>';
    case "clock":
      return '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>';
    case "in":
      return '<path d="M17 7 7 17M7 9v8h8"/>';
    case "out":
      return '<path d="M7 17 17 7M9 7h8v8"/>';
    case "bank":
      return '<path d="M3.5 9.5 12 4.5l8.5 5"/><path d="M5 10v7.5M9.5 10v7.5M14.5 10v7.5M19 10v7.5M3.5 20h17"/>';
    case "chat":
      return (
        '<path d="M5 18.5V6.8A1.8 1.8 0 0 1 6.8 5h10.4A1.8 1.8 0 0 1 19 6.8v7.4a1.8 1.8 0 0 1-1.8 1.8H8.5z"/>' +
        '<path d="M9 9.5h6M9 12.5h4"/>'
      );
    case "done":
      return '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.3 2.7 2.7 5-5.2"/>';
    case "person":
      return '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/>';
    case "link":
      return (
        '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/>' +
        '<path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
      );
    case "arrow":
      return '<path d="M4 12h15M13 6l6 6-6 6"/>';
    case "undo":
      return '<path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9.5a5 5 0 0 1 0 10H11"/>';
  }
}
