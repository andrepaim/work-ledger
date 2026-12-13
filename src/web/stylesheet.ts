import { fontFaces, fontPath } from "./fonts.ts";

// The one stylesheet of the application, served at `/estilo.css`: ledger paper, light only. The tokens are those of
// docs/interface.md, section 5; the fonts are the application's own, by the names `fonts.ts` gives.

/** The stylesheet: the tokens, a rule for each font the application knows, then the pages' rules. */
export function stylesheet(): string {
  return (
    `${tokens()}${fontRules()}${base()}${shell()}${surfaces()}${documents()}${money()}${jobs()}${home()}${agreements()}${aging()}` +
    `${review()}${people()}${profile()}${narrow()}`
  );
}

/** An `@font-face` rule for each font, at the address the application serves it, shown at once in a fallback. */
function fontRules(): string {
  return fontFaces()
    .map(
      ({ name, family, weight }) =>
        `@font-face { font-family: "${family}"; font-style: normal; font-weight: ${weight}; font-display: swap; ` +
        `src: url("${fontPath(name)}") format("woff2"); }\n`,
    )
    .join("");
}

/** The tokens of the design, exactly, and the additions the approved prototype made to them. */
function tokens(): string {
  return `
:root {
  /* layout: a fixed rail, a content column of at most 1180px, an evidence drawer from the right */
  --paper: #EEF2EC;        /* ground */
  --sheet: #FFFFFF;        /* surfaces */
  --sheet-2: #F7F9F6;      /* table heads, quiet fills */
  --ink: #13211B;          /* text */
  --ink-2: #4C5A53;        /* secondary text, 4.5:1 on paper and sheet */
  --rule: #D5DDD4;         /* hairlines */
  --accent: #0B6B4F;       /* the one brand colour: primary buttons, links, the current nav item */
  --accent-soft: #DCEFE6;
  --receive: #1D5FB8;      /* a receber / me deve */
  --receive-soft: #E3EDFB;
  --pay: #A8500A;          /* a pagar / devo */
  --pay-soft: #FBEBDB;
  --ask: #7A5600;          /* sugerido, a conferir */
  --ask-soft: #FCF1CF;
  --font-ui: "IBM Plex Sans", system-ui, sans-serif;
  --font-num: "IBM Plex Mono", ui-monospace, monospace;
  color-scheme: light;
}
/*
 * Additions to the design's tokens, as the approved prototype has them: sizes, a stronger rule, the quote's edge and the
 * six quiet tints of a person's circle.
 */
:root {
  --rail-w: 240px;
  --col-max: 1180px;
  --r-sheet: 10px;
  --r-ctl: 8px;
  --rule-strong: #B9C4B8;
  --doc-edge: #E3DAC4;
  --tint-1: #DCEBE3; --tint-2: #E1E8F5; --tint-3: #F3E4D6;
  --tint-4: #ECE3EF; --tint-5: #E5ECD6; --tint-6: #DCE9EC;
}
`;
}

/** The type, the focus outline, the skip link, amounts and the truth badge, and no motion when asked for none. */
function base(): string {
  return `
*, *::before, *::after { box-sizing: border-box; }
html { background: var(--paper); -webkit-text-size-adjust: 100%; }
body {
  margin: 0; min-height: 100vh; padding-left: var(--rail-w); color: var(--ink);
  font: 400 15px/1.5 var(--font-ui); -webkit-font-smoothing: antialiased;
  /* the rail's column is painted on the body too, so it runs the full height of a long page */
  background: linear-gradient(to right, var(--sheet-2) calc(var(--rail-w) - 1px), var(--rule) calc(var(--rail-w) - 1px),
    var(--rule) var(--rail-w), var(--paper) var(--rail-w));
}
h1, h2 { margin: 0; font-weight: 600; line-height: 1.25; text-wrap: balance; }
h1 { font-size: 22px; margin-bottom: 24px; }
p { margin: 0; }
a { color: var(--accent); text-underline-offset: 2px; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
code { font-family: var(--font-num); font-size: 0.9em; overflow-wrap: anywhere; }
.ic {
  width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round;
}
.skip {
  position: absolute; top: 8px; left: 8px; z-index: 50; padding: 8px 16px; background: var(--sheet);
  border: 1px solid var(--rule); border-radius: var(--r-ctl); font-weight: 500;
}
.skip:not(:focus) { width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.amt { font-family: var(--font-num); font-variant-numeric: tabular-nums; font-weight: 500; white-space: nowrap; letter-spacing: -0.01em; }
.amt .cur { font-family: var(--font-ui); font-weight: 400; font-size: 0.78em; color: var(--ink-2); letter-spacing: 0; }
.badge {
  display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 999px;
  font: 500 12px/1 var(--font-ui); white-space: nowrap; vertical-align: middle;
}
.badge svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.5; }
.badge.ask { background: var(--ask-soft); color: var(--ask); }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: 0ms !important; animation-duration: 0ms !important; scroll-behavior: auto !important; }
}
`;
}

/** The rail with the navigation and the promise, the content column, and the head of a page. */
function shell(): string {
  return `
.rail {
  position: fixed; top: 0; bottom: 0; left: 0; z-index: 10; width: var(--rail-w); display: flex; flex-direction: column;
  padding: 16px 12px 96px; overflow-y: auto; background: var(--sheet-2); border-right: 1px solid var(--rule);
}
.brand { padding: 6px 12px 0; margin-bottom: 24px; }
.product a { color: var(--ink); font-weight: 600; font-size: 15px; text-decoration: none; }
.business { font-size: 12px; color: var(--ink-2); overflow-wrap: anywhere; }
.rail [role="search"] {
  display: flex; flex: none; align-items: center; margin: 0 0 16px; padding-left: 12px; min-width: 0;
  background: var(--sheet); border: 1px solid var(--rule-strong); border-radius: var(--r-ctl);
}
.rail input { font: inherit; color: var(--ink); border: 0; background: transparent; padding: 0; min-width: 0; flex: 1; }
.rail input::placeholder { color: var(--ink-2); font-size: 12px; }
.rail button {
  display: grid; place-items: center; border: 0; background: transparent; color: var(--accent);
  width: 40px; height: 40px; border-radius: var(--r-ctl); cursor: pointer;
}
.rail button:hover { background: var(--accent-soft); }
.results { overflow-wrap: anywhere; }
.rail button[formaction] { font-size: 18px; font-weight: 600; }
.answer { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); }
.answer h1 { font-size: 18px; margin: 0; }
.answer h2 { font-size: 16px; }
.answer h3 { font-size: 14px; }
.answer .figures { margin: 0; }
.answer .filters, .answer .examples { display: flex; align-items: end; gap: 8px; flex-wrap: wrap; }
.answer label { display: grid; gap: 4px; max-width: 100%; color: var(--ink-2); font-size: 13px; }
.answer select, .answer input, .answer .examples button {
  min-width: 0; padding: 9px 12px; font: inherit; font-size: 14px; color: var(--ink);
  background: var(--sheet); border: 1px solid var(--rule-strong); border-radius: var(--r-ctl);
}
.answer select, .answer .examples button { cursor: pointer; }
.answer .examples button:hover { background: var(--accent-soft); }
.answer .note { margin-top: 0; }
.answer .note + button { margin-top: 8px; }
.answer .rows a { justify-content: space-between; }
.answer .messages { margin-top: 8px; }
.agenda { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; overflow-wrap: anywhere; }
.agenda .chips { flex-wrap: wrap; margin: 0; }
.agenda h2 { font-size: 15px; }
.agenda h2[aria-current="date"] { color: var(--accent); }
.agenda ul { list-style: none; margin: 0; padding: 0; }
.agenda li { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--rule); }
.agenda li div:first-child { flex: 1 1 240px; }
.agenda li p { margin-top: 4px; font-size: 13px; }
nav[aria-label="Principal"] { flex: 1 1 auto; display: flex; flex-direction: column; }
.nav { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
.nav a {
  display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 0 12px; border-radius: var(--r-ctl);
  color: var(--ink); text-decoration: none; font-weight: 500; font-size: 15px; white-space: nowrap;
}
.nav a .ic { color: var(--ink-2); }
.nav a:hover { background: var(--paper); }
.nav a[aria-current="page"] { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
.nav a[aria-current="page"] .ic { color: var(--accent); }
.nav .count {
  margin-left: auto; min-width: 24px; height: 22px; padding: 0 7px; border-radius: 999px; display: inline-grid;
  place-items: center; background: var(--ask-soft); color: var(--ask); font: 500 12px/1 var(--font-num);
}
.nav.bottom { margin-top: auto; padding-top: 16px; }
.nav.bottom::before { content: ""; height: 1px; margin: 0 12px 14px; background: var(--rule); }
.promise {
  position: fixed; left: 0; bottom: 0; z-index: 11; width: calc(var(--rail-w) - 1px); display: flex; gap: 8px;
  padding: 16px 24px; font-size: 12px; line-height: 1.45; color: var(--ink-2);
}
@media (min-width: 900px) {
  .rail { bottom: 106px; padding-bottom: 8px; }
  .promise { height: 106px; overflow-y: auto; }
}
.promise .ic { width: 14px; height: 14px; margin-top: 2px; }
main { max-width: var(--col-max); margin: 0 auto; padding: 32px; box-sizing: content-box; }
.back {
  display: flex; align-items: center; gap: 6px; width: fit-content; min-height: 40px; padding: 0 8px;
  margin: -8px 0 8px -8px; border-radius: var(--r-ctl); color: var(--accent); font-weight: 500; font-size: 14px;
  text-decoration: none;
}
.back .ic { width: 16px; height: 16px; }
.back:hover { background: var(--accent-soft); }
.head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px 24px; margin-bottom: 24px; }
.head h1 { margin: 0; }
.lead { color: var(--ink-2); margin: -16px 0 16px; }
`;
}

/** Sheets, ruled lists and tables, the figures of a summary, and the counts of the documents. */
function surfaces(): string {
  return `
.sheet { background: var(--sheet); border: 1px solid var(--rule); border-radius: var(--r-sheet); min-width: 0; padding: 16px 24px 24px; }
.sheet h2 { font-size: 12px; font-weight: 600; color: var(--ink-2); line-height: 1.4; margin-bottom: 12px; }
.stack { display: grid; gap: 24px; align-content: start; min-width: 0; }
.note { color: var(--ink-2); font-size: 13px; margin-top: 12px; }
.empty { color: var(--ink-2); padding: 24px; }
.rows { margin: 0; padding: 0; list-style: none; }
.rows li + li { border-top: 1px solid var(--rule); }
.rows a {
  display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 52px; padding: 8px 24px;
  color: var(--ink); font-weight: 500; text-decoration: none; overflow-wrap: anywhere;
}
.rows a .ic { color: var(--ink-2); }
.rows a:hover { background: var(--sheet-2); }
.rows li:first-child a { border-radius: var(--r-sheet) var(--r-sheet) 0 0; }
.rows li:last-child a { border-radius: 0 0 var(--r-sheet) var(--r-sheet); }
.rows li:only-child a { border-radius: var(--r-sheet); }
.figures { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; align-items: start; }
.figure { font-size: 28px; line-height: 1.2; margin-bottom: 12px; }
.parts { margin: 0; font-size: 14px; }
.parts div { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding: 8px 0; border-top: 1px solid var(--rule); }
.parts dt { color: var(--ink-2); }
.parts dd { margin: 0; text-align: right; }
.after { color: var(--ink-2); font-size: 14px; margin-top: 24px; }
.sheet.table { padding: 0; overflow-x: auto; }
.sheet.table > h2 { padding: 16px 24px 0; }
.sheet.table > .note { padding: 0 24px 16px; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th {
  height: 36px; padding: 0 16px; background: var(--sheet-2); border-bottom: 1px solid var(--rule); color: var(--ink-2);
  font-size: 12px; font-weight: 600; text-align: left; white-space: nowrap;
}
.sheet.table > h2 + table th { border-top: 1px solid var(--rule); }
td { height: 44px; padding: 8px 16px; border-bottom: 1px solid var(--rule); vertical-align: middle; }
th:first-child, td:first-child { padding-left: 24px; }
th:last-child, td:last-child { padding-right: 24px; }
tbody tr:last-child td { border-bottom: 0; }
.sheet.table > h2 + table tbody tr:last-child td { border-bottom: 1px solid var(--rule); }
th.num, td.num { text-align: right; }
td.date { font-family: var(--font-num); font-size: 13px; color: var(--ink-2); white-space: nowrap; }
tr.link { position: relative; }
tr.link a::after { content: ""; position: absolute; inset: 0; }
tr.link:hover td { background: var(--sheet-2); }
tr.link:focus-within td { background: var(--accent-soft); }
.counts { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0 0 24px; }
.counts div { display: flex; align-items: baseline; gap: 8px; }
.counts dt { color: var(--ink-2); font-size: 13px; }
.counts dd { margin: 0; font: 500 14px var(--font-num); }
`;
}

/**
 * A document's page: the file beside its reading, the excerpts quoted, the bank's movements near it, each with a muted
 * line of how far it is under its description, the messages and the proposal, what a correction changed set apart
 * under its item by a rule; and, wherever a movement or a receipt is
 * listed, the line of what it pays or who paid it, a fact in the text's colour with the check mark in the accent's.
 */
function documents(): string {
  return `
.pager { display: flex; gap: 8px; }
.pager a {
  display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 12px; border: 1px solid var(--rule);
  border-radius: var(--r-ctl); background: var(--sheet); color: var(--ink); font-weight: 500; font-size: 14px; text-decoration: none;
}
.pager a .ic { width: 16px; height: 16px; }
.pager a:hover { background: var(--sheet-2); border-color: var(--rule-strong); }
.beside { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; align-items: start; margin-bottom: 24px; }
.file { padding: 16px; }
.file img { display: block; max-width: 100%; height: auto; margin: 0 auto; }
.file iframe { display: block; width: 100%; height: 80vh; border: 1px solid var(--rule); border-radius: 4px; }
.file p { margin-top: 12px; font-size: 14px; }
.file p.missing { margin: 0; padding: 8px; color: var(--ink-2); }
.fields { display: grid; gap: 12px; margin: 0; }
.fields div { display: grid; gap: 2px; min-width: 0; }
.fields dt { font-size: 12px; font-weight: 600; color: var(--ink-2); }
.fields dd { margin: 0; font-weight: 500; font-size: 14px; overflow-wrap: anywhere; }
.missing { color: var(--ask); }
.excerpt {
  display: block; margin: 4px 0 0; padding: 2px 0 2px 10px; border-left: 2px solid var(--doc-edge);
  font: 400 12px/1.5 var(--font-num); color: var(--ink-2); white-space: pre-wrap; overflow-wrap: anywhere;
}
.remarks, .messages { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.remarks .excerpt { margin: 0; }
.messages { gap: 12px; }
.messages li {
  max-width: min(100%, 560px); padding: 8px 12px; background: var(--sheet-2); border: 1px solid var(--rule);
  border-radius: 12px 12px 12px 4px; font-size: 14px; line-height: 1.45;
}
.messages .who { font-size: 12px; color: var(--ink-2); margin-bottom: 2px; }
.messages .who strong { color: var(--ink); font-weight: 600; }
.messages .note { margin-top: 4px; }
.words { white-space: pre-wrap; overflow-wrap: anywhere; }
.state { margin-bottom: 12px; }
.sheet.table.near > .note { margin-top: 0; }
.sheet.table.near > h2 + .note { padding-top: 0; }
.sheet.table.near > table th { border-top: 1px solid var(--rule); }
.sheet.table.near > table + .note { padding-top: 12px; border-top: 1px solid var(--rule); }
.near .note { margin-top: 8px; }
.near > .note.unlike { margin: 0 0 4px; }
.sheet.table.near > .note.unlike { padding-bottom: 0; }
span.near { display: block; margin-top: 2px; font-size: 12px; color: var(--ink-2); }
span.near .tag { height: 18px; margin-left: 4px; }
span.paid { display: block; margin-top: 2px; font-size: 12px; color: var(--ink); }
span.paid .ic { width: 14px; height: 14px; margin-right: 4px; vertical-align: -3px; color: var(--accent); }
.pay-note { display: block; margin-top: 6px; font-size: 12px; color: var(--ink-2); white-space: normal; }
.pay-note a { font-weight: 500; }
form.pay { margin-top: 8px; }
.btn.small { min-height: 32px; padding: 0 12px; font-size: 13px; }
.near-part { display: grid; gap: 12px; min-width: 0; }
.near-part > .done-line { margin: 0; }
.sheet.table > .paid-line { padding: 4px 24px 16px; margin: 0; font-size: 14px; }
.sheet.table.near > .paid-line + table th { border-top: 1px solid var(--rule); }
.state ~ .fields { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px 24px; }
.state ~ .fields + .fields { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--rule); }
.state ~ .corrections { margin: 16px 0 0; padding-top: 16px; border-top: 1px solid var(--rule); }
`;
}

/**
 * The money page: the title beside the period control, a segmented row of links, with its range and the form of two
 * days stacked under it; the two figures; the quiet lines; the filters as chips; and the ruled table of movements, wide
 * enough to scroll sideways in its own box on a narrow screen, with the truth badge of the bank.
 */
function money(): string {
  return `
.head.has-period { display: grid; grid-template-columns: auto auto; justify-content: space-between; align-items: start; }
.period { display: grid; justify-items: end; gap: 8px; }
.seg {
  display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 3px; background: var(--sheet); border: 1px solid var(--rule);
  border-radius: var(--r-ctl);
}
.seg a {
  display: inline-flex; align-items: center; min-height: 32px; padding: 0 12px; border-radius: 6px; color: var(--ink-2);
  font-size: 14px; font-weight: 500; text-decoration: none; white-space: nowrap;
}
.seg a:hover { color: var(--ink); background: var(--sheet-2); }
.seg a[aria-current="true"] { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
.range { font: 400 13px/1.4 var(--font-num); color: var(--ink-2); }
.range.all { font-family: var(--font-ui); }
.dates { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: flex-end; gap: 8px 12px; }
.dates label { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: var(--ink-2); }
.input {
  min-height: 40px; padding: 0 12px; border: 1px solid var(--rule-strong); border-radius: var(--r-ctl);
  background: var(--sheet); color: var(--ink); font: 400 14px var(--font-num);
}
.input:focus-visible { outline: 2px solid var(--accent); outline-offset: 0; border-color: var(--accent); }
.btn {
  display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 0 16px;
  border: 1px solid var(--rule); border-radius: var(--r-ctl); background: var(--sheet); color: var(--ink);
  font: 500 14px/1.2 var(--font-ui); white-space: nowrap; cursor: pointer;
}
.btn:hover { background: var(--sheet-2); border-color: var(--rule-strong); }
.btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.btn.primary:hover {
  background: color-mix(in srgb, var(--accent) 86%, black); border-color: color-mix(in srgb, var(--accent) 86%, black);
}
.btn.quiet { background: transparent; border-color: transparent; color: var(--accent); padding: 0 10px; }
.btn.quiet:hover { background: var(--accent-soft); }
.figures.two { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-bottom: 16px; }
.figures.two .figure { margin: 4px 0 2px; }
.count { font-size: 13px; color: var(--ink-2); }
.line { margin: 0 0 16px; font-size: 14px; color: var(--ink-2); }
.line.warn { color: var(--ask); }
.line .ic { width: 16px; height: 16px; margin-right: 6px; vertical-align: -3px; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
.chips a {
  display: inline-flex; align-items: center; min-height: 32px; padding: 0 12px; border: 1px solid var(--rule);
  border-radius: 999px; background: var(--sheet); color: var(--ink); font-size: 13px; font-weight: 500;
  text-decoration: none; white-space: nowrap;
}
.chips a:hover { border-color: var(--rule-strong); }
.chips a[aria-current="true"] { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
.chips .n { margin-left: 6px; font: 500 12px var(--font-num); color: var(--ink-2); }
.chips a[aria-current="true"] .n { color: var(--accent); }
.sheet.table { position: relative; }
table.money { min-width: 900px; }
table.money td { overflow-wrap: break-word; }
table.money td.date { line-height: 1.4; }
table.money td.date .time { display: block; }
table.money .word { display: none; }
.bank-text { display: block; margin-top: 2px; font-size: 12px; color: var(--ink-2); }
.muted, td.own, td.own .amt { color: var(--ink-2); }
.tag {
  display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border: 1px solid var(--rule-strong);
  border-radius: 4px; font-size: 12px; font-weight: 500; color: var(--ink-2); white-space: nowrap; vertical-align: middle;
}
.why { display: block; margin: 2px 0; font-size: 12px; color: var(--ink-2); }
tfoot td { border-top: 1px solid var(--rule-strong); background: var(--sheet-2); font-weight: 600; }
tfoot tr:last-child td { border-bottom: 0; }
.badge.bank { background: var(--sheet-2); color: var(--ink); border: 1px solid var(--rule); }
.badge.bank circle { fill: currentColor; stroke: none; }
.badge.bank path { stroke: var(--sheet); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%);
  white-space: nowrap; border: 0;
}
.empty .title { color: var(--ink); font-weight: 600; margin-bottom: 4px; }
`;
}

/**
 * The jobs: in the list, a job's line under its name, muted; on a job's page, what was agreed for it under its own
 * heading, ruled as a person's, each row saying with whom in the secondary text, the person a link; the section of the
 * receipts under its own heading, its figure in the first column of the figures' grid with what the business paid of them under its count, in
 * the text's colour, the line of what waits and the table ruled as the money page's, a link to each document of an item
 * kept on one line.
 */
function jobs(): string {
  return `
.rows .job { display: grid; gap: 2px; min-width: 0; }
.rows .sub { font-size: 13px; font-weight: 400; color: var(--ink-2); }
.job-items, .job-agreements { display: grid; gap: 16px; min-width: 0; margin-top: 32px; }
h1 + .job-items, h1 + .job-agreements { margin-top: 0; }
.agreed-with { min-width: 0; color: var(--ink-2); overflow-wrap: anywhere; }
.section-title { font-size: 18px; line-height: 1.3; }
.job-items .figure { margin: 4px 0 2px; }
.paid-count { margin-top: 2px; font-size: 13px; color: var(--ink); }
.job-items .line { margin: 0; }
table.items td.desc, table.items td.who { overflow-wrap: anywhere; }
table.items td.docs a { white-space: nowrap; }
`;
}

/** Agreement progress and payments. On small screens each row stacks below its name, with the balance beside the status. */
function agreements(): string {
  return `
.head > a.btn.primary { text-decoration: none; }
.schedule { margin-bottom: 20px; }
.schedule-sums { line-height: 1.9; margin: 8px 0 16px; }
.schedule-scroll { overflow-x: auto; }
.schedule td { white-space: nowrap; padding-block: 12px; }
.schedule td:has(a[aria-current="true"]) { background: var(--accent-soft); }
.schedule td div { margin-top: 4px; color: var(--ink-2); font-size: 13px; }
.schedule details { font-size: 13px; color: var(--ink-2); overflow-wrap: anywhere; white-space: normal; }
.schedule summary { margin-top: 4px; cursor: pointer; }
.schedule :is(.amt, progress) { font-size: 14px; }
.deals .tag { margin-left: 8px; }
.deals td { padding-block: 12px; }
h1:has(+ .deal-about) { overflow-wrap: anywhere; }
.deal-about + .figures .amt { white-space: normal; overflow-wrap: anywhere; }
.deal-name { font-weight: 500; overflow-wrap: anywhere; }
.deals .agreed-what, .deal-about .agreed-what { display: block; margin-top: 4px; }
.paid-part { font-size: 13px; color: var(--ink-2); }
.schedule progress, .deals progress, .deal-state progress {
  appearance: none; display: block; width: 100%; height: 5px; margin-top: 5px; background: var(--rule);
  border: 0; border-radius: 4px; overflow: hidden;
}
:is(.deals, .schedule, .deal-state) progress::-webkit-progress-bar { background: var(--rule); }
:is(.deals, .schedule, .deal-state) progress::-webkit-progress-value { background: var(--accent); }
:is(.deals, .schedule, .deal-state) progress::-moz-progress-bar { background: var(--accent); }
.deal-state { display: flex; align-items: center; gap: 12px; margin: 16px 0 24px; color: var(--ink-2); font-size: 14px; }
.deal-state progress { flex: 1; margin: 0; }
.closing { display: grid; gap: 12px; overflow-wrap: anywhere; }
.closing h3, .closing h4, .closing ul, .closing .line, .closing .note { margin: 0; }
.closing h3 { color: var(--ink); font-size: 16px; }
.closing ul { display: grid; padding: 0; list-style: none; font-size: 14px; }
.closing li { padding: 10px 0; border-top: 1px solid var(--rule); }
.closing .line { color: var(--ink); font-weight: 500; }
.closing form { display: flex; align-items: end; flex-wrap: wrap; gap: 12px; }
.closing label { display: grid; gap: 6px; min-width: 0; flex: 1 1 240px; }
.closing .input { min-width: 0; }
.closing summary { cursor: pointer; color: var(--accent); }
.closing h4 { margin: 16px 0 8px; }
.deal-payments .settled-lines { gap: 8px; font-size: 14px; }
@media (max-width: 1099px) {
  table.deals, table.deals tbody { display: block; }
  table.deals thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  table.deals tbody tr {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px;
    padding: 12px 16px; border-bottom: 1px solid var(--rule);
  }
  table.deals tbody tr:last-child { border-bottom: 0; }
  table.deals td { display: block; height: auto; min-width: 0; padding: 0; border: 0; grid-column: 1 / -1; }
  table.deals td.num { grid-column: 2; grid-row: 4; }
  table.deals td.num::before { content: "Saldo "; font-size: 12px; color: var(--ink-2); }
  table.deals td:last-child { grid-column: 1; grid-row: 4; }
  table.deals .paid-part { margin: 6px 0; }
}
`;
}

/**
 * Hoje: the day in words under the title; the figures, each a sheet that is a link, with a hover and a focus; and
 * two columns, one below 1100 px, of sheets with a head: what waits by kind, the sources and the latest movements.
 */
function home(): string {
  return `
.head .date { margin-top: 4px; color: var(--ink-2); }
.figure-link {
  display: flex; flex-direction: column; gap: 4px; padding: 16px 20px 18px; color: var(--ink); text-decoration: none;
  container-type: inline-size; overflow-wrap: anywhere;
}
.figure-link:hover { border-color: var(--rule-strong); background: color-mix(in srgb, var(--sheet) 70%, var(--sheet-2)); }
.figure-link:focus-visible { border-color: var(--accent); }
.figure-link .label {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 600;
  color: var(--ink-2);
}
.figure-link .label .ic { width: 16px; height: 16px; }
.figures.four { grid-template-columns: repeat(4, minmax(0, 1fr)); margin-bottom: 16px; align-items: stretch; }
.figure-link .figure { display: block; margin: 6px 0 2px; }
.figures.four .figure { font-size: clamp(17px, 12cqi, 28px); }
@container (max-width: 136px) {
  .figure-link .label { min-height: 3em; align-items: flex-start; }
  .figure-link .cur { display: block; }
}
.figure-link .amt, .maturities .amt { white-space: normal; overflow-wrap: anywhere; }
.figure-link.receber .amt, .maturities .receber > .amt { color: var(--receive); }
.figure-link.pagar .amt, .maturities .pagar > .amt { color: var(--pay); }
.maturities { margin: 0; padding: 0; list-style: none; }
.maturities li + li { border-top: 1px solid var(--rule); }
.maturities li {
  display: grid; grid-template-columns: 118px minmax(0, 1fr) minmax(0, 35%); gap: 8px 16px;
  padding: 14px 24px; font-size: 14px; overflow-wrap: anywhere;
}
.maturities div { display: flex; flex-direction: column; gap: 2px; }
.maturities div > span:first-child, .maturities time + span { color: var(--ink-2); font-size: 13px; }
.maturities div:last-child { text-align: right; }
.maturities div:last-child a { font-size: 13px; }
.maturities div:nth-child(2) a:first-child { font-weight: 600; color: var(--ink); }
.cols { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; align-items: start; margin-top: 24px; }
/* the figures and the quiet lines keep 16 px under them already */
.figures.two + .cols, .line + .cols { margin-top: 8px; }
.sheet.panel { padding: 0; }
.exact { margin:16px 0; display:grid; gap:12px; }
.exact summary { cursor:pointer; color:var(--accent); }
.sheet.table + .pending-cards { margin-top: 24px; }
.sheet-head {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 16px 24px;
  border-bottom: 1px solid var(--rule);
}
.sheet .sheet-head h2 { margin: 0; font-size: 15px; color: var(--ink); }
.sheet-head a { font-size: 14px; font-weight: 500; text-decoration: none; }
.sheet-head a:hover { text-decoration: underline; }
.lead-line { padding: 16px 24px 12px; font-weight: 500; }
.source-page > .cols { margin-top: 0; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); }
.source-page .sheet h2 { font-size: 16px; color: var(--ink); }
.import-form .choice { display: flex; align-items: start; gap: 8px; font-size: 14px; line-height: 1.5; }
.stage-costs, .plan-options { display:grid; grid-template-columns: repeat(auto-fit, minmax(min(100%,320px),1fr)); gap:16px; align-items:start; }
.plan-options summary { cursor:pointer; }
.plan-options span, .inactive-plan a { display:block; font-size:14px; line-height:1.5; margin-top:6px; }
.plan-options span, .inactive-plan { color: var(--ink-2); }
.plan-options .import-form { margin-top:16px; }
.import-form { display: grid; align-content: start; gap: 16px; min-width: 0; }
.import-form label:not(.choice) { display: grid; gap: 6px; font-size: 14px; font-weight: 500; }
.import-form .input { width: 100%; min-width: 0; }
.import-form .btn { justify-self: start; }
.import-days { display: grid; grid-template-columns: repeat(auto-fit, minmax(144px, 1fr)); gap: 12px; }
.source-help { margin: 16px 0 0; display: grid; gap: 4px; font-size: 14px; line-height: 1.5; }
.source-help dt { font-weight: 600; }
.source-help dd { margin: 0 0 8px; color: var(--ink-2); overflow-wrap: anywhere; }
.read-history { list-style: none; padding: 0; margin: 16px 0 0; }
.read-history li {
  display: grid; grid-template-columns: 1fr 1fr 2fr; align-items: center; gap: 16px; padding: 14px 0;
  border-top: 1px solid var(--rule); font-size: 14px; font-variant-numeric: tabular-nums;
}
.read-history span { display: block; color: var(--ink-2); }
@media (max-width: 760px) {
  .read-history li { grid-template-columns: 1fr 1fr; gap: 8px; }
  .read-history li > span { grid-column: 1 / -1; }
}
.kinds, .sources, .latest { margin: 0; padding: 0; list-style: none; }
.kinds { padding-bottom: 8px; }
.kinds li, .kinds li > a {
  display: grid; grid-template-columns: minmax(0, 1fr) auto 18px; align-items: center; gap: 12px; min-height: 44px;
}
.kinds li { padding: 0 24px; border-top: 1px solid var(--rule); font-size: 14px; }
.kinds li > a { grid-column: 1 / -1; margin: 0 -24px; padding: 0 24px; color: var(--ink); text-decoration: none; }
.kinds li > a:hover { background: var(--sheet-2); }
.kinds li > a:focus-visible { outline-offset: -2px; background: var(--accent-soft); }
.kinds .n { font: 500 14px var(--font-num); font-variant-numeric: tabular-nums; text-align: right; }
.kinds .ic { color: var(--ink-2); }
.empty-state { display: flex; align-items: flex-start; gap: 12px; padding: 24px; color: var(--ink-2); }
.empty-state .ic { color: var(--accent); margin-top: 2px; }
.empty-state .title { color: var(--ink); font-weight: 600; }
.sources li + li, .latest li + li { border-top: 1px solid var(--rule); }
.sources li > a, .sources li > div {
  display: flex; align-items: flex-start; gap: 12px; padding: 12px 24px; color: var(--ink); text-decoration: none;
}
.sources li > a:hover { background: var(--sheet-2); }
.sources li > a:focus-visible { outline-offset: -2px; background: var(--accent-soft); }
.sources li:last-child > a { border-radius: 0 0 var(--r-sheet) var(--r-sheet); }
.sources .ic { margin-top: 2px; color: var(--ink-2); }
.sources a > .ic:last-child { margin-left: auto; align-self: center; margin-top: 0; }
.source { display: grid; gap: 2px; min-width: 0; font-size: 14px; }
.source strong { font-size: 15px; font-weight: 600; }
.source .more { font-size: 13px; color: var(--ink-2); text-wrap: pretty; }
.open-sides { margin: 0; padding: 0; list-style: none; }
.open-sides li + li { border-top: 1px solid var(--rule); }
.open-sides a {
  display: grid; grid-template-columns: minmax(0, 1fr) auto 18px; grid-template-areas: "label amount icon" "count amount icon";
  align-items: center; gap: 2px 12px; padding: 12px 24px; color: var(--ink); text-decoration: none;
}
.open-sides a:hover { background: var(--sheet-2); }
.open-sides a:focus-visible { outline-offset: -2px; background: var(--accent-soft); }
.open-label { grid-area: label; font-size: 15px; font-weight: 600; }
.open-count { grid-area: count; font-size: 13px; color: var(--ink-2); }
.open-amount { grid-area: amount; justify-self: end; font-size: 18px; }
.open-amount.due .amt { color: var(--receive); }
.open-amount.owe .amt { color: var(--pay); }
.open-sides .ic { grid-area: icon; color: var(--ink-2); }
.sheet .open-note { margin: 0; padding: 12px 24px 16px; border-top: 1px solid var(--rule); }
.latest li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; align-items: center; padding: 12px 24px; }
.latest .who { font-size: 14px; font-weight: 500; line-height: 1.35; overflow-wrap: anywhere; }
.latest .amount { justify-self: end; font-size: 14px; }
.latest .date { font: 400 12px/1.4 var(--font-num); color: var(--ink-2); }
.latest .badge-cell { justify-self: end; }
@media (max-width: 1099px) {
  .cols { grid-template-columns: minmax(0, 1fr); }
}
/*
 * A head with a line under its title, Hoje's, needs 676 px to hold it beside the period control on one row: 275 for the
 * widest day in words, segunda-feira, 10 de novembro, 24 between, 377 for the control with Outro current. The head is
 * the screen less 48 px below 900 px, and less 304 px beside the rail: short of that it is one column, as on a phone.
 * Side by side, the title keeps its whole width, so that the form of Outro wraps beside it rather than the day.
 */
.head.has-period:has(> .title) { grid-template-columns: max-content auto; }
@media (max-width: 723px), (min-width: 900px) and (max-width: 979px) {
  .head.has-period:has(> .title) { grid-template-columns: minmax(0, 1fr); }
  .head.has-period:has(> .title) .period { justify-items: start; }
  .head.has-period:has(> .title) .dates { justify-content: flex-start; }
}
`;
}

/**
 * A conferir: the title with the count of what waits; the queue, one sheet of two panes, the list of 380 px at the left
 * and the detail filling the rest, and below 1100 px one column, the detail first; a row of the list with the icon of its
 * kind, its question cut at two lines and its muted line, the one in the detail marked with the accent's edge and soft
 * fill, and tagged when left for later; in the detail the alert of a refused decision, the question, then each part
 * under its label, the "from → to" strip and the evidence, and the bar of answers kept at the foot of the pane as it
 * scrolls, the primary first and the quiet one at the far end, each as wide as it can on a phone, a form of its own in
 * the bar, as an agreement told's no, laying its button out as one of the bar's; above the bar of a
 * receipt's item, the disclosure that corrects it, its summary a quiet control whose arrow turns down once open, and its
 * form a small sheet of labelled fields, one column on a phone and the amount beside the day from 720 px, a field that
 * cannot be taken edged and explained in the colour of what asks, the bar, while it is open, no longer kept at the foot
 * nor its first button primary, so that the form's is the one primary in view, and no control of it scrolled to under
 * the bar; the disclosure's look and its form's are named for any disclosure, which a person's page shares; under a
 * corrected item, what was changed, in the secondary text; above the panes, the line that says what was just decided,
 * as the prototype draws it.
 */
function review(): string {
  return `
.review-title .n, .people-title .n { margin-left: 12px; font: 500 18px var(--font-num); color: var(--ink-2); }
.queue {
  display: grid; grid-template-columns: 380px minmax(0, 1fr); align-items: stretch; background: var(--sheet);
  border: 1px solid var(--rule); border-radius: var(--r-sheet);
}
.q-list { grid-column: 1; grid-row: 1; min-width: 0; border-right: 1px solid var(--rule); }
.q-list ol { margin: 0; padding: 0; list-style: none; }
.q-list li:first-child .q-item { border-top-left-radius: var(--r-sheet); }
.q-item {
  position: relative; display: grid; grid-template-columns: 32px minmax(0, 1fr); gap: 12px; padding: 14px 16px 14px 20px;
  border-bottom: 1px solid var(--rule); color: var(--ink); text-decoration: none;
}
.q-item:hover { background: var(--sheet-2); }
.q-item[aria-current="true"] { background: var(--accent-soft); }
.q-item[aria-current="true"]::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--accent); }
.q-item:focus-visible { outline-offset: -2px; }
.kind-ic {
  width: 32px; height: 32px; border-radius: 8px; display: grid; place-items: center; background: var(--ask-soft);
  color: var(--ask);
}
.kind-ic .ic { width: 16px; height: 16px; }
.q-text { display: grid; gap: 2px; min-width: 0; }
.qq {
  font-weight: 500; font-size: 14px; line-height: 1.4; overflow-wrap: anywhere; display: -webkit-box;
  -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.qm { font-size: 13px; color: var(--ink-2); overflow-wrap: anywhere; }
.q-list .empty-state p { font-size: 14px; }
.q-detail {
  grid-column: 2; grid-row: 1; min-width: 0; display: flex; flex-direction: column; gap: 28px; padding: 24px 32px 32px;
}
.q-detail .later { margin: -20px 0 0; }
.q-text .tag { justify-self: start; margin-top: 4px; }
.alert {
  margin: 0; padding: 10px 14px; border: 1px solid color-mix(in srgb, var(--ask) 30%, var(--ask-soft));
  border-radius: var(--r-ctl); background: var(--ask-soft); color: var(--ask); font-size: 14px; font-weight: 500;
}
.q-actions {
  position: sticky; bottom: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  margin: auto -32px -32px; padding: 16px 32px; background: var(--sheet); border-top: 1px solid var(--rule);
  border-bottom-right-radius: var(--r-sheet);
}
.q-actions .btn.quiet { margin-left: auto; }
.q-actions > form { display: contents; }
.q-actions.none { font-size: 14px; color: var(--ink-2); }
.done-line {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-height: 48px; margin: 0 0 16px;
  padding: 8px 16px; border-radius: var(--r-ctl); background: var(--ink); color: #fff; font-size: 14px;
}
.done-line .ic { width: 18px; height: 18px; color: #9FD8C1; }
.done-line a { min-width: 0; color: rgba(255, 255, 255, .78); overflow-wrap: anywhere; text-underline-offset: 2px; }
.done-line a:hover { color: #fff; }
.done-line a:focus-visible { outline-color: #9FD8C1; }
.done-line form { margin-left: auto; }
.done-line .to-job { color: #fff; font-weight: 600; }
.done-line .btn {
  min-height: 32px; padding: 0 12px; border-color: rgba(255, 255, 255, .45); background: transparent; color: #fff;
  font-weight: 600;
}
.done-line .btn:hover { background: rgba(255, 255, 255, .12); border-color: rgba(255, 255, 255, .45); }
.done-line .btn:focus-visible { outline-color: #9FD8C1; }
.q-detail .undo, .q-detail .undo-none, .q-detail .to-job-line { margin: -16px 0 0; }
.to-job-line { font-size: 14px; font-weight: 500; }
.q-detail .to-document-line { margin: -16px 0 0; font-size: 14px; font-weight: 500; }
.undo-none { font-size: 14px; color: var(--ink-2); }
.q-detail .question { font-size: 22px; line-height: 1.3; overflow-wrap: anywhere; }
.q-section { display: grid; gap: 12px; min-width: 0; }
.q-section > .label { margin: 0 0 -2px; font-size: 12px; font-weight: 600; line-height: 1.4; color: var(--ink-2); }
.q-section .fields { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px 24px; }
.q-section .sheet h4 { margin: 0 0 12px; font-size: 12px; font-weight: 600; line-height: 1.4; color: var(--ink-2); }
.q-section .sheet.table > h4 { padding: 16px 24px 0; }
.q-section .sheet.table > h4 + table th { border-top: 1px solid var(--rule); }
.decided-line { color: var(--ink-2); }
.strip { display: grid; grid-template-columns: minmax(0, 1fr) 40px minmax(0, 1.15fr); gap: 12px; align-items: center; }
.strip .arrow { display: grid; place-items: center; color: var(--ink-2); }
.strip .from, .strip .to { display: grid; gap: 8px; min-width: 0; }
.ev-card {
  display: grid; grid-template-columns: 32px minmax(0, 1fr); gap: 10px; align-items: center; min-height: 56px;
  padding: 10px 12px; background: var(--sheet); border: 1px solid var(--rule); border-radius: var(--r-ctl);
  color: var(--ink); font-size: 14px; text-decoration: none;
}
a.ev-card:hover { border-color: var(--rule-strong); background: var(--sheet-2); }
.ev-ic {
  width: 32px; height: 32px; border-radius: 6px; display: grid; place-items: center; background: var(--sheet-2);
  color: var(--ink-2);
}
.ev-ic .ic { width: 16px; height: 16px; }
.ev-text { display: grid; min-width: 0; overflow-wrap: anywhere; }
.ev-card .t { font-weight: 500; line-height: 1.35; }
.ev-card .m, .to-line .m, .strip p.m { font-size: 13px; line-height: 1.4; color: var(--ink-2); }
.to-line {
  display: grid; gap: 2px; padding: 10px 14px; border-radius: var(--r-ctl); background: var(--accent-soft);
  border: 1px solid color-mix(in srgb, var(--accent) 25%, var(--accent-soft)); font-size: 14px; line-height: 1.45;
  overflow-wrap: anywhere;
}
.ids { margin: 4px 0 0; padding-left: 18px; }
.ids.owned { margin: 0 0 16px; font-size: 14px; color: var(--ink-2); }
.changes { margin: 0; padding-left: 22px; display: grid; gap: 6px; }
.facts { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.facts li {
  display: grid; gap: 2px; padding: 10px 14px; border: 1px solid var(--rule); border-radius: var(--r-ctl);
  background: var(--sheet-2); font-size: 14px; overflow-wrap: anywhere;
}
.facts strong { font-size: 12px; font-weight: 600; color: var(--ink-2); }
.q-section .missing { color: var(--ink-2); }
.open { font-size: 14px; font-weight: 500; }
.near-line { font-size: 14px; color: var(--ink-2); }
.near-line a { font-weight: 500; }
.pair-why { display: grid; gap: 4px; margin: -16px 0 0; }
.pair-why p { margin: 0; font-size: 14px; line-height: 1.45; color: var(--ink-2); }
.pair-facts { grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); }
.pair-also { margin: -16px 0 0; font-size: 14px; color: var(--ink-2); }
.said-line { margin: 0; font-size: 14px; color: var(--ink-2); }
.messages .attached { margin-top: 4px; font-size: 13px; font-weight: 500; }
.messages mark { padding: 0 2px; border-radius: 2px; background: var(--accent-soft); color: inherit; }
.asked-line { display: flex; gap: 8px; align-items: flex-start; margin: 0; font-size: 14px; line-height: 1.45; color: var(--ink-2); }
.asked-line .ic { flex: none; width: 16px; height: 16px; margin-top: 2px; }
.asked-line a { font-weight: 500; }
.sheet .asked-line { margin-top: 12px; }
.told-list {
  margin: 0; padding: 0; list-style: none; background: var(--sheet); border: 1px solid var(--rule);
  border-radius: var(--r-ctl);
}
.told-list > li {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 16px; padding: 10px 14px; font-size: 14px;
  line-height: 1.45;
}
.told-list > li + li { border-top: 1px solid var(--rule); }
.told-main { min-width: 0; overflow-wrap: anywhere; }
.told-amount { white-space: nowrap; text-align: right; }
.told-what { grid-column: 1 / -1; min-width: 0; font-size: 13px; overflow-wrap: anywhere; }
.told-what.none, .told-job { color: var(--ink-2); }
.told-total { margin: 0; font-size: 14px; color: var(--ink-2); }
.pair-move table.money, .pair-move table.money tbody { display: block; min-width: 0; }
.pair-move table.money thead {
  position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
}
.pair-move table.money tbody tr {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px 12px; padding: 12px 16px;
  grid-template-areas: "desc desc amount" "date who who" "what what src";
}
.pair-move table.money td { display: block; height: auto; min-width: 0; padding: 0; border: 0; }
.pair-move table.money td:empty { display: none; }
.pair-move table.money td.desc { grid-area: desc; }
.pair-move table.money td.num { grid-area: amount; white-space: nowrap; text-align: right; }
.pair-move table.money td.date { grid-area: date; font-size: 12px; }
.pair-move table.money td.date .time { display: inline; }
.pair-move table.money td.who { grid-area: who; font-size: 12px; color: var(--ink-2); }
.pair-move table.money td.who .muted { display: none; }
.pair-move table.money td.what { grid-area: what; }
.pair-move table.money td.src { grid-area: src; justify-self: end; align-self: end; }
.pair-move table.money .word { display: inline; font-weight: 400; color: var(--ink-2); }
.disclosure > summary {
  display: inline-flex; align-items: center; gap: 6px; min-height: 40px; margin-left: -8px; padding: 0 12px 0 8px;
  border-radius: var(--r-ctl); color: var(--accent); font-size: 14px; font-weight: 500; cursor: pointer; list-style: none;
}
.disclosure > summary::-webkit-details-marker { display: none; }
.disclosure > summary:hover { background: var(--accent-soft); }
.disclosure > summary .ic { width: 16px; height: 16px; }
.disclosure[open] > summary .ic { transform: rotate(90deg); }
.correct { margin: -12px 0 0; }
.correct > summary, .correct-form :is(.input, .btn) { scroll-margin-bottom: 128px; }
.q-detail:has(> .correct[open]) > .q-actions { position: static; }
.q-detail:has(> .correct[open]) > .q-actions .btn.primary {
  background: var(--sheet); border-color: var(--rule); color: var(--ink);
}
.q-detail:has(> .correct[open]) > .q-actions .btn.primary:hover { background: var(--sheet-2); border-color: var(--rule-strong); }
.disclosed {
  display: grid; gap: 16px; max-width: 560px; margin-top: 8px; padding: 16px 20px 20px; background: var(--sheet-2);
  border: 1px solid var(--rule); border-radius: var(--r-ctl);
}
.disclosed .field { display: grid; gap: 6px; min-width: 0; align-content: start; }
.disclosed label { font-size: 13px; font-weight: 600; color: var(--ink-2); }
.disclosed .input { width: 100%; min-width: 0; }
.disclosed .input.text { font: 400 15px var(--font-ui); }
.disclosed .note { margin-top: 0; line-height: 1.45; }
.correct-form .pair { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.disclosed .btn { justify-self: start; }
.field-error { font-size: 13px; font-weight: 500; line-height: 1.4; color: var(--ask); }
.input[aria-invalid="true"] { border-color: var(--ask); }
.corrections {
  display: grid; gap: 2px; margin: -16px 0 0; padding: 0; list-style: none; font-size: 14px; color: var(--ink-2);
  overflow-wrap: anywhere;
}
@media (min-width: 720px) {
  .correct-form .pair { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
}
@media (max-width: 1099px) {
  .queue { grid-template-columns: minmax(0, 1fr); }
  .q-detail { grid-column: 1; grid-row: 1; }
  .q-list { grid-column: 1; grid-row: 2; border-right: 0; border-top: 1px solid var(--rule); }
  .q-list li:first-child .q-item { border-top-left-radius: 0; }
  .q-list li:last-child .q-item { border-bottom: 0; border-radius: 0 0 var(--r-sheet) var(--r-sheet); }
  .q-actions { border-radius: 0; }
}
`;
}

/**
 * Pessoas: a person's circle of initials, tinted, or dashed for one not yet a person; the ruled table of the list, each
 * row a link by the name in it, a side of the money with nothing on it quiet, with the amber pill of what waits and the
 * muted line of what has no identity; an entry's head beside its large circle, the alert of a registration refused, as
 * wide as the small sheet of the form that registers it; under a person's head, the disclosure that renames them, in
 * the look of the correction's of A conferir; its field of the name in the face of the text beside the primary
 * button, which goes under it where the row is too narrow for both; and its sections, the cards of where it
 * appears in a grid, its agreements as a ruled sheet, each row its tag, as wide in every row, its amount and its job, a plain link, on one
 * line, the job going under them whole where the row is too narrow, with what was paid of it under them, then the quiet lines of the payments put towards it and the
 * quiet disclosure of those that may be of it, each a ruled line with its button at the end, going under it where the line is too narrow, the tag of what is to be received in the tones of receiving and
 * that of what is to be paid in those of paying, and the form of a new one, who pays a group of two choices under its legend in
 * the text's face, the amount beside the job from 720 px as the correction's, the money's heading beside the period control; and a sender's name that is a link of its own in a row of the documents that is one. Where
 * the rail stands beside a narrower content, the table's cells are closer, so that it fits without scrolling.
 */
function people(): string {
  return `
.av {
  width: 28px; height: 28px; border-radius: 50%; display: inline-grid; place-items: center; flex: none;
  font-size: 11px; font-weight: 600; color: var(--ink); letter-spacing: .02em; line-height: 1;
}
.av.unknown { background: var(--sheet-2); border: 1px dashed var(--rule-strong); color: var(--ink-2); }
.av.lg { width: 64px; height: 64px; font-size: 22px; }
.t1 { background: var(--tint-1); } .t2 { background: var(--tint-2); } .t3 { background: var(--tint-3); }
.t4 { background: var(--tint-4); } .t5 { background: var(--tint-5); } .t6 { background: var(--tint-6); }
.person { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }
.person-text { display: grid; min-width: 0; }
.person-text a { color: var(--ink); font-weight: 500; text-decoration: none; overflow-wrap: break-word; }
.status { font-size: 13px; color: var(--ink-2); overflow-wrap: break-word; }
table.people td { overflow-wrap: break-word; }
table.people td.who { min-width: 200px; }
table.people td.where { font-size: 13px; color: var(--ink-2); }
table.people td.num, table.people td.date { white-space: nowrap; }
table.people td.ask { width: 1%; }
table.people .word { display: none; }
table.people td.zero .amt, table.people td.zero .amt .cur { color: var(--ink-2); font-weight: 400; }
table.people td.standing { white-space: normal; }
table.people td.standing .side { display: block; }
table.people .side-word { font-size: 13px; color: var(--ink-2); }
table.people .side.due .amt { color: var(--receive); }
table.people .side.owe .amt { color: var(--pay); }
table.people .settled { color: var(--ink-2); }
.pill {
  min-width: 24px; height: 22px; padding: 0 7px; border-radius: 999px; display: inline-grid; place-items: center;
  background: var(--ask-soft); color: var(--ask); font: 500 12px/1 var(--font-num);
}
.unidentified { margin-top: 16px; }
.person-head { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 20px; align-items: center; margin-bottom: 8px; }
.person-head h1 { margin: 0; overflow-wrap: anywhere; }
.person-head .status { font-size: 15px; margin-top: 2px; }
.person-head:has(> .person-balance) { grid-template-columns: auto minmax(0, 1fr) auto; }
.person-balance { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 12px 40px; min-width: 0; text-align: right; }
.balance { display: grid; gap: 2px; align-content: start; min-width: 0; }
.balance .label { font-size: 13px; font-weight: 600; color: var(--ink-2); }
.balance .figure { margin: 0; }
.balance .count { font-size: 13px; color: var(--ink-2); }
.balance.due .figure .amt { color: var(--receive); }
.balance.owe .figure .amt { color: var(--pay); }
.balance.settled .figure { color: var(--ink-2); font-size: 22px; font-weight: 500; }
.unconfirmed { margin-top: 6px; font-size: 14px; color: var(--ink-2); }
.unconfirmed a { font-weight: 500; }
.person-alert { max-width: 640px; margin-top: 16px; }
.register { display: grid; gap: 8px; max-width: 640px; margin-top: 16px; }
.register label { font-size: 13px; font-weight: 600; color: var(--ink-2); }
.register-row { display: flex; flex-wrap: wrap; gap: 8px 12px; }
.register .input.name { flex: 1 1 240px; min-width: 0; font: 400 15px var(--font-ui); }
.register .note { margin-top: 0; }
.rename { margin-top: 8px; }
.person-head + .rename { margin-top: 4px; }
.mine-line {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; max-width: 640px; margin-top: 12px;
  font-size: 14px; color: var(--ink-2);
}
.own-row {
  display: flex; align-items: center; gap: 12px; margin: 0 0 16px; padding: 10px 16px;
  border: 1px solid var(--rule); border-radius: var(--r-sheet); background: var(--sheet-2); color: var(--ink);
  text-decoration: none;
}
.own-row:hover { border-color: var(--rule-strong); }
.own-text { flex: 1; min-width: 0; }
.own-row .sep { color: var(--ink-2); }
.own-row .you { font-size: 13px; font-weight: 600; color: var(--accent); }
.own-row .own-name { min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
.own-row .own-ways { font-size: 13px; color: var(--ink-2); white-space: nowrap; }
.own-row .ic { flex: none; width: 16px; height: 16px; color: var(--ink-2); }
.person-part { display: grid; gap: 16px; min-width: 0; margin-top: 32px; }
.sheet.agreements { margin: 0; padding: 0; list-style: none; }
.agreements > li + li { border-top: 1px solid var(--rule); }
.agreement { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 14px 24px; }
.agreement .tag { min-width: 72px; justify-content: center; }
.agreement .agreed { font-size: 16px; }
.agreed-job { min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
.agreed-what { min-width: 0; font-size: 13px; color: var(--ink-2); overflow-wrap: anywhere; }
.agreement .progress { flex-basis: 100%; font-size: 13px; color: var(--ink-2); }
.settled-lines, .offered-lines { flex-basis: 100%; display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
.settled-lines { font-size: 13px; color: var(--ink-2); overflow-wrap: anywhere; }
.settled-lines a, .offered-lines a { font-weight: 500; white-space: nowrap; }
.agreement .offered { flex-basis: 100%; }
.offered > summary { min-height: 36px; font-size: 13px; }
.offered-lines { gap: 0; margin-top: 4px; border-top: 1px solid var(--rule); }
.offered-lines li {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px;
  padding: 10px 0; border-bottom: 1px solid var(--rule);
}
.offered-lines li:last-child { border-bottom: 0; padding-bottom: 0; }
.offered-what { min-width: 0; font-size: 14px; overflow-wrap: anywhere; }
.offered-lines .pay-note { margin-top: 0; }
form.settle { margin: 0; }
.tag.due { border-color: var(--receive-soft); background: var(--receive-soft); color: var(--receive); }
.tag.owe { border-color: var(--pay-soft); background: var(--pay-soft); color: var(--pay); }
.agree-form .pair { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
@media (min-width: 720px) {
  .agree-form .pair { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
}
.choices { display: grid; gap: 2px; min-width: 0; margin: 0; padding: 0; border: 0; }
.choices legend { margin-bottom: 4px; padding: 0; font-size: 13px; font-weight: 600; color: var(--ink-2); }
.disclosed .choice {
  display: flex; align-items: center; gap: 10px; min-height: 40px; font-size: 15px; font-weight: 400; color: var(--ink);
  cursor: pointer;
}
.choice input { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--accent); }
.person-part > .head, .person-part > .figures, .person-part > .line { margin-bottom: 0; }
.sheet h3 { margin: 0 0 12px; font-size: 12px; font-weight: 600; line-height: 1.4; color: var(--ink-2); }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.ids-line { font-size: 14px; color: var(--ink-2); overflow-wrap: anywhere; }
.entry-period { display: grid; justify-items: end; margin-top: 32px; }
.conversation { max-width: 760px; grid-template-columns: minmax(0, 1fr); }
.conversation .note { margin: -10px 0 0; }
.chat-day { display: flex; gap: 14px; align-items: center; margin: 8px 0 0; font-size: 13px; color: var(--ink-2); }
.chat-day::before, .chat-day::after { content: ""; flex: 1; border-top: 1px solid var(--rule-strong); }
.chat-events { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 0; margin: 0; list-style: none; }
.bubble {
  display: grid; gap: 5px; justify-self: start; max-width: 78%; padding: 10px 14px 8px;
  background: var(--sheet); border: 1px solid var(--rule); border-radius: 3px 14px 14px;
  font-size: 15px; line-height: 1.45; overflow-wrap: anywhere;
}
.bubble.mine { justify-self: end; background: var(--accent-soft); border-radius: 14px 3px 14px 14px; }
.bubble strong { font-size: 13px; }
.bubble .words { margin: 0; }
.chat-file { font-weight: 500; font-size: 14px; }
.chat-time, .chat-meta { font-size: 12px; color: var(--ink-2); }
.chat-time { justify-self: end; font-variant-numeric: tabular-nums; }
.bubble .asked-line { border-top: 1px solid var(--rule); padding-top: 7px; font-size: 13px; }
.chat-events .pair-move { width: min(100%, 560px); justify-self: center; padding: 0; }
.rows .item { display: grid; gap: 2px; min-width: 0; }
tr.link a.sender { position: relative; z-index: 1; }
@media (min-width: 601px) and (max-width: 1199px) {
  table.people th, table.people td { padding-left: 6px; padding-right: 6px; }
  table.people th:first-child, table.people td:first-child { padding-left: 12px; }
  table.people th:last-child, table.people td:last-child { padding-right: 12px; }
  table.people th { white-space: normal; }
  table.people td.who { min-width: 128px; }
}
`;
}

/**
 * Perfil do negócio: how the business appears, in a sheet; then the form, a sheet holding the words offered as radio
 * cards in a grid, as many columns as fit, one on a phone, the chosen card marked with the accent; `Outro` across the
 * grid with its fields under its card, the two words side by side where there is room; the sample of the screens in a
 * quiet sheet; and the primary button.
 */
function profile(): string {
  return `
.appears, .profile-form, .done-line:has(+ .appears) { max-width: 880px; }
.appears { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; margin-bottom: 24px; }
.appears h2 { flex: 0 0 100%; }
.appears p { margin: 0; }
.appears-name { font-size: 18px; font-weight: 600; overflow-wrap: anywhere; }
.appears-none { flex: 0 0 100%; font-size: 14px; line-height: 1.45; color: var(--ink-2); }
.appears a { font-size: 14px; font-weight: 500; }
.profile-form { display: grid; gap: 24px; }
.profile-form + .profile-form { margin-top: 24px; }
.work-cards { min-width: 0; margin: 0; padding: 0; border: 0; }
.work-cards > legend { margin-bottom: 12px; padding: 0; font-size: 12px; font-weight: 600; line-height: 1.4; color: var(--ink-2); }
.work-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.work-choice {
  display: grid; grid-template-columns: 18px minmax(0, 1fr); align-content: start; align-items: start; gap: 2px 12px;
  padding: 12px 14px; background: var(--sheet); border: 1px solid var(--rule); border-radius: var(--r-ctl); cursor: pointer;
}
.work-choice input { grid-row: 1 / span 2; width: 18px; height: 18px; margin: 1px 0 0; accent-color: var(--accent); }
.work-label { font-size: 15px; font-weight: 600; line-height: 1.3; color: var(--ink); }
.work-line { grid-column: 2; font-size: 13px; line-height: 1.4; color: var(--ink-2); overflow-wrap: anywhere; }
.work-choice:hover { border-color: var(--rule-strong); }
.work-choice:has(input:checked) { background: var(--accent-soft); border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.work-choice:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
.work-card.other { grid-column: 1 / -1; min-width: 0; background: var(--sheet); border: 1px solid var(--rule); border-radius: var(--r-ctl); }
.work-card.other:has(> .work-choice input:checked) { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.work-card.other > .work-choice { border: 0; }
.work-card.other > .work-choice:has(input:checked) { background: transparent; box-shadow: none; }
.other-fields { display: grid; gap: 16px; padding: 4px 16px 16px 44px; }
.other-fields .pair { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.other-fields .field { display: grid; gap: 6px; min-width: 0; align-content: start; }
.other-fields label { font-size: 13px; font-weight: 600; color: var(--ink-2); }
.other-fields .input { width: 100%; min-width: 0; font: 400 15px var(--font-ui); }
.other-fields .choice {
  display: flex; align-items: center; gap: 10px; min-height: 36px; font-size: 15px; font-weight: 400; color: var(--ink);
  cursor: pointer;
}
.sample { padding: 16px 20px; background: var(--sheet-2); border: 1px solid var(--rule); border-radius: var(--r-ctl); }
.sample ul { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; font-size: 15px; }
.profile-form > .btn.primary { justify-self: start; }
@media (min-width: 720px) {
  .other-fields .pair { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
}
`;
}

/**
 * Below 900 px the rail is a bar at the top and the promise goes to the foot; on a phone, less padding; and the list of
 * Pessoas stacked wherever its columns do not fit.
 */
function narrow(): string {
  return `
@media (max-width: 899px) {
  body { padding-left: 0; background: var(--paper); }
  .conversation { scroll-margin-top: 122px; }
  .schedule table, .schedule tbody { display: block; }
  .schedule thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .schedule tr { display: grid; grid-template-columns: 1fr auto; align-items: baseline; gap: 8px 12px; margin-top: 12px; padding: 12px 0 0; border-top: 1px solid var(--rule); }
  .schedule tr td { display: block; height: auto; padding: 0; border: 0; white-space: normal; }
  .schedule td::before { color: var(--ink-2); font-size: 12px; }
  .schedule td:has(a[aria-current="true"]) { background: transparent; }
  .schedule a[aria-current="true"] { background: var(--accent-soft); font-weight: 600; }
  .schedule.recurring td { grid-column: 1 / -1; }
  .schedule.recurring td[data-month] { padding: 8px 0; border-bottom: 1px solid var(--rule); }
  .schedule.recurring td[data-month]::before { content: attr(data-month); display: inline-block; width: 72px; }
  .schedule.recurring td[data-month] div { margin-left: 72px; }
  .schedule.recurring td:last-child::before, .schedule:is(.pool,.staged) td:nth-child(5)::before { content: "Em aberto "; }
  .schedule:is(.pool,.staged) td:nth-child(3)::before { content: "Valor "; }
  .schedule td[data-direction]::before { content: attr(data-direction) " "; }
  .schedule:is(.pool,.staged) td:nth-child(n+5) { grid-column: 1 / -1; }
  .schedule.tab td:nth-child(2) { grid-column: 1; grid-row: 2; }
  .schedule.tab td:last-child::before { content: "Saldo "; }
  .rail {
    position: sticky; bottom: auto; width: auto; flex-direction: row; align-items: center; gap: 8px;
    padding: 4px 8px 4px 16px; overflow: visible; border-right: 0; border-bottom: 1px solid var(--rule);
  }
  .rail { flex-wrap: wrap; row-gap: 0; }
  .rail [role="search"] { flex: 1; margin: 4px 0 0; }
  .rail nav[aria-label="Principal"] { flex-basis: 100%; }
  .brand { flex: none; max-width: 40%; padding: 0; margin: 0; }
  .product a { white-space: nowrap; }
  .business { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  nav[aria-label="Principal"] { flex-direction: row; align-items: center; min-width: 0; overflow-x: auto; padding: 4px; }
  .nav { display: flex; flex: none; gap: 4px; }
  .nav.bottom { margin: 0 0 0 4px; padding: 0 0 0 4px; display: flex; align-items: center; }
  .nav.bottom::before { width: 1px; height: 24px; margin: 0 4px 0 0; }
  .promise { position: static; width: auto; max-width: var(--col-max); margin: 0 auto; padding: 0 24px 24px; }
  main { padding: 24px; }
  .beside, .figures { grid-template-columns: minmax(0, 1fr); }
  .figures.four { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 600px) {
  .rail { padding: 4px 8px; }
  .product { display: none; }
  .brand { flex: 0 1 auto; min-width: 0; max-width: 30%; }
  nav[aria-label="Principal"] { flex: 1 1 auto; padding: 4px 0; }
  .nav a { gap: 6px; padding: 0 8px; }
  .nav.bottom a { gap: 0; font-size: 0; }
  main { padding: 16px; }
  .promise { padding: 0 16px 16px; }
  .sheet { padding: 16px; }
  .sheet.table { padding: 0; }
  .sheet.table > h2 { padding: 16px 16px 0; }
  .sheet.table > .note { padding: 0 16px 16px; }
  .sheet.table > .paid-line { padding: 4px 16px 16px; }
  .file { padding: 12px; }
  .period { justify-items: start; }
  .seg a { padding: 0 9px; }
  .dates { justify-content: flex-start; }
  .figures.two { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .head.has-period { grid-template-columns: minmax(0, 1fr); }
  .work-grid { grid-template-columns: minmax(0, 1fr); }
  .other-fields { padding-left: 16px; }
  .profile-form > .btn.primary { justify-self: stretch; }
  table.money, table.money tbody, table.money tfoot { display: block; min-width: 0; }
  table.money thead {
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
  }
  table.money tbody tr {
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px 12px; padding: 12px 16px;
    grid-template-areas: "desc desc amount" "date who who" "what what src"; border-bottom: 1px solid var(--rule);
  }
  table.money tbody tr:last-child { border-bottom: 0; }
  table.money td { display: block; height: auto; min-width: 0; padding: 0; border: 0; }
  table.money td:empty { display: none; }
  table.money td.desc { grid-area: desc; }
  table.money td.num { grid-area: amount; white-space: nowrap; text-align: right; }
  table.money td.date { grid-area: date; font-size: 12px; }
  table.money td.date .time { display: inline; }
  table.money td.who { grid-area: who; font-size: 12px; color: var(--ink-2); }
  table.money td.who .muted { display: none; }
  table.money td.what { grid-area: what; }
  table.money td.src { grid-area: src; justify-self: end; align-self: end; }
  table.money tfoot tr {
    display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 12px 16px; border-top: 1px solid var(--rule-strong);
    background: var(--sheet-2); font-weight: 600;
  }
  table.money tfoot td:first-child { flex-basis: 100%; }
  table.money .word { display: inline; font-weight: 400; color: var(--ink-2); }
  table.items, table.items tbody, table.items tfoot { display: block; min-width: 0; }
  table.items thead {
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
  }
  table.items tbody tr {
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px 12px; padding: 12px 16px;
    grid-template-areas: "desc desc amount" "date who who" "docs docs docs"; border-bottom: 1px solid var(--rule);
  }
  table.items tbody tr:last-child { border-bottom: 0; }
  table.items td { display: block; height: auto; min-width: 0; padding: 0; border: 0; }
  table.items td:empty, table.items td .muted { display: none; }
  table.items td.desc { grid-area: desc; }
  table.items td.num { grid-area: amount; white-space: nowrap; text-align: right; }
  table.items td.date { grid-area: date; font-size: 12px; }
  table.items td.who { grid-area: who; font-size: 12px; color: var(--ink-2); }
  table.items td.docs { grid-area: docs; font-size: 13px; }
  table.items tfoot tr {
    display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; padding: 12px 16px;
    border-top: 1px solid var(--rule-strong); background: var(--sheet-2); font-weight: 600;
  }
  .bubble { max-width: 86%; }
  .person-head { gap: 16px; }
  .av.lg { width: 48px; height: 48px; font-size: 17px; }
  .person-head:has(> .person-balance) { grid-template-columns: auto minmax(0, 1fr); }
  .person-balance { grid-column: 1 / -1; justify-content: flex-start; gap: 12px 32px; text-align: left; }
  .rows a { padding: 8px 16px; }
  .agreement { padding: 12px 16px; }
  .figure-link { padding: 16px; }
  .figures.four { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .maturities li { grid-template-columns: minmax(0, 1fr) minmax(0, 44%); padding: 12px 16px; gap: 8px; }
  .maturities div:first-child { grid-column: 1 / -1; flex-direction: row; gap: 8px; flex-wrap: wrap; }
  .sheet-head, .lead-line { padding-left: 16px; padding-right: 16px; }
  .open-sides a { padding: 12px 16px; }
  .sheet .open-note { padding: 12px 16px 16px; }
  .kinds li { padding: 0 16px; }
  .q-detail { gap: 24px; padding: 16px; }
  .q-detail .later { margin-top: -16px; }
  .q-actions { margin: auto -16px -16px; padding: 12px 16px; }
  .q-actions .btn { flex: 1 1 auto; }
  .q-actions .btn.quiet { margin-left: 0; }
  .correct { margin-top: -8px; }
  .disclosed { padding: 12px 14px 16px; }
  .disclosed .btn { justify-self: stretch; }
  .q-item { padding: 12px 16px; }
  .strip { grid-template-columns: minmax(0, 1fr); }
  .strip .arrow { transform: rotate(90deg); height: 24px; }
  .kinds li > a { margin: 0 -16px; padding: 0 16px; }
  .sources li > a, .sources li > div, .latest li { padding: 12px 16px; }
  .empty-state { padding: 16px; }
  th:first-child, td:first-child { padding-left: 16px; }
  th:last-child, td:last-child { padding-right: 16px; }
}
/*
 * The list of Pessoas is drawn stacked where its content is narrower than its seven columns need with every amount in
 * them, about 650 px: on a phone, below 724 px without the rail and below 980 px beside it, as Hoje's head.
 */
@media (max-width: 723px), (min-width: 900px) and (max-width: 979px) {
  table.people, table.people tbody { display: block; min-width: 0; }
  table.people thead {
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
  }
  table.people tbody tr {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; padding: 12px 16px;
    grid-template-areas: "who ask" "where date" "in out" "balance balance"; border-bottom: 1px solid var(--rule);
  }
  table.people tbody tr:last-child { border-bottom: 0; }
  table.people td { display: block; height: auto; min-width: 0; padding: 0; border: 0; }
  table.people td:empty, table.people td:has(> .muted) { display: none; }
  table.people td.who { grid-area: who; }
  table.people td.ask { grid-area: ask; width: auto; }
  table.people td.where { grid-area: where; }
  table.people td.date { grid-area: date; font-size: 12px; text-align: right; }
  table.people td.in { grid-area: in; text-align: left; }
  table.people td.out { grid-area: out; }
  table.people td.standing { grid-area: balance; text-align: left; }
  table.people .side-word { font-size: 12px; }
  table.people .word { display: inline; color: var(--ink-2); font-size: 12px; }
  table.people td:first-child, table.people td:last-child { padding: 0; }
}
`;
}

/** Aging columns become labelled amounts under each person in narrow windows. */
function aging(): string {
  return `
.money-tabs { display: flex; gap: 24px; margin-bottom: 20px; border-bottom: 1px solid var(--rule); }
.money-tabs a { font-weight: 500; text-decoration: none; color: var(--ink-2); padding: 8px 0; }
.money-tabs a:hover, .money-tabs a[aria-current] { color: var(--accent); border-bottom: 2px solid var(--accent); }
.aging-intro { margin-bottom: 16px; color: var(--ink-2); }
.aging th, .aging td { padding: 12px; }
.aging th[scope="row"] { white-space: normal; overflow-wrap: anywhere; font-size: 14px; color: var(--ink); }
.aging tbody th { min-width: 180px; text-align: left; background: var(--sheet); font-weight: 500; }
.aging tbody tr:last-child th { border-bottom: 0; }
.aging details { font-size: 13px; font-weight: 400; }
.aging summary { cursor: pointer; color: var(--ink-2); }
.aging ul { list-style: none; margin: 0; padding: 0; }
.aging li { display: grid; gap: 3px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--rule); }
.aging li > span:first-of-type { color: var(--ink-2); }
.aging tfoot th, .aging tfoot td { border-top: 1px solid var(--rule-strong); border-bottom: 0; background: var(--sheet-2); }
.aging.receber td:last-child { color: var(--receive); }
.aging.pagar td:last-child { color: var(--pay); }
@media (max-width: 1199px) {
  .money-tabs { gap: 16px; font-size: 14px; }
  table.aging, .aging tbody, .aging tfoot { display: block; }
  .aging thead { position: absolute; overflow: hidden; width: 1px; height: 1px; clip-path: inset(50%); }
  .aging tr { display: grid; gap: 4px; padding: 14px 16px; border-bottom: 1px solid var(--rule); }
  .aging tfoot tr { background: var(--sheet-2); border: 0; }
  table.aging th, table.aging td { padding: 0; height: auto; border: 0; }
  .aging th[scope="row"] { display: block; margin-bottom: 4px; }
  .aging td { display: flex; justify-content: space-between; gap: 8px; }
  .aging td::before { content: attr(data-label); color: var(--ink-2); text-align: left; }
}
`;
}
