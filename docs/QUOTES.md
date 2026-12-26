# Quote model and entry checks

The local quote guard applies to new offers and purchases. The [trade consent contract](CONSENT.md) checks a separate administrator decision at purchase and exercise. Quotes never override that decision. The [historical study](WEEKLY.md) is isolated from pricing and settlement.

Vela simulates prices for VSTK in whole units of VUSD. Both assets are test tokens. Three synthetic readings and three simulated writers make each result reproducible. All three readings come from the same local code. They provide no independent market data, authenticated oracle, executable inventory or claim on a stock.

## Reproduce the ticket

Run `node --test spec/quotes.test.mjs` with Node.js. The tests compare the default prices with all 300 stored tickets in `evidence/lab.json.gz` and all 150 reserved-delivery puts in `evidence/delivery.json.gz`.

The static page and local app both use `web/quotes.js`. For example, from a browser console in the app, run the following.

```js
const now = Date.now()
const feeds = VelaQuotes.demoFeeds(now)
const order = { side: "put", days: 7, strike: 120, qty: 1 }
const q = VelaQuotes.quote(order, { now, feeds })
console.table(q.guard.feeds)
VelaQuotes.confirm(q, { now: now + 1000, feeds })
```

With those inputs, the three writers ask 4, 5 and 6 VUSD. The cheapest eligible writer quotes 4. A put holder who exercises delivers one VSTK and receives 120 VUSD. After the premium the proceeds are 116 VUSD, before network fees. For the corresponding call, exercise costs 120 VUSD and the total cost including the premium is 124 VUSD.

The break-even value describes the option by itself relative to trading the underlying at the same time. It excludes network fees, the holder's original cost basis and changes in the price of any assets held after exercise.

## How the price check works

`demoFeeds(now)` returns a new array of `{ source, price, observedAt }` records each time. The only permitted IDs are `Demo A`, `Demo B` and `Demo C`. The fixture sets their prices to 119, 120 and 121 VUSD per VSTK respectively, all observed at `now`. The median is 120 VUSD. Timestamps use Unix milliseconds.

1. Validate every record. An unknown ID or malformed record raises `InvalidFeed`. Each ID can appear only once, even if a duplicate is stale. A repeated ID raises `DuplicateFeed`. Prices must be positive safe integers or the check raises `InvalidSpot`. Times must be nonnegative safe integers, with room for the expiry calculation. A future reading or invalid time raises `InvalidTime`.
2. Discard readings aged 120 seconds or more. At least two distinct fresh readings must remain. An empty array simulates a pause and raises `FeedQuorum`, as does a single fresh reading.
3. Reject the entire quote if the highest and lowest fresh prices differ by more than 2 VUSD (`FeedDisagreement`). Every fresh price must also be within 5% of the fixed 120 VUSD reference, from 114 through 126 inclusive (`ReferenceDeviation`). A single fresh outlier can stop entry.
4. Take the middle price of three. For two readings, use their midpoint rounded to the nearest whole VUSD, rounding halves up. The frozen `q.guard` records the synthetic flag, accepted readings, count, quorum, spread, maximum spread, reference, median and oldest contributing timestamp. The model uses that median as `q.spot`.
5. Set `q.validUntil` to 120 seconds after the oldest contributing reading. Confirmation runs the checks again. It can shorten the original window and can never extend it. At the deadline the quote raises `QuoteExpired`, even if new readings are available.

To try a paused market with the example above, run `VelaQuotes.confirm(q, { now, feeds: [] })`. To test disagreement, change `feeds[2].price` to 122 and call `VelaQuotes.quote(order, { now, feeds })`. Neither operation changes the saved quote.

Omitting `feeds` generates the default fixture. For pricing tests without an explicit array, `spot` sets all three simulated prices to the same value and `observedAt` supplies their shared timestamp. A stale shared timestamp raises `QuoteExpired`. Combining either override with an array raises `InvalidFeed`. Both `quote` and `confirm` also accept simulated writer `offers`. Custom inputs test the model. The recorded executions and local server use the default price and writers.

## How the synthetic asks work

1. Choose a call or put, a term of 1, 7 or 30 days, a strike from 100 through 140 in steps of 10 and a size from 1 through 10 whole VSTK.
2. Start the unit premium at the positive intrinsic value. For a call, use the larger of zero and spot minus strike. For a put, use the larger of zero and strike minus spot.
3. Add a time value. The at-the-money amount is 2, 4 or 8 VUSD for those three terms respectively. Multiply by `2 ** (-abs(spot - strike) / 10)`, round to the nearest whole unit and apply a minimum of 1.
4. Add the writer's unit markup. The three examples use 0, 1 and 2 VUSD with respective size limits of 10, 12 and 16 VSTK. Ignore any writer who cannot cover the full size. Choose the lowest total premium, breaking ties by writer label.
5. Multiply strike and unit premium by quantity separately. The values `totalStrike` and `premium` cover the entire lot. The values `strike`, `unitPremium` and `breakEven` refer to one token.

These illustrative prices make cash flows reproducible. The model omits volatility estimation, dividends, interest, fees and liquidity risk.

## Entry and exercise are independent

Any change in the spot, selected writer or total premium during confirmation raises `QuoteMoved` and requires a fresh review. This includes a lower premium. This browser check provides feedback only. For a real Soroban interaction, read the full immutable ticket and verify its ID, assets, writer, quantity, strike, expiry and side before authorizing the purchase. The buyer's on-chain `max_premium` caps the payment. The market model neither writes nor signs transactions.

The contract locks the delivery leg when the writer posts a ticket. Exercise reads the fixed terms and the ledger time. It does not depend on the quote model. The two-minute quote window only affects entry. A previously purchased ticket retains its own on-chain expiry.

## Design reference

[Roster Finance, Stocklana winning entry](https://hackathons.solana.com/hackathons/stocklana/projects/a3436f56-dc4f-4454-9405-533b48823a52) describes price-limited matching and physical delivery without an oracle at exercise. Vela uses a single fully funded ticket per fill. Its synthetic offers and simplified pricing are independent demo fixtures. The model does not reproduce Roster's live markets, pooled vault or multi-writer fills.
