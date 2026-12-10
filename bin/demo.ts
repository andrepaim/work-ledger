import { demoBusiness, friday } from "../src/demo/friday.ts";
import { openStore } from "../src/store/store.ts";
import { serve } from "../src/web/server.ts";
import { readFonts } from "./fonts.ts";

// Shows the invented Friday in the browser. The data lives in memory and is gone when this stops.
// Usage: node bin/demo.ts [port]

const port = Number(process.argv[2] ?? 4320);
const store = openStore(":memory:");
store.change(() => ({ ok: true, value: friday }));
const running = await serve(store, { business: demoBusiness, port, fonts: readFonts() });
console.log(`work-ledger demonstration with invented data: ${running.url}`);
console.log("Press Ctrl+C to stop.");
