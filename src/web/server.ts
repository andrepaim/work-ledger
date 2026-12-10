import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { dayIn, jobTimeZone } from "../core/days.ts";
import { refused } from "../core/outcome.ts";
import type { Store } from "../store/store.ts";
import type { Fonts } from "./fonts.ts";
import { type FileReader, type Response, respond } from "./respond.ts";

/** The application while it is serving. */
export type Running = {
  readonly url: string;
  close(): Promise<void>;
};

/**
 * What `serve` serves: the business whose view a job's summary shows, when one is named; the port; how to read a kept
 * file by its hash, without which no file is found; the fonts, read once by the program that starts it, without
 * which no font is found and the pages show the fonts of the system; and the clock, read once for each request, by
 * default the machine's.
 */
export type ServeOptions = {
  readonly business?: string | undefined;
  readonly port: number;
  readonly file?: FileReader;
  readonly fonts?: Fonts;
  readonly now?: () => Date;
};

const plain = "text/plain; charset=utf-8";

/**
 * Serves the records of `store` as `options.business` sees them, and the kept files `options.file` reads, on the
 * loopback address only. A `port` of 0 takes any free port; `url` says which.
 */
export function serve(store: Store, options: ServeOptions): Promise<Running> {
  const server = createServer((request, response) => {
    const { port } = server.address() as AddressInfo;
    void answerTo(request, port, store, options).then((answer) => {
      response.writeHead(answer.status, headersOf(answer));
      response.end(answer.body);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}/`,
        close: () => new Promise((closed) => server.close(() => closed())),
      });
    });
  });
}

/**
 * The headers of an answer. Every one tells the browser not to guess its type or send a referrer, and closes the
 * connection; none but a font may be kept, and a font, which never changes under its name, for a day. A page or another
 * text may load nothing but the application's own stylesheet, fonts and images, and its PDF in a frame, and may send a
 * form only to the application, as the money page sends the days of its period. A kept file is a PNG, a JPEG or a
 * PDF, which runs no script of the page, and carries no content security policy: one that sandboxes it keeps Chrome
 * from showing a PDF at all.
 */
function headersOf(answer: Response): Readonly<Record<string, string>> {
  const always = {
    "content-type": answer.type,
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cache-control": answer.type === "font/woff2" ? "max-age=86400" : "no-store",
    connection: "close",
  };
  return typeof answer.body === "string"
    ? {
        ...always,
        "content-security-policy":
          "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; frame-src 'self'; " +
          "base-uri 'none'; form-action 'self'",
      }
    : always;
}

/**
 * Answers only a request addressed to this application by its own name. A page of another site that points a name
 * of its own at this machine is refused before anything is read.
 */
async function answerTo(
  request: IncomingMessage,
  port: number,
  store: Store,
  options: ServeOptions,
): Promise<Response> {
  const { host } = request.headers;
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
    return { status: 403, type: plain, body: "Endereço não permitido." };
  }
  try {
    const { pathname, search } = new URL(String(request.url), "http://localhost");
    const now = options.now ?? (() => new Date());
    const view = {
      business: options.business,
      file: options.file ?? (async () => refused(undefined)),
      fonts: options.fonts,
      today: dayIn(now().toISOString(), jobTimeZone),
    };
    return await respond(store.read(), view, { method: String(request.method), path: pathname, query: search });
  } catch {
    return { status: 500, type: plain, body: "Erro interno." };
  }
}
