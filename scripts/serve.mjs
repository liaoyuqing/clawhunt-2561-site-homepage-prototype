import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app");
const PORT = Number(process.env.PORT || 4912);
const HOST = process.env.HOST || "127.0.0.1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".md": "text/markdown; charset=utf-8"
};

function send(res, status, body, type) {
  res.writeHead(status, {
    "Content-Type": type || "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://example.invalid").pathname);
  } catch (error) {
    send(res, 400, "Bad Request");
    return;
  }
  if (pathname === "/") pathname = "/index.html";
  const filePath = path.resolve(APP_ROOT, "." + pathname);
  if (!filePath.startsWith(APP_ROOT + path.sep)) {
    send(res, 403, "Forbidden");
    return;
  }
  fs.readFile(filePath, (error, data) => {
    if (error) {
      send(res, 404, "Not Found");
      return;
    }
    send(res, 200, data, MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream");
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[serve] port ${PORT} -> ${APP_ROOT}`);
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`[serve] port ${PORT} is in use; set PORT or reuse the running server.`);
  } else {
    console.error("[serve]", error);
  }
  process.exit(1);
});