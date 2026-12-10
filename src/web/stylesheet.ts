import { fontFaces, fontPath } from "./fonts.ts";

// The one stylesheet of the application, served at `/estilo.css`: ledger paper, light only. The tokens are those of
// docs/interface.md, section 5; the fonts are the application's own, by the names `fonts.ts` gives.

/** The stylesheet: the tokens, a rule for each font the application knows, then the pages' rules. */
export function stylesheet(): string {
  return `${tokens()}${fontRules()}${base()}${shell()}${surfaces()}${documents()}${money()}${home()}${narrow()}`;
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
/* Additions to the design's tokens, as the approved prototype has them: sizes, a stronger rule, the quote's edge. */
:root {
  --rail-w: 240px;
  --col-max: 1180px;
  --r-sheet: 10px;
  --r-ctl: 8px;
  --rule-strong: #B9C4B8;
  --doc-edge: #E3DAC4;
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
.nav.bottom { margin-top: auto; padding-top: 16px; }
.nav.bottom::before { content: ""; height: 1px; margin: 0 12px 14px; background: var(--rule); }
.promise {
  position: fixed; left: 0; bottom: 0; z-index: 11; width: calc(var(--rail-w) - 1px); display: flex; gap: 8px;
  padding: 16px 24px; font-size: 12px; line-height: 1.45; color: var(--ink-2);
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

/** A document's page: the file beside its reading, the excerpts quoted, the messages and the proposal. */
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
.state ~ .fields { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px 24px; }
.state ~ .fields + .fields { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--rule); }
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
 * Hoje: the day in words under the title; the two figures, each a sheet that is a link, with a hover and a focus; and
 * two columns, one below 1100 px, of sheets with a head: what waits by kind, the sources and the latest movements.
 */
function home(): string {
  return `
.head .date { margin-top: 4px; color: var(--ink-2); }
.figure-link {
  display: flex; flex-direction: column; gap: 4px; padding: 16px 20px 18px; color: var(--ink); text-decoration: none;
}
.figure-link:hover { border-color: var(--rule-strong); background: color-mix(in srgb, var(--sheet) 70%, var(--sheet-2)); }
.figure-link:focus-visible { border-color: var(--accent); }
.figure-link .label {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 600;
  color: var(--ink-2);
}
.figure-link .label .ic { width: 16px; height: 16px; }
.figures.two .figure-link .figure { display: block; margin: 6px 0 2px; }
.cols { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; align-items: start; margin-top: 24px; }
/* the figures and the quiet lines keep 16 px under them already */
.figures.two + .cols, .line + .cols { margin-top: 8px; }
.sheet.panel { padding: 0; }
.sheet-head {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 16px 24px;
  border-bottom: 1px solid var(--rule);
}
.sheet .sheet-head h2 { margin: 0; font-size: 15px; color: var(--ink); }
.sheet-head a { font-size: 14px; font-weight: 500; text-decoration: none; }
.sheet-head a:hover { text-decoration: underline; }
.lead-line { padding: 16px 24px 12px; font-weight: 500; }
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

/** Below 900 px the rail is a bar at the top and the promise goes to the foot; on a phone, less padding. */
function narrow(): string {
  return `
@media (max-width: 899px) {
  body { padding-left: 0; background: var(--paper); }
  .rail {
    position: sticky; bottom: auto; width: auto; flex-direction: row; align-items: center; gap: 8px;
    padding: 4px 8px 4px 16px; overflow: visible; border-right: 0; border-bottom: 1px solid var(--rule);
  }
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
}
@media (max-width: 600px) {
  .rail { padding: 4px 8px; }
  .product { display: none; }
  .brand { flex: 0 1 auto; min-width: 0; max-width: 30%; }
  nav[aria-label="Principal"] { flex: 1 0 auto; padding: 4px 0; }
  .nav a { gap: 6px; padding: 0 8px; }
  .nav.bottom a { gap: 0; font-size: 0; }
  main { padding: 16px; }
  .promise { padding: 0 16px 16px; }
  .sheet { padding: 16px; }
  .sheet.table { padding: 0; }
  .sheet.table > h2 { padding: 16px 16px 0; }
  .sheet.table > .note { padding: 0 16px 16px; }
  .file { padding: 12px; }
  .period { justify-items: start; }
  .seg a { padding: 0 9px; }
  .dates { justify-content: flex-start; }
  .figures.two { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .head.has-period { grid-template-columns: minmax(0, 1fr); }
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
  .rows a { padding: 8px 16px; }
  .figure-link { padding: 16px; }
  .sheet-head, .lead-line { padding-left: 16px; padding-right: 16px; }
  .kinds li { padding: 0 16px; }
  .kinds li > a { margin: 0 -16px; padding: 0 16px; }
  .sources li > a, .sources li > div, .latest li { padding: 12px 16px; }
  .empty-state { padding: 16px; }
  th:first-child, td:first-child { padding-left: 16px; }
  th:last-child, td:last-child { padding-right: 16px; }
}
`;
}
