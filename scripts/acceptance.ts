const CLAIM = /\{#(accept-[a-z0-9-]+)\}/g;
const CITATION = /\baccept-[a-z0-9]+(?:-[a-z0-9]+)*/g;

/**
 * Holds docs/acceptance.md and the tests to each other: every claim is cited by a test, every citation names a claim.
 * Returns one line per problem, none when they agree.
 */
export function checkAcceptance(ledger: string, tests: Readonly<Record<string, string>>): string[] {
  const claims = [...ledger.matchAll(CLAIM)].map((match) => match[1] as string);
  if (claims.length === 0) {
    return ["docs/acceptance.md: no claims found"];
  }
  const known = new Set(claims);
  const cited = new Set<string>();
  const unknown: string[] = [];
  for (const file of Object.keys(tests).sort()) {
    for (const citation of new Set((tests[file] as string).match(CITATION))) {
      cited.add(citation);
      if (!known.has(citation)) {
        unknown.push(`${file}: cites ${citation}, which is not in docs/acceptance.md`);
      }
    }
  }
  const repeated = [...known]
    .map((claim) => ({ claim, uses: claims.filter((other) => other === claim).length }))
    .filter(({ uses }) => uses > 1)
    .map(({ claim, uses }) => `docs/acceptance.md: ${claim} is used by ${uses} claims`);
  const uncited = [...known]
    .filter((claim) => !cited.has(claim))
    .map((claim) => `docs/acceptance.md: no test cites ${claim}`);
  return [...repeated, ...uncited, ...unknown];
}
