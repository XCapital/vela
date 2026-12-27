// Reads only the public Horizon aggregate endpoint. Offline is the default.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import { pathToFileURL } from "node:url";
import "../web/weekly.js";

const { analyze, source } = globalThis.VelaWeekly;
const digest =
  "1c5f2d30999c25a1714ca7cd5e0c2c25fee13867041a944239e4a75c5adc2107";
const project = (records) =>
  records.map(({ timestamp, avg }) => ({ timestamp, avg }));

export function checkArchive(data) {
  const result = analyze(data);
  const bytes = JSON.stringify(project(data.records));
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    digest,
    "Daily timestamp/avg series differs from the pinned Horizon snapshot",
  );
  return result;
}

export async function checkOnline(data, request = fetch) {
  checkArchive(data);
  const res = await request(source, {
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error("Horizon HTTP " + res.status);
  const payload = await res.json();
  assert.equal(payload?._links?.self?.href, source, "Horizon query differs");
  const rows = payload?._embedded?.records;
  assert.ok(
    Array.isArray(rows) && rows.length === data.records.length,
    "Horizon did not return all 182 days",
  );
  for (const [i, row] of project(rows).entries()) {
    assert.deepEqual(
      row,
      data.records[i],
      "Horizon mismatch at day " + (i + 1),
    );
  }
}

async function main(args) {
  if (args.some((arg) => !["--online", "--weeks"].includes(arg)))
    throw new Error(
      "Usage: node network/check-weekly.mjs [--online] [--weeks]",
    );
  const path = new URL("../evidence/weekly.json", import.meta.url);
  const data = JSON.parse(readFileSync(path, "utf8"));
  const r = checkArchive(data);
  console.log(
    "Offline archive matches pinned SHA-256 for 182 UTC daily averages.",
  );
  if (args.includes("--online")) {
    if (process.env.HTTPS_PROXY || process.env.https_proxy)
      http.setGlobalProxyFromEnv?.();
    await checkOnline(data);
    console.log(
      "Online Horizon check matched all 182 timestamps and averages.",
    );
  }
  console.log(
    `XLM/USDC shocks • ${r.start} to ${r.end} • ${r.count} Friday intervals • synthetic VSTK/VUSD terms only`,
  );
  console.log(
    `At premium ${r.premium} and strike ${r.strike}, ${r.misses} unprotected sales and ${r.protectedMisses} protected sales fell below ${r.budget} VUSD.`,
  );
  console.log(
    `If consent stays withdrawn but an outside sale is legal, ${r.revokedMisses}/${r.count} sales net of the premium fall below ${r.budget}.`,
  );
  console.log(
    `Market total ${r.marketTotal.toFixed(2)}, protected ${r.protectedTotal.toFixed(2)}. ` +
      `Gross difference ${r.payout.toFixed(2)} less premiums ${r.premiums.toFixed(2)} = ${r.net.toFixed(2)} VUSD. ` +
      `Sample break-even premium ${r.breakEvenPremium.toFixed(4)}.`,
  );
  console.log(
    `Immediate sale ${r.immediateTotal.toFixed(2)}, partial sale ${r.partialTotal.toFixed(2)}. ` +
      `Put vs. selling today ${(r.protectedTotal - r.immediateTotal).toFixed(2)} VUSD. Put ahead in ${r.beatImmediate} of ${r.count} weeks.`,
  );
  console.log(
    `Friday to Sunday, same seven-day premium. Minimum market sale ${r.weekends.min.toFixed(2)} VUSD. ${r.weekends.misses}/${r.count} shortfalls without the put. ` +
      `Put vs. selling today ${(r.weekends.protectedTotal - r.immediateTotal).toFixed(2)} VUSD, ahead in ${r.weekends.beatImmediate} weeks.`,
  );
  console.table(
    [2, 4, 5, 6, 10, 11].map((premium) => {
      const s = analyze(data, premium);
      return {
        premium,
        floor: s.floor,
        protectedMisses: s.protectedMisses,
        revokedMisses: s.revokedMisses,
        above: s.above,
        below: s.below,
        tied: s.tied,
        holderDelta: s.net.toFixed(2),
        writerNet: s.writerNet.toFixed(2),
      };
    }),
  );
  if (args.includes("--weeks"))
    console.table(
      r.weeks.map((w) => ({
        start: w.start,
        end: w.end,
        startAvg: w.startAvg.toFixed(7),
        endAvg: w.endAvg.toFixed(7),
        sunday: w.sunday.toFixed(2),
        sundayWithPut: w.sundayProtected.toFixed(2),
        market: w.market.toFixed(2),
        protected: w.protected.toFixed(2),
        externalAfterDenial: w.externalSale.toFixed(2),
        exercise: w.exercise,
        holderDelta: w.delta.toFixed(2),
        writerNet: w.writerNet.toFixed(2),
      })),
    );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2);
  main(args).catch((error) => {
    console.error(
      "Weekly check failed.",
      error.message,
      error.cause?.message ?? "",
    );
    if (args.includes("--online")) console.error("Online match unconfirmed.");
    process.exitCode = 1;
  });
}
