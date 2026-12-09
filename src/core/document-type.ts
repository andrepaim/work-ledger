/** The types of document the product reads and shows, told by their first bytes. */
export type DocumentType = "image/png" | "image/jpeg" | "application/pdf";

/**
 * The type of `document` by the signature it starts with, PNG, JPEG or PDF, or nothing for anything else: never by a
 * name or a label, which whoever sent the file chose.
 */
export function documentTypeOf(document: Uint8Array): DocumentType | undefined {
  const signatures: readonly (readonly [DocumentType, readonly number[]])[] = [
    ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
    ["image/jpeg", [0xff, 0xd8, 0xff]],
    ["application/pdf", [0x25, 0x50, 0x44, 0x46, 0x2d]],
  ];
  return signatures.find(([, signature]) => signature.every((byte, index) => document[index] === byte))?.[0];
}
