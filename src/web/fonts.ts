// The fonts the application knows, in one place: the stylesheet names each in an `@font-face` rule and the route
// `/letras/<name>.woff2` serves each by the same name. Only the Latin subset, as WOFF2, of the weights the pages use.

/** A font the pages use: the name it is served under, its family and its weight. */
export type FontFace = {
  readonly name: FontName;
  readonly family: "IBM Plex Sans" | "IBM Plex Mono";
  readonly weight: 400 | 500 | 600;
};

/** The name of each font the application knows, as its package names its file, without `.woff2`. */
export type FontName =
  | "ibm-plex-sans-latin-400-normal"
  | "ibm-plex-sans-latin-500-normal"
  | "ibm-plex-sans-latin-600-normal"
  | "ibm-plex-mono-latin-400-normal"
  | "ibm-plex-mono-latin-500-normal";

/** The bytes of each font, as the program that starts the application read them: every one, or none at all. */
export type Fonts = Readonly<Record<FontName, Uint8Array>>;

/** The fonts the pages use: IBM Plex Sans at 400, 500 and 600, and IBM Plex Mono at 400 and 500. */
export function fontFaces(): readonly FontFace[] {
  return [
    { name: "ibm-plex-sans-latin-400-normal", family: "IBM Plex Sans", weight: 400 },
    { name: "ibm-plex-sans-latin-500-normal", family: "IBM Plex Sans", weight: 500 },
    { name: "ibm-plex-sans-latin-600-normal", family: "IBM Plex Sans", weight: 600 },
    { name: "ibm-plex-mono-latin-400-normal", family: "IBM Plex Mono", weight: 400 },
    { name: "ibm-plex-mono-latin-500-normal", family: "IBM Plex Mono", weight: 500 },
  ];
}

/** The address a font is served at. */
export function fontPath(name: FontName): string {
  return `/letras/${name}.woff2`;
}
