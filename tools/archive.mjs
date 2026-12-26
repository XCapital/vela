// Recompute every supported position path against the compiled contract.
// Keep files small by storing the write and purchase prefixes once.
import "../web/quotes.js";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { gzipSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const run = promisify(execFile),
  paths = ["exercise", "expire", "cancel", "transfer", "buyback"];
let tasks = [];
for (const side of ["call", "put"])
  for (const days of [1, 7, 30])
    for (const strike of [100, 110, 120, 130, 140])
      for (let qty = 1; qty <= 10; qty++) {
        const q = VelaQuotes.quote({ side, days, strike, qty });
        tasks.push([side, qty, q.totalStrike, q.premium, days]);
      }
const data = {};
async function worker() {
  for (;;) {
    const args = tasks.shift();
    if (!args) return;
    const [side, qty, total, premium, days] = args;
    const item = {};
    for (const mode of paths) {
      const result = JSON.parse(
        (
          await run(
            "target/debug/vela-lab",
            [side, qty, total, premium, mode, days].map(String),
          )
        ).stdout,
      );
      const { steps } = result;
      if (!item.initial) item.initial = steps.slice(0, 3);
      const n = mode === "cancel" ? 2 : 3;
      assert.deepEqual(steps.slice(0, n), item.initial.slice(0, n));
      const last = steps.at(-1);
      assert.deepEqual(last.vault, { base: 0, vusd: 0 });
      if (mode === "exercise")
        assert.deepEqual(last.delta.buyer, {
          base: side === "put" ? -qty : qty,
          vusd: (side === "put" ? total : -total) - premium,
        });
      item[mode] = steps.slice(n);
    }
    data[args.join("/")] = item;
  }
}
await Promise.all([worker(), worker(), worker()]);
const stable = Object.fromEntries(
  Object.keys(data)
    .sort()
    .map((k) => [k, data[k]]),
);
writeFileSync(
  "evidence/lab.json.gz",
  gzipSync(JSON.stringify(stable), { level: 9 }),
);
console.log(
  "Replayed and verified",
  Object.keys(data).length * paths.length,
  "paths.",
);
