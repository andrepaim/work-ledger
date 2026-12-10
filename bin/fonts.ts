import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Fonts, fontFaces } from "../src/web/fonts.ts";

// The fonts the application serves, read once when a program starts it, from the packages that ship them. The web
// part reads no file: it is given the bytes.

const packages = {
  "IBM Plex Sans": "@fontsource/ibm-plex-sans",
  "IBM Plex Mono": "@fontsource/ibm-plex-mono",
} as const;

/** The bytes of every font the stylesheet names, each found through its package. */
export function readFonts(): Fonts {
  const read = fontFaces().map(({ name, family }) => {
    const file = import.meta.resolve(`${packages[family]}/files/${name}.woff2`);
    return [name, new Uint8Array(readFileSync(fileURLToPath(file)))] as const;
  });
  return Object.fromEntries(read) as Fonts;
}
