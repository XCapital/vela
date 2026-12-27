import "../web/quotes.js";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { gzipSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const run = promisify(execFile),
  data = {};
for (const days of [1, 7, 30])
  for (const strike of [100, 110, 120, 130, 140])
    for (let qty = 1; qty <= 10; qty++) {
      const q = VelaQuotes.quote({ side: "put", days, strike, qty });
      const r = JSON.parse(
        (
          await run(
            "target/debug/vela-check",
            [qty, q.totalStrike, q.premium, days].map(String),
          )
        ).stdout,
      );
      assert.ok(r.repeatClaimRejected && r.repeatExerciseRejected);
      const pending = r.steps.at(-2),
        done = r.steps.at(-1);
      assert.ok(done.afterExpiry);
      assert.equal(r.steps[1].status, "Open");
      assert.deepEqual(r.steps[1].vault, { base: 0, vusd: q.totalStrike });
      assert.deepEqual(r.cancelled, {
        ...r.steps[0],
        action: "cancel",
        status: "Cancelled",
      });
      assert.equal(r.issuerChecks.consentRestored, true);
      assert.deepEqual(r.withdrawn, r.steps[2]);
      assert.deepEqual(pending.vault, { base: qty, vusd: 0 });
      assert.deepEqual(pending.delta.buyer, {
        base: -qty,
        vusd: q.totalStrike - q.premium,
      });
      assert.deepEqual(done.delta.buyer, pending.delta.buyer);
      assert.deepEqual(done.vault, { base: 0, vusd: 0 });
      assert.deepEqual(r.lapsed.delta.buyer, { base: 0, vusd: -q.premium });
      data[[qty, strike, days].join("/")] = r;
    }
writeFileSync(
  "evidence/delivery.json.gz",
  gzipSync(JSON.stringify(data), { level: 9 }),
);
console.log(
  "Verified delivery, lapse and cancellation across",
  Object.keys(data).length,
  "different puts",
);
