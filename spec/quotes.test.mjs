import { test } from "node:test";
import assert from "node:assert/strict";
import "../web/quotes.js";

const { quote, confirm, TTL_MS } = globalThis.VelaQuotes;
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
    assert.deepEqual(q.asks.map(a => a.premium), [4, 5, 6]);
    assert.deepEqual(confirm(q, { now }), q);
    assert.throws(() => q.premium = 5, TypeError);
    assert.throws(() => q.asks[0].maker = "Writer D", TypeError);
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
          assert.ok(q.asks.every(a => a.capacity >= qty && a.premium >= q.premium));
          assert.equal(q.maker, q.asks[0].maker);
          assert.equal(Math.abs(q.breakEven - strike) * qty, q.premium);
          if (prior) {
            assert.ok(side === "call" ? prior >= q.premium : prior <= q.premium);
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
  assert.deepEqual(q.asks.map(a => a.maker), ["Writer C", "Writer D"]);
  assert.throws(() => quote({ qty: 10 }, { now, offers }), { code: "InsufficientSize" });
  assert.throws(() => quote({}, { offers: [offers[0], offers[0]] }), { code: "InvalidOffer" });
});

test("stale input, future input and repeated confirmations fail closed", () => {
  const q = quote({}, { now });
  assert.equal(q.validUntil, now + TTL_MS);
  const close = confirm(q, { now: now + TTL_MS - 1 });
  assert.equal(close.validUntil, q.validUntil);
  assert.throws(() => confirm(close, { now: q.validUntil }), { code: "QuoteExpired" });
  assert.throws(() => quote({}, { now, observedAt: now - TTL_MS }), { code: "QuoteExpired" });
  assert.throws(() => quote({}, { now, observedAt: now + 1 }), { code: "InvalidTime" });
  assert.throws(() => confirm(q, { now, observedAt: now - TTL_MS }), { code: "QuoteExpired" });
});

test("changed price or writer requires a new review, even before expiry", () => {
  const q = quote({ qty: 5 }, { now });
  assert.throws(() => confirm(q, { now, spot: 121 }), { code: "QuoteMoved" });
  const offers = [{ maker: "Writer B", capacity: 20, markup: 0 }];
  assert.throws(() => confirm(q, { now, offers }), { code: "QuoteMoved" });
  assert.throws(() => confirm({ ...q, premium: 200 }, { now }), { code: "InvalidQuote" });
  assert.throws(() => quote({}, { now, spot: 127 }), { code: "ReferenceDeviation" });
  assert.throws(() => quote({}, { now, spot: 113 }), { code: "ReferenceDeviation" });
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
