// Historical price shocks only. No trades, live feeds or contract calls.
(() => {
  "use strict";

  const day = 86_400_000;
  const first = Date.UTC(2026, 5, 27);
  const days = 182;
  const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const source =
    "https://horizon.stellar.org/trade_aggregations?base_asset_type=native" +
    "&counter_asset_type=credit_alphanum4&counter_asset_code=USDC" +
    `&counter_asset_issuer=${issuer}&resolution=${day}` +
    `&start_time=${first}&end_time=${first + days * day}` +
    "&limit=200&order=asc";

  function analyze(data, premium = 4) {
    const strike = 120,
      budget = 110;
    if (!Number.isFinite(premium) || premium < 0 || premium > strike)
      throw new RangeError("Premium must be between 0 and 120 VUSD");
    if (
      data?.source !== source ||
      data.issuerSource !== "https://centre.io/.well-known/stellar.toml" ||
      data.retrieved !== "2026-12-26"
    )
      throw new Error("Unexpected Horizon source, issuer or snapshot date");
    if (!Array.isArray(data.records) || data.records.length !== days)
      throw new Error("Expected 182 consecutive UTC days");

    // Validate every day. Emit each week as soon as its ending Friday is known.
    const weeks = [];
    let prior;
    for (const [i, record] of data.records.entries()) {
      const t = first + i * day;
      if (record?.timestamp !== String(t))
        throw new Error("Missing or out-of-order UTC day at index " + i);
      const { avg } = record;
      if (typeof avg !== "string" || !/^(0|[1-9]\d*)\.\d{7}$/.test(avg))
        throw new Error("Invalid daily avg at index " + i);
      // Retain Horizon's seven digits when forming the price ratio.
      const units = Number(avg.replace(".", ""));
      if (!(units > 0) || !Number.isSafeInteger(units * strike))
        throw new Error("Invalid daily avg at index " + i);
      const date = new Date(t);
      if (prior && date.getUTCDay() === 0) {
        // Use the Sunday inside the same week, keeping the seven-day premium.
        prior.sunday = (strike * units) / prior.units;
      }
      if (date.getUTCDay() !== 5) continue;
      const end = date.toISOString().slice(0, 10);
      if (prior) {
        const market = (strike * units) / prior.units;
        const proceeds = Math.max(strike, market) - premium;
        const delta = proceeds - market;
        weeks.push({
          start: prior.date,
          end,
          startAvg: prior.units / 1e7,
          endAvg: units / 1e7,
          sunday: prior.sunday,
          sundayProtected: Math.max(strike, prior.sunday) - premium,
          market,
          // Hypothetical divisible lot. Fund the bill immediately, then sell
          // only the remaining fraction at the end of the example.
          partial: budget + market * ((strike - budget) / strike),
          // Exercise unavailable through expiry, but another lawful sale
          // remains possible. Count the already-paid premium in that case.
          externalSale: market - premium,
          protected: proceeds,
          delta,
          writerNet: -delta,
          exercise: market < strike,
        });
      }
      prior = { date: end, units };
    }

    const count = weeks.length;
    const payout = weeks.reduce(
      (s, w) => s + Math.max(strike - w.market, 0),
      0,
    );
    const premiums = count * premium;
    const net = payout - premiums;
    return {
      count,
      start: weeks[0].start,
      end: weeks.at(-1).end,
      strike,
      budget,
      premium,
      floor: strike - premium,
      weekends: {
        min: Math.min(...weeks.map((w) => w.sunday)),
        misses: weeks.filter((w) => w.sunday < budget).length,
        protectedMisses: weeks.filter((w) => w.sundayProtected < budget).length,
        beatImmediate: weeks.filter((w) => w.sundayProtected > strike).length,
        marketTotal: weeks.reduce((s, w) => s + w.sunday, 0),
        protectedTotal: weeks.reduce((s, w) => s + w.sundayProtected, 0),
      },
      misses: weeks.filter((w) => w.market < budget).length,
      revokedMisses: weeks.filter((w) => w.externalSale < budget).length,
      protectedMisses: weeks.filter((w) => w.protected < budget).length,
      above: weeks.filter((w) => w.delta > 0).length,
      below: weeks.filter((w) => w.delta < 0).length,
      tied: weeks.filter((w) => w.delta === 0).length,
      exercises: weeks.filter((w) => w.exercise).length,
      immediateTotal: count * strike,
      partialTotal: weeks.reduce((s, w) => s + w.partial, 0),
      beatImmediate: weeks.filter((w) => w.protected > strike).length,
      beatPartial: weeks.filter((w) => w.protected > w.partial).length,
      marketTotal: weeks.reduce((s, w) => s + w.market, 0),
      protectedTotal: weeks.reduce((s, w) => s + w.protected, 0),
      payout,
      premiums,
      net,
      writerNet: -net,
      breakEvenPremium: payout / count,
      weeks,
    };
  }

  globalThis.VelaWeekly = Object.freeze({ analyze, source });
})();
