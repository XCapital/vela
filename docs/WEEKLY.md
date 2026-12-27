# Would a weekly sale cover a 110 VUSD bill?

**Three of 25 unprotected sales fell short. With a 120 strike and a 4 VUSD premium, all 25 covered the bill.** The protection still cost the holder money relative to selling at the market benchmark in 13 weeks. It helped in 12, with no ties. Across 25 separate one-token examples, the holder gained 19.32 VUSD relative to the benchmark and the writer lost 19.32 VUSD.

These are hypothetical outcomes. Historical XLM/USDC changes on Stellar supply the size of each price shock. VSTK and VUSD are fictional test assets. XLM is a different asset from VSTK. This sample offers no estimate of equity volatility, customer demand, option prices or future performance.

## What moved the result?

Each Friday starts a new example with one VSTK worth 120 VUSD. The 110 VUSD bill is an illustrative spending requirement. An exact 110 counts as covered. The [seven-day demo put](QUOTES.md) costs 4 VUSD in every example, including the five when it expires unused. This gives a modeled minimum of 116 VUSD before fees.

| Week in 2026, UTC | Market benchmark | Protected sale after premium | Holder difference | Writer result |
|---|---:|---:|---:|---:|
| 2–9 Oct | 106.04 | 116.00 | +9.96 | −9.96 |
| 13–20 Nov | 106.39 | 116.00 | +9.61 | −9.61 |
| 27 Nov–4 Dec | 103.04 | 116.00 | +12.96 | −12.96 |
| **All 25 weeks** | **2,946.36** | **2,965.68** | **+19.32** | **−19.32** |

The three dated rows show every shortfall. In the worst week, the Friday averages were 0.1271991 and 0.1092239 USDC per XLM. Scaling the change to 120 gives `120 × 0.1092239 / 0.1271991 = 103.04` VUSD rounded. A smaller decline can leave the holder worse off even with exercise. On 10–17 July the benchmark was 116.45 and the protected sale returned 116.00.

## Would selling now have been better?

Yes, in total at the assumed premium of 4. This separate Friday-to-Friday comparison uses all 25 lots. The weekend example in the demo illustrates a different decision inside a seven-day term.

| Holder’s choice | Total VUSD | Weeks below 110 | Exposure retained after Friday |
|---|---:|---:|---|
| Sell immediately | 3,000.00 | 0 | None |
| Sell enough to raise 110 now | 2,995.53 | 0 | 1/12 of the lot |
| Wait for the next Friday | 2,946.36 | 3 | Whole lot |
| Keep the lot with a put at 4 | 2,965.68 | 0 | Whole lot with conditional downside protection |

Selling 11/12 of a divisible token at 120 raises 110. Selling the remaining 1/12 at M makes total proceeds `110 + M / 12`. This assumes fractional sale is available, no interest on cash and no fees. The protected strategy beat an immediate sale in only 4 weeks. It trailed the immediate sale by 34.32 and the partial sale by 29.85 in total. The benefit for an inventory desk is keeping all the upside beyond the premium, subject to permission to sell. For a fixed payment with no flexibility, selling today removes the risk of losing authorization.

## Did the weekend example occur?

No. Using each of the same 25 opening Fridays and the Sunday two days later, the lowest modeled price was 112.75 VUSD on 15 November. No unprotected Sunday sale fell below the 110 budget. The 96 in the presentation is a hypothetical early exercise stress, outside this sample of Sunday changes.

The CLI reports each Sunday benchmark S as `120 × Sunday average / starting Friday average`. With the same seven-day premium of 4, a desk exiting early receives `max(120, S) − 4` in this model. It discards any remaining option value if unused. Sunday totals were 2,996.82 VUSD without protection and 2,933.45 with it. Protection beat a sale at the opening price in just 2 weeks and trailed it by 66.55 overall. This sensitivity check uses a fixed Sunday decision time, with no search for the best exit day.

## What if consent never returns?

Keep the same 25 weeks and pay 4 at purchase. Now assume the issuer withdraws consent for **this ticket** before exercise and never restores it in time. If a separate sale at the Friday benchmark M is still permitted, the desk receives `M − 4` after premium. **11 of 25** such sales fall below 110, versus 3 without buying protection and 0 with timely authorized exercise. This is a stress test of a policy decision. There were no observed revocations in the price data. If all transfers are frozen, this fallback is unavailable.

The [calculator](../web/weekly.js) and `node network/check-weekly.mjs --weeks` show how these counts change with premium. The [Testnet refusal](CONSENT.md) proves that a withdrawal can stop execution. The separate [local expiry test](../delivery-tests/src/consent.rs) checks what happens if approval never returns.

## How much does the premium matter?

Each extra 1 VUSD of premium moves 25 VUSD from the holder to the writer across this sample. Gross exercise value totaled 119.32 VUSD across 20 weeks. The default premiums totaled 100 VUSD across 25. At 5 per week the holder still met the budget every time, but the writer came out ahead.

| Weekly premium | Floor | Protected shortfalls | Above market | Below market | Holder difference | Writer result |
|---:|---:|---:|---:|---:|---:|---:|
| 2 | 118 | 0 | 16 | 9 | +69.32 | −69.32 |
| **4** | **116** | **0** | **12** | **13** | **+19.32** | **−19.32** |
| 5 | 115 | 0 | 11 | 14 | −5.68 | +5.68 |
| 6 | 114 | 0 | 11 | 14 | −30.68 | +30.68 |
| 10 | 110 | 0 | 3 | 22 | −130.68 | +130.68 |
| 11 | 109 | 20 | 3 | 22 | −155.68 | +155.68 |

The premium that would have balanced the aggregate difference was 4.7730 VUSD per week. This number uses the entire sample and enters no weekly calculation. The table varies one assumption at a time. None of these premiums represents an observed offer.

## Reproduce the calculation

Run with Node.js 24 from the repository root. No package install or wallet is needed.

```sh
node network/check-weekly.mjs --weeks
node network/check-weekly.mjs --online
node --test spec/weekly.test.mjs
```

The first command checks the archived data and prints all intervals. The second also requests the same public Horizon query over HTTPS. It exits unsuccessfully on an unavailable endpoint, truncated history, altered query or any changed timestamp or average. The [tests](../spec/weekly.test.mjs) include altered local and remote samples and a change to the last Friday that leaves every earlier result intact.

[Browser and Node code](../web/weekly.js) use `VelaWeekly.analyze(data, premium = 4)` with the parsed [daily archive](../evidence/weekly.json). The calculation follows these steps.

1. Require all 182 consecutive UTC days in order. Take every Friday from 3 July through 25 December 2026. Pair adjacent Fridays for 25 seven-day intervals. They share only a boundary. The first six days precede the first Friday.
2. Use each daily average only after its UTC day finishes. Set the start value to 120 every time. For start and end averages A and B, the market benchmark M is `120 × B / A`. No later price, forecast or sample statistic sets the terms or selects weeks.
3. For an assumed premium P, model proceeds as `max(120, M) − P`. An end value below 120 represents exercise. Otherwise the put lapses. The holder's difference is `max(120 − M, 0) − P`. The writer receives P and, on exercise, pays 120 for a token valued at M. This gives the opposite difference. Vela uses physical delivery. The formula expresses its economic value.
4. Count weeks below 110 on each path and compare the two proceeds for each week. Sum unrounded values, then round the display to two decimals. Totals describe 25 separate lots with no compounding.

## Source and limits

On 26 December 2026 we retrieved [Stellar public network trade aggregates](https://horizon.stellar.org/trade_aggregations?base_asset_type=native&counter_asset_type=credit_alphanum4&counter_asset_code=USDC&counter_asset_issuer=GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&resolution=86400000&start_time=1782518400000&end_time=1798243200000&limit=200&order=asc). The base is native XLM. The counter is USDC issued by `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`, as listed in [Centre's Stellar metadata](https://centre.io/.well-known/stellar.toml).

The query covers 27 June through 25 December inclusive, with an exclusive upper boundary at 00:00 UTC on 26 December. Resolution is 86,400,000 milliseconds. The archive keeps only each record's original `timestamp` and `avg` strings, in ascending order. The timestamp marks the beginning of the UTC day. The average is USDC per XLM, weighted by XLM volume and reported to seven decimal places.

The [offline check](../network/check-weekly.mjs) pins SHA-256 `1c5f2d30999c25a1714ca7cd5e0c2c25fee13867041a944239e4a75c5adc2107` over the UTF-8 bytes of `JSON.stringify(records.map(({ timestamp, avg }) => ({ timestamp, avg })))`. This detects edits against the saved reference. Online verification compares those same fields with Horizon. Both checks rely on the same data provider.

A completed daily average cannot be traded retroactively. The test only measures the effect of observed percentage changes. It assumes timely exercise, permitted delivery and immediate valuation of the writer's received token. Actual exercise must occur before expiry. Transfer restrictions, delays, spreads, fees, financing, collateral costs and liquidity can change outcomes. The calculation submits no orders or transactions, supplies no contract oracle and makes no claim that any counterparty would accept these terms.
