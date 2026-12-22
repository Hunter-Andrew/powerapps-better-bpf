import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { root } from "./load-core.mjs";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const label = (text) => ({ UserLocalizedLabel: { Label: text } });
const options = (list) => ({ value: [{ OptionSet: { Options: list } }] });
const STATUS = options([
  { Value: 1, State: 0, Label: label("Active") },
  { Value: 2, State: 1, Label: label("Inactive") },
  { Value: 302570000, State: 0, Label: label("On Hold") },
  { Value: 302570001, State: 1, Label: label("Completed") },
]);
const STATE = options([{ Value: 0, DefaultStatus: 1, Label: label("Active") }, { Value: 1, DefaultStatus: 2, Label: label("Inactive") }]);

/** Serves the built files and the fake form on this machine only. */
export function serve(port = 0) {
  const server = createServer(async (request, response) => {
    const path = normalize(new URL(request.url, "http://x").pathname);
    if (path.startsWith("/api/data/")) {
      response.setHeader("Content-Type", "application/json");
      return response.end(JSON.stringify(path.includes("StateAttributeMetadata") ? STATE : STATUS));
    }
    if (!/^\/(dev|build|out)\//.test(path)) return response.writeHead(404).end();
    try {
      const body = await readFile(join(root, path));
      response.writeHead(200, { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((done) => server.listen(port, "127.0.0.1", () => done({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}
