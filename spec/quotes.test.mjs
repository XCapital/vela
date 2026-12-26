import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import "../web/quotes.js";

const { quote, confirm, demoFeeds, TTL_MS } = globalThis.VelaQuotes;
const now = Date.UTC(2026, 11, 25, 16);

test("both reference positions have the Testnet fixture terms", () => {
  for (const side of ["call", "put"]) {
    const q = quote({ side }, { now });
    assert.equal(q.spot, 120);
    assert.equal(q.totalStrike, 120);
    assert.equal(q.premium, 4);
    assert.equal(q.breakEven, side === "call" ? 124 : 116);
    assert.equal(q.qty, 1);
    assert.equal(q.days, 7);
    assert.deepEqual(
      q.asks.map((a) => a.premium),
      [4, 5, 6],
    );
    assert.deepEqual(confirm(q, { now }), q);
    assert.throws(() => (q.premium = 5), TypeError);
    assert.throws(() => (q.asks[0].maker = "Writer D"), TypeError);
  }
});

test("all 300 tickets give a full single-writer fill with exact totals", () => {
  for (const side of ["call", "put"]) {
    for (const days of [1, 7, 30]) {
      for (const qty of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
        let prior;
        for (const strike of [100, 110, 120, 130, 140]) {
          const q = quote({ side, days, qty, strike }, { now });
          assert.equal(q.totalStrike, qty * strike);
          assert.equal(q.premium, qty * q.unitPremium);
          assert.ok(Number.isSafeInteger(q.premium) && q.premium > 0);
          assert.ok(
            q.asks.every((a) => a.capacity >= qty && a.premium >= q.premium),
          );
          assert.equal(q.maker, q.asks[0].maker);
          assert.equal(Math.abs(q.breakEven - strike) * qty, q.premium);
          if (prior) {
            assert.ok(
              side === "call" ? prior >= q.premium : prior <= q.premium,
            );
          }
          prior = q.premium;
        }
      }
    }
  }
});

test("insufficient size never gets split and ties are deterministic", () => {
  const offers = [
    { maker: "Writer Z", capacity: 2, markup: 0 },
    { maker: "Writer D", capacity: 8, markup: 2 },
    { maker: "Writer C", capacity: 9, markup: 2 },
  ];
  const q = quote({ qty: 6 }, { now, offers });
  assert.equal(q.maker, "Writer C");
  assert.equal(q.premium, 36);
  assert.deepEqual(
    q.asks.map((a) => a.maker),
    ["Writer C", "Writer D"],
  );
  assert.throws(() => quote({ qty: 10 }, { now, offers }), {
    code: "InsufficientSize",
  });
  assert.throws(() => quote({}, { offers: [offers[0], offers[0]] }), {
    code: "InvalidOffer",
  });
});

test("stale input, future input and repeated confirmations fail closed", () => {
  const q = quote({}, { now });
  assert.equal(q.validUntil, now + TTL_MS);
  const close = confirm(q, { now: now + TTL_MS - 1 });
  assert.equal(close.validUntil, q.validUntil);
  assert.throws(() => confirm(close, { now: q.validUntil }), {
    code: "QuoteExpired",
  });
  assert.throws(() => quote({}, { now, observedAt: now - TTL_MS }), {
    code: "QuoteExpired",
  });
  assert.throws(() => quote({}, { now, observedAt: now + 1 }), {
    code: "InvalidTime",
  });
  assert.throws(() => confirm(q, { now, observedAt: now - TTL_MS }), {
    code: "QuoteExpired",
  });
});

test("changed price or writer requires a new review, even before expiry", () => {
  const q = quote({ qty: 5 }, { now });
  assert.throws(() => confirm(q, { now, spot: 121 }), { code: "QuoteMoved" });
  const offers = [{ maker: "Writer B", capacity: 20, markup: 0 }];
  assert.throws(() => confirm(q, { now, offers }), { code: "QuoteMoved" });
  assert.throws(() => confirm({ ...q, premium: 200 }, { now }), {
    code: "InvalidQuote",
  });
  assert.throws(() => quote({}, { now, spot: 127 }), {
    code: "ReferenceDeviation",
  });
  assert.throws(() => quote({}, { now, spot: 113 }), {
    code: "ReferenceDeviation",
  });
});

test("malformed prices, sizes, series and writer offers are rejected", () => {
  for (const spot of [null, 0, 0.1, NaN, "120", Infinity]) {
    assert.throws(() => quote({}, { now, spot }), { code: "InvalidSpot" });
  }
  for (const qty of [0, -1, 1.5, 11, "1"]) {
    assert.throws(() => quote({ qty }), { code: "InvalidQuantity" });
  }
  assert.throws(() => quote({ side: "sell" }), { code: "InvalidSide" });
  assert.throws(() => quote({ strike: 121 }), { code: "InvalidTerms" });
  assert.throws(() => quote({ days: 0 }), { code: "InvalidTerms" });
  assert.throws(() => quote({}, { offers: [{}] }), { code: "InvalidOffer" });
});

test("the three simulated readings reproduce every archived ticket", () => {
  const archive = (name) =>
    JSON.parse(
      gunzipSync(
        readFileSync(new URL(`../evidence/${name}.json.gz`, import.meta.url)),
      ),
    );
  const lab = archive("lab"),
    delivery = archive("delivery");
  assert.equal(Object.keys(lab).length, 300);
  assert.equal(Object.keys(delivery).length, 150);
  for (const key of Object.keys(lab)) {
    const [side, qty, totalStrike, premium, days] = key.split("/");
    const order = {
      side,
      qty: Number(qty),
      strike: totalStrike / qty,
      days: Number(days),
    };
    const q = quote(order, { now, feeds: demoFeeds(now) });
    assert.deepEqual(q, quote(order, { now }));
    assert.equal(q.premium, Number(premium));
    assert.equal(q.totalStrike, Number(totalStrike));
    if (side === "put") {
      const reserved = delivery[[q.qty, q.strike, q.days].join("/")];
      assert.equal(reserved.premium, q.premium);
      assert.equal(reserved.strike, q.totalStrike);
    }
  }
});

test("the guard copies its inputs and reports the median independent of source order", () => {
  const feeds = demoFeeds(now);
  assert.deepEqual(
    feeds.map((f) => f.price),
    [119, 120, 121],
  );
  feeds[0].price = 121;
  feeds[1].price = 119; // The rounded mean is 120 but the median is 121.
  const q = quote({}, { now, feeds });
  assert.equal(q.spot, 121);
  assert.equal(q.premium, 5);
  assert.deepEqual(q.guard, {
    synthetic: true,
    feeds,
    count: 3,
    quorum: 2,
    spread: 2,
    maxSpread: 2,
    reference: 120,
    median: 121,
    oldestAt: now,
  });
  assert.deepEqual(quote({}, { now, feeds: feeds.reverse() }), q);
  feeds[0].price = 110;
  assert.equal(q.guard.feeds[2].price, 121);
  assert.throws(() => (q.guard.feeds[0].price = 1), TypeError);
  assert.throws(() => q.guard.feeds.pop(), TypeError);
  assert.throws(() => (q.guard.median = 1), TypeError);
});

test("only distinct known sources with valid prices and timestamps can contribute", () => {
  const [a, b, c] = demoFeeds(now);
  const check = (feeds, code) =>
    assert.throws(() => quote({}, { now, feeds }), { code });
  for (const bad of [
    null,
    {},
    "Demo A",
    { ...a, source: "Demo D" },
    { ...a, source: "demo a" },
  ]) {
    check([b, c, bad], "InvalidFeed");
  }
  check(null, "InvalidFeed");
  check([a, b, { ...a, price: 120 }], "DuplicateFeed");
  check([{ ...a, observedAt: now - TTL_MS }, a, b], "DuplicateFeed");
  for (const price of [
    0,
    -1,
    120.5,
    "120",
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    check([a, b, { ...c, price }], "InvalidSpot");
  }
  for (const observedAt of [-1, "0", now - 0.5, now + 1, NaN, Infinity]) {
    check([a, b, { ...c, observedAt }], "InvalidTime");
  }
  assert.throws(() => demoFeeds(Number.MAX_SAFE_INTEGER), {
    code: "InvalidTime",
  });
  assert.throws(() => quote({}, { now, feeds: [a, b], spot: 120 }), {
    code: "InvalidFeed",
  });
  assert.throws(() => quote({}, { now, feeds: [a, b], observedAt: now }), {
    code: "InvalidFeed",
  });
});

test("two fresh readings suffice, with a half-unit midpoint rounded up", () => {
  const [a, b, c] = demoFeeds(now);
  const stale = { ...a, observedAt: now - TTL_MS };
  const q = quote({}, { now, feeds: [stale, b, c] });
  assert.deepEqual(q.guard.feeds, [b, c]);
  assert.equal(q.guard.count, 2);
  assert.equal(q.spot, 121);
  assert.equal(q.validUntil, now + TTL_MS);
  assert.equal(quote({}, { now, feeds: [a, c] }).spot, 120);
  for (const feeds of [
    [],
    [b],
    [b, stale],
    [b, stale, { ...c, observedAt: now - TTL_MS }],
  ]) {
    assert.throws(() => quote({}, { now, feeds }), { code: "FeedQuorum" });
    assert.throws(() => confirm(q, { now, feeds }), { code: "FeedQuorum" });
  }
});

test("disagreement and absolute deviation block both quote and confirmation", () => {
  const q = quote({}, { now });
  for (const [prices, code] of [
    [[119, 120, 122], "FeedDisagreement"],
    [[118, 121], "FeedDisagreement"],
    [[113, 114, 115], "ReferenceDeviation"],
    [[125, 126, 127], "ReferenceDeviation"],
    [[127, 127, 127], "ReferenceDeviation"],
  ]) {
    const feeds = prices.map((price, i) => ({ ...demoFeeds(now)[i], price }));
    assert.throws(() => quote({}, { now, feeds }), { code });
    assert.throws(() => confirm(q, { now, feeds }), { code });
  }
  for (const spot of [114, 126])
    assert.equal(quote({}, { now, spot }).spot, spot);
});

test("the oldest contributing timestamp limits all later confirmations", () => {
  const feeds = demoFeeds(now);
  feeds[1].observedAt -= 10_000;
  const q = quote({}, { now, feeds });
  assert.equal(q.validUntil, now + TTL_MS - 10_000);
  assert.equal(confirm(q, { now: now + 1 }).validUntil, q.validUntil);
  feeds[2].observedAt = now - TTL_MS + 1;
  const stricter = confirm(q, { now, feeds });
  assert.equal(stricter.validUntil, now + 1);
  assert.throws(() => confirm(stricter, { now: now + 1 }), {
    code: "QuoteExpired",
  });
  assert.throws(
    () => confirm(q, { now: q.validUntil, feeds: demoFeeds(q.validUntil) }),
    { code: "QuoteExpired" },
  );
});

test("even lower premiums and spot changes with unchanged totals require review", () => {
  const offers = [{ maker: "Writer A", capacity: 10, markup: 1 }];
  const higher = quote({}, { now, offers });
  assert.throws(() => confirm(higher, { now }), { code: "QuoteMoved" });
  const q = quote({ side: "put" }, { now });
  assert.equal(quote(q, { now, spot: 121 }).premium, q.premium);
  assert.throws(() => confirm(q, { now, spot: 121 }), { code: "QuoteMoved" });
});
