# An invented receipt

`receipt.png` and `receipt.pdf` show the same receipt, and it is invented: the supplier "Depósito Exemplo Ltda", its
address on "Rua Inventada", the tax number `00.000.000/0000-00`, the date, 14/01/2026 at 09:42, and the purchase,
"Brita 2 m³", four at R$ 120,00, for a total of R$ 480,00 paid by PIX, describe no real business or purchase. The word
INVENTADO is printed across it in red, and again at the foot with "sem valor fiscal". The text is in Portuguese, as a
real receipt's would be. `npm run check:model` sends both to the model and asks for the total, 48000 centavos; the
probe in `src/extraction/probe.ts` holds the same receipt as text.

They were made with the Playwright and the Chromium already on the development machine, by a throwaway script that is
not kept: a small HTML page draws the receipt in a 360-pixel-wide column, in DejaVu Sans Mono, and Chromium renders it
twice, as a screenshot of the receipt's element (`receipt.png`, 416 × 428 pixels, about 32 KB) and with its PDF printer
on one page 420 × 560 CSS pixels in size (`receipt.pdf`, about 26 KB). The PDF holds the text as text, with its fonts,
not only a picture of it. Its metadata names Chromium and Skia as its creator and producer, and the time it was made;
nothing else.
