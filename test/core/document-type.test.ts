import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { documentTypeOf } from "../../src/core/document-type.ts";

// Signatures and a few invented bytes after them: no document here is real.

const bytes = (...values: readonly number[]) => new Uint8Array(values);
const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const jpegSignature = [0xff, 0xd8, 0xff] as const;
const pdfSignature = [0x25, 0x50, 0x44, 0x46, 0x2d] as const;

describe("accept-file-served-by-content: a document's type is the one its first bytes show", () => {
  it.each([
    ["a PNG", [...pngSignature, 0x00, 0x00, 0x00, 0x0d], "image/png"],
    ["a JPEG", [...jpegSignature, 0xe0, 0x00, 0x10], "image/jpeg"],
    ["a PDF", [...pdfSignature, 0x31, 0x2e, 0x37, 0x0a], "application/pdf"],
    ["a PNG signature alone", [...pngSignature], "image/png"],
    ["a JPEG signature alone", [...jpegSignature], "image/jpeg"],
    ["a PDF signature alone", [...pdfSignature], "application/pdf"],
  ])("knows %s", (_what, content, type) => {
    expect(documentTypeOf(bytes(...content))).toBe(type);
  });

  it.each([
    ["nothing", []],
    ["a GIF", [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]],
    ["text", [0x54, 0x4f, 0x54, 0x41, 0x4c]],
    ["a PNG signature cut short", pngSignature.slice(0, 7)],
    ["a PNG signature with its last byte changed", [...pngSignature.slice(0, 7), 0x0b]],
    ["a PNG signature with its first byte changed", [0x88, ...pngSignature.slice(1)]],
    ["a JPEG signature cut short", jpegSignature.slice(0, 2)],
    ["a JPEG signature with its last byte changed", [0xff, 0xd8, 0xfe]],
    ["a PDF signature cut short", pdfSignature.slice(0, 4)],
    ["a PDF signature with its last byte changed", [0x25, 0x50, 0x44, 0x46, 0x2e]],
    ["a PDF signature one byte in", [0x20, ...pdfSignature]],
  ])("knows no type for %s", (_what, content) => {
    expect(documentTypeOf(bytes(...content))).toBeUndefined();
  });

  it("tells the type by the signature alone, whatever follows it", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (rest) => {
        expect(documentTypeOf(bytes(...pngSignature, ...rest))).toBe("image/png");
        expect(documentTypeOf(bytes(...jpegSignature, ...rest))).toBe("image/jpeg");
        expect(documentTypeOf(bytes(...pdfSignature, ...rest))).toBe("application/pdf");
      }),
    );
  });
});
