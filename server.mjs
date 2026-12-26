import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { render } from "./tools/render.mjs";
import "./web/quotes.js";
const run = promisify(execFile),
  replay = process.argv.includes("--replay");
const port = Number(process.env.PORT || 3000),
  host = process.env.HOST || "127.0.0.1";
let active = 0;
http
  .createServer(async (req, res) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'self' https://soroban-testnet.stellar.org https://horizon.stellar.org; frame-ancestors 'none'; base-uri 'none'",
    );
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    function reply(status, type, body) {
      res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
      res.end(body);
    }
    if (req.method !== "GET") return reply(405, "text/plain", "GET only");
    try {
      const { pathname, searchParams: s } = new URL(
        req.url,
        "http://localhost",
      );
      if (pathname === "/") return reply(200, "text/html", render(replay));
      if (pathname !== "/lab" || replay)
        return reply(404, "text/plain", "Not found");
      if (active >= 5) return reply(429, "text/plain", "Lab busy");
      const { side, qty, strike, days, mode } = Object.fromEntries(s);
      if (
        ![
          "exercise",
          "expire",
          "cancel",
          "transfer",
          "buyback",
          "delivery",
        ].includes(mode)
      )
        return reply(400, "text/plain", "Unknown path");
      let q;
      try {
        q = VelaQuotes.quote({
          side,
          qty: Number(qty),
          strike: Number(strike),
          days: Number(days),
        });
      } catch {
        return reply(400, "text/plain", "Invalid terms");
      }
      active++;
      try {
        if (mode === "delivery" && side !== "put")
          return reply(400, "text/plain", "Puts only");
        const result =
          mode === "delivery"
            ? await run(
                "./target/debug/vela-check",
                [q.qty, q.totalStrike, q.premium, q.days].map(String),
                { timeout: 8000 },
              )
            : await run(
                "./target/debug/vela-lab",
                [q.side, q.qty, q.totalStrike, q.premium, mode, q.days].map(
                  String,
                ),
                { timeout: 8000 },
              );
        reply(
          200,
          "application/json",
          JSON.stringify(JSON.parse(result.stdout)),
        );
      } finally {
        active--;
      }
    } catch (e) {
      console.error(e.message);
      reply(500, "text/plain", "Check build and retry");
    }
  })
  .listen(port, host, () => console.log("Vela on http://" + host + ":" + port));
