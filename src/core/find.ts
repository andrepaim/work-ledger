import { appearancesIn, identifiersIn, inListOrder, isOwnEntry, nameOf } from "./entries.ts";
import type { Someone } from "./everyone.ts";
import { folded } from "./people.ts";

/** An entry by its displayed name and, when another name matched, that name too. */
export type Named = { readonly entry: Someone; readonly name: string; readonly alias: string | undefined };

/**
 * Finds people by a piece of a name regardless of case and accents. Prefer the name on the page, then the names
 * the sources gave, then a name key the person still holds. A tax number or chat id is never a name.
 */
export function namedLike(entries: readonly Someone[], text: string): readonly Named[] {
  const term = folded(text).trim();
  if (term === "") {
    return [];
  }
  const matches = (name: string) => folded(name).includes(term);
  return inListOrder(entries.filter((entry) => !isOwnEntry(entry))).flatMap((entry): Named[] => {
    const name = nameOf(entry);
    if (name === undefined) {
      return [];
    }
    if (matches(name)) {
      return [{ entry, name, alias: undefined }];
    }
    const alias =
      appearancesIn(entry)
        .flatMap((each) => each.names)
        .find(matches) ?? identifiersIn(entry).find((each) => each.kind === "name" && matches(each.value))?.value;
    return alias === undefined ? [] : [{ entry, name, alias }];
  });
}
