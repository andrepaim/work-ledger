import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import type { Store } from "../store/store.ts";
import { type Response, respond } from "./respond.ts";

/** The application while it is serving. */
export type Running = {
  readonly url: string;
  close(): Promise<void>;
};

const plain = "text/plain; charset=utf-8";

/** Sent with every answer: load nothing from elsewhere, keep no copy, and do not hold the connection open. */
const headers = {
  "content-security-policy": "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
  connection: "close",
};

/**
 * Serves the records of `store` as `business` sees them, on the loopback address only. A `port` of 0 takes any free
 * port; `url` says which.
 */
export function serve(store: Store, options: { readonly business: string; readonly port: number }): Promise<Running> {
  const server = createServer((request, response) => {
    const { port } = server.address() as AddressInfo;
    const answer = answerTo(request, port, store, options.business);
    response.writeHead(answer.status, { ...headers, "content-type": answer.type });
    response.end(answer.body);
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
 * Answers only a request addressed to this application by its own name. A page of another site that points a name
 * of its own at this machine is refused before anything is read.
 */
function answerTo(request: IncomingMessage, port: number, store: Store, business: string): Response {
  const { host } = request.headers;
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
    return { status: 403, type: plain, body: "Endereço não permitido." };
  }
  try {
    const { pathname } = new URL(String(request.url), "http://localhost");
    return respond(store.read(), business, { method: String(request.method), path: pathname });
  } catch {
    return { status: 500, type: plain, body: "Erro interno." };
  }
}
