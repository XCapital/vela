import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkArchive, checkOnline } from "../network/check-weekly.mjs";
import "../web/weekly.js";

const { analyze } = globalThis.VelaWeekly;
const data = JSON.parse(
  readFileSync(new URL("../evidence/weekly.json", import.meta.url)),
);
const near = (x, y) =>
  assert.ok(Math.abs(x - y) < 1e-9, x + " differs from " + y);

test("all adjacent UTC Fridays reset one lot to 120 without rounding each week", () => {
  const r = checkArchive(data);
  assert.deepEqual([r.start, r.end, r.count], ["2026-07-03", "2026-12-25", 25]);
  assert.deepEqual(
    [r.strike, r.premium, r.budget, r.floor],
    [120, 4, 110, 116],
  );
  assert.deepEqual([r.misses, r.protectedMisses], [3, 0]);
  assert.deepEqual([r.above, r.below, r.tied, r.exercises], [12, 13, 0, 20]);
  assert.deepEqual(
    r.weeks.filter((w) => w.market < 110).map((w) => w.end),
    ["2026-10-09", "2026-11-20", "2026-12-04"],
  );
  for (const [i, w] of r.weeks.entries()) {
    const start = data.records[6 + 7 * i],
      end = data.records[13 + 7 * i];
    assert.equal(Date.parse(w.start), Number(start.timestamp));
    assert.equal(Date.parse(w.end), Number(end.timestamp));
    assert.equal(w.startAvg, Number(start.avg));
    assert.equal(w.endAvg, Number(end.avg));
    near(w.market, (120 * w.endAvg) / w.startAvg);
    near(w.protected, Math.max(w.market, 120) - 4);
    near(w.partial, 110 + w.market / 12);
    near(w.externalSale, w.market - 4);
    const sunday = data.records[8 + 7 * i];
    assert.equal(new Date(Number(sunday.timestamp)).getUTCDay(), 0);
    near(w.sunday, (120 * Number(sunday.avg)) / w.startAvg);
    near(w.sundayProtected, Math.max(w.sunday, 120) - 4);
    assert.ok(w.partial >= 110);
    near(w.delta, w.protected - w.market);
    near(w.writerNet, 4 - Math.max(0, 120 - w.market));
    assert.equal(w.exercise, w.market < 120);
  }
  near(r.marketTotal, 2946.3580614737975);
  near(r.protectedTotal, 2965.6828269164632);
  near(r.weekends.min, 112.7493288965271);
  near(r.weekends.marketTotal, 2996.821549319424);
  near(r.weekends.protectedTotal, 2933.4459941093382);
  assert.deepEqual(
    [r.weekends.misses, r.weekends.protectedMisses, r.weekends.beatImmediate],
    [0, 0, 2],
  );
  near(r.immediateTotal, 3000);
  near(r.partialTotal, 2995.52983845615);
  near(r.protectedTotal - r.immediateTotal, -34.3171730835368);
  assert.deepEqual([r.beatImmediate, r.beatPartial], [4, 4]);
  near(r.payout, 119.3247654426657);
  assert.equal(r.premiums, 100);
  near(r.net, r.protectedTotal - r.marketTotal);
  near(r.net, 19.3247654426657);
  near(r.writerNet, -r.net);
  near(r.breakEvenPremium, 4.77299061770663);
});

test("withheld consent leaves the premium sunk if an outside sale remains possible", () => {
  for (const [premium, count] of [[0, 3], [2, 4], [4, 11], [5, 11], [6, 12], [11, 20]]) {
    const r = analyze(data, premium);
    assert.equal(r.revokedMisses, count);
    assert.equal(r.revokedMisses, r.weeks.filter((w) => w.market < 110 + premium).length);
  }
});

test("a later daily average cannot affect earlier weeks", () => {
  const altered = structuredClone(data);
  altered.records.at(-1).avg = "0.0100000";
  const before = analyze(data).weeks,
    after = analyze(altered).weeks;
  assert.deepEqual(after.slice(0, -1), before.slice(0, -1));
  assert.notEqual(after.at(-1).market, before.at(-1).market);
  assert.equal(after.at(-1).protected, 116);
});

test("the premium is paid every week, including lapses, and reverses the writer result", () => {
  const base = analyze(data);
  for (const [p, above, below, tied, misses] of [
    [0, 20, 0, 5, 0],
    [2, 16, 9, 0, 0],
    [5, 11, 14, 0, 0],
    [6, 11, 14, 0, 0],
    [10, 3, 22, 0, 0],
    [11, 3, 22, 0, 20],
  ]) {
    const r = analyze(data, p);
    assert.deepEqual(
      [r.above, r.below, r.tied, r.protectedMisses],
      [above, below, tied, misses],
    );
    assert.equal(r.premiums, 25 * p);
    assert.equal(r.payout, base.payout);
    assert.equal(r.marketTotal, base.marketTotal);
    assert.equal(r.immediateTotal, 3000);
    assert.equal(r.partialTotal, base.partialTotal);
    near(
      r.weekends.protectedTotal,
      base.weekends.protectedTotal + (4 - p) * 25,
    );
    assert.equal(r.weekends.misses, 0);
    assert.equal(
      r.beatImmediate,
      r.weeks.filter((w) => w.protected > 120).length,
    );
    near(r.writerNet, -r.net);
    near(r.net, base.net + 25 * (4 - p));
    for (const [i, w] of r.weeks.entries()) {
      near(w.delta, base.weeks[i].delta + 4 - p);
      near(w.writerNet, base.weeks[i].writerNet - 4 + p);
    }
  }
  near(analyze(data, base.breakEvenPremium).net, 0);
  assert.ok(analyze(data, 5).writerNet > 0);
  for (const bad of [-1, 121, "4", null, Infinity, NaN])
    assert.throws(() => analyze(data, bad), /Premium/);
});

test("offline verification rejects valid-looking substitutions even on non-Fridays", () => {
  for (const i of [0, 6, 181]) {
    const altered = structuredClone(data);
    altered.records[i].avg = "0.1234567";
    assert.throws(() => checkArchive(altered), /pinned Horizon snapshot/);
  }
  for (const field of ["source", "issuerSource", "retrieved"])
    assert.throws(
      () => checkArchive({ ...data, [field]: "changed" }),
      /Unexpected/,
    );
  const copy = structuredClone(data);
  copy.records[6].timestamp = copy.records[5].timestamp;
  assert.throws(() => analyze(copy), /out-of-order/);
  copy.records.pop();
  assert.throws(() => analyze(copy), /182/);
  for (const bad of [0.2, "0.0000000", "-1.0000000", "0.123", "NaN", "1e-1"]) {
    const altered = structuredClone(data);
    altered.records[0].avg = bad;
    assert.throws(() => analyze(altered), /Invalid daily avg/);
  }
});

test("online comparison rejects a changed day, missing history or a different query", async () => {
  const sample = structuredClone(data.records);
  const self = { href: data.source };
  const mock = async (url, options) => {
    assert.equal(url, data.source);
    assert.equal(options.redirect, "error");
    return Response.json({ _links: { self }, _embedded: { records: sample } });
  };
  await checkOnline(data, mock);
  sample.at(-1).avg = "0.1000000";
  await assert.rejects(checkOnline(data, mock), /mismatch at day 182/);
  sample.pop();
  await assert.rejects(checkOnline(data, mock), /all 182 days/);
  sample.push(data.records.at(-1));
  self.href = data.source.replace("USDC", "FAKE");
  await assert.rejects(checkOnline(data, mock), /query differs/);
  await assert.rejects(
    checkOnline(data, async () => new Response(null, { status: 503 })),
    /Horizon HTTP 503/,
  );
});
