# Quote model and entry checks

Vela uses a synthetic market for a single demo stock token, VSTK. All prices and premiums use a test asset called VUSD. The example uses a fixed reference of 120 VUSD per VSTK. There is no live price feed, executable dealer inventory, or real stock claim. The writer names in the quote model represent simulated offers.

## Reproduce the ticket

Run `node --test spec/quotes.test.mjs` with Node.js. The tests cover all 300 supported combinations of side, term, strike and quantity.

The static page and local app both use `web/quotes.js`. For example, from a browser console in the app, run the following.

```js
const q = VelaQuotes.quote({ side: "put", days: 7, strike: 120, qty: 1 });
VelaQuotes.confirm(q);
```

With those inputs, the three writers ask 4, 5 and 6 VUSD. The cheapest eligible writer quotes 4. A put holder who exercises delivers one VSTK and receives 120 VUSD. After the premium the proceeds are 116 VUSD, before network fees. For the corresponding call, exercise costs 120 VUSD and the total cost including the premium is 124 VUSD.

The break-even value describes the option by itself relative to trading the underlying at the same time. It excludes network fees, the holder's original cost basis and changes in the price of any assets held after exercise.

## How the synthetic asks work

1. Choose a call or put, a term of 1, 7 or 30 days, a strike from 100 through 140 in steps of 10 and a size from 1 through 10 whole VSTK.
2. Start the unit premium at the positive intrinsic value. For a call, use the larger of zero and spot minus strike. For a put, use the larger of zero and strike minus spot.
3. Add a time value. The at-the-money amount is 2, 4 or 8 VUSD for those three terms respectively. Multiply by `2 ** (-abs(spot - strike) / 10)`, round to the nearest whole unit and apply a minimum of 1.
4. Add the writer's unit markup. The three examples use 0, 1 and 2 VUSD with respective size limits of 10, 12 and 16 VSTK. Ignore any writer who cannot cover the full size. Choose the lowest total premium, breaking ties by writer label.
5. Multiply strike and unit premium by quantity separately. The values `totalStrike` and `premium` cover the entire lot. The values `strike`, `unitPremium` and `breakEven` refer to one token.

These illustrative prices make cash flows reproducible. The model omits volatility estimation, dividends, interest, fees and liquidity risk.

## Entry and exercise are independent

The model accepts whole positive spot values within 5% of 120. It rejects future timestamps and inputs aged 120 seconds or more. The optional second argument to `quote` and `confirm` accepts a test clock (`now`), observation time (`observedAt`), spot and synthetic offers. Times are Unix milliseconds.

On confirmation, a higher total premium or different writer requires a fresh review. Rechecking cannot extend the original quote window. This browser check provides feedback only. For a real Soroban interaction, read the full immutable ticket and verify its id, assets, writer, quantity, strike, expiry and side before authorizing the purchase. The buyer's on-chain `max_premium` caps the payment. The market model neither writes nor signs transactions.

The contract locks the delivery leg when the writer posts a ticket. Exercise reads the fixed terms and the ledger time. It does not depend on the quote model. The two-minute quote window only affects entry. A previously purchased ticket retains its own on-chain expiry.

## Design reference

[Roster Finance, Stocklana winning entry](https://hackathons.solana.com/hackathons/stocklana/projects/a3436f56-dc4f-4454-9405-533b48823a52) describes price-limited matching and physical delivery without an oracle at exercise. Vela uses a single fully funded ticket per fill. Its synthetic offers and simplified pricing are independent demo fixtures. The model does not reproduce Roster's live markets, pooled vault or multi-writer fills.
