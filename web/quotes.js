// Local, deterministic VSTK/VUSD examples. No live feed or exchange orders.
// Units here are whole tokens. The contract handles seven-decimal base units.
(() => {
  "use strict";

  const TTL_MS = 120_000;
  const REFERENCE = 120;
  const terms = new Map([[1, 2], [7, 4], [30, 8]]);
  const strikes = [100, 110, 120, 130, 140];
  const writers = [
    { maker: "Writer C", capacity: 16, markup: 2 },
    { maker: "Writer A", capacity: 10, markup: 0 },
    { maker: "Writer B", capacity: 12, markup: 1 },
  ];

  function requireValue(ok, code) {
    if (!ok) throw Object.assign(new Error(code), { code });
  }

  function fresh(observedAt, now) {
    requireValue(
      Number.isSafeInteger(now) && Number.isSafeInteger(observedAt) &&
      observedAt >= 0 && observedAt <= now &&
      observedAt <= Number.MAX_SAFE_INTEGER - TTL_MS,
      "InvalidTime",
    );
    requireValue(now - observedAt < TTL_MS, "QuoteExpired");
  }

  // Optional clock and market inputs are for testing synthetic scenarios.
  function quote(order = {}, options = {}) {
    const { side = "call", qty = 1, strike = 120, days = 7 } = order;
    requireValue(side === "call" || side === "put", "InvalidSide");
    requireValue(terms.has(days) && strikes.includes(strike), "InvalidTerms");
    requireValue(Number.isInteger(qty) && qty >= 1 && qty <= 10, "InvalidQuantity");

    const {
      now = Date.now(), observedAt = now, spot = REFERENCE, offers = writers,
    } = options;
    fresh(observedAt, now);
    requireValue(Number.isSafeInteger(spot) && spot > 0, "InvalidSpot");
    requireValue(Math.abs(spot - REFERENCE) <= REFERENCE * 0.05, "ReferenceDeviation");
    requireValue(Array.isArray(offers), "InvalidBook");

    const gap = spot - strike;
    const intrinsic = Math.max(0, side === "call" ? gap : -gap);
    const timeValue = Math.max(1, Math.round(terms.get(days) * 2 ** (-Math.abs(gap) / 10)));
    const seen = new Set();
    const asks = [];
    for (const offer of offers) {
      requireValue(offer && typeof offer === "object", "InvalidOffer");
      const { maker, capacity, markup } = offer;
      requireValue(
        typeof maker === "string" && /^Writer [A-Z]$/.test(maker) && !seen.has(maker) &&
        Number.isSafeInteger(capacity) && capacity > 0 &&
        Number.isInteger(markup) && markup >= 0 && markup <= 10,
        "InvalidOffer",
      );
      seen.add(maker);
      if (capacity < qty) continue;
      const unitPremium = intrinsic + timeValue + markup;
      asks.push(Object.freeze({ maker, capacity, unitPremium, premium: unitPremium * qty }));
    }
    requireValue(asks.length > 0, "InsufficientSize");
    asks.sort((a, b) => a.premium - b.premium || a.maker.localeCompare(b.maker, "en"));
    const { maker, unitPremium, premium } = asks[0];
    return Object.freeze({
      side, days, qty, strike, totalStrike: strike * qty, spot,
      maker, unitPremium, premium,
      breakEven: side === "call" ? strike + unitPremium : strike - unitPremium,
      asks: Object.freeze(asks),
      observedAt, validUntil: observedAt + TTL_MS,
    });
  }

  // The UI can reject stale or moved quotes. The on-chain buyer limit
  // is the authority for an actual payment, independent of this check.
  function confirm(previous, options = {}) {
    const { now = Date.now() } = options;
    requireValue(
      previous && Number.isSafeInteger(previous.premium) && previous.premium > 0 &&
      previous.validUntil === previous.observedAt + TTL_MS &&
      previous.strike * previous.qty === previous.totalStrike &&
      previous.unitPremium * previous.qty === previous.premium,
      "InvalidQuote",
    );
    fresh(previous.observedAt, now);
    const next = quote(previous, { ...options, now });
    requireValue(next.premium <= previous.premium && next.maker === previous.maker, "QuoteMoved");
    // A repeat click cannot extend the acceptance window.
    const observedAt = Math.min(previous.observedAt, next.observedAt);
    return Object.freeze({ ...next, observedAt, validUntil: observedAt + TTL_MS });
  }

  globalThis.VelaQuotes = Object.freeze({ quote, confirm, TTL_MS });
})();
