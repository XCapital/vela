# A floor for one transferable lot

A desk holds a tokenized equity tracker through a weekend. It wants to keep the gain if the price rises but may have to reduce inventory before Monday. It can sell now, leave a limit order or pay for a right to sell later. The third choice matters if the desk needs a **known price for the entire lot** even when the market falls through its limit.

This is a candidate user and a scenario. Vela has no live customer, dealer quotes, issuer agreement or measured frequency of blocked deliveries. VSTK is an invented test asset and VUSD has no dollar redemption right.

## Decisions at 120 VUSD

Consider one token and a seven-day right to sell it for 120. The writer deposits 120 before the holder pays 4. In these examples the holder exercises below 120 and otherwise sells at the scenario price if a market exists. Ignore fees. Each number is the proceeds from the token, including any premium paid.

| Decision on Friday | Sunday at 96 | Sunday at 120 | Sunday at 144 |
|---|---:|---:|---:|
| Sell immediately | 120 | 120 | 120 |
| Hold and sell on Sunday | 96 | 120 | 144 |
| Buy the put and choose the higher sale price | 116 | 116 | 140 |
| Difference vs. holding | +20 | −4 | −4 |

**The 20 is a relative saving.** The holder gives up 1 VSTK. Selling immediately would have produced 4 more in the falling scenario. At 118 it still makes sense to exercise for 120 after paying the sunk premium, although the combined strategy trails an unprotected sale by 2. At 120 or above, allowing the put to lapse costs 4. There is no automatic exercise.

A limit order at 120 needs a buyer and might remain unfilled. A stop order can execute below its trigger. A collateralized loan can provide cash today but leaves debt and price exposure. The put itself creates no debt, maintenance margin or margin liquidation. An issuer redemption, if available, has its own rules and pricing. Vela arranges a secondary sale and cannot accelerate redemption.

## Who writes the put?

Start with an inventory buyer already willing to take the whole lot at an effective cost of 116. The writer locks 120 and collects 4. At 96 the writer is 20 worse off than buying on the market. If the asset goes to zero and the holder delivers, the writer can lose 116 before fees. The writer earns at most 4 and may tie up capital or wait indefinitely for eligibility. A resting bid can be cheaper if the buyer wants discretion. A maker should decline when 4 fails to cover adverse selection, capital usage, custody and issuer risk.

The [Options Industry Council on protective puts](https://www.optionseducation.org/strategies/all-strategies/protective-put-married-put) and [cash-secured puts](https://www.optionseducation.org/strategies/all-strategies/cash-secured-put) describes these incentives in traditional markets. This is evidence for the strategy, not adoption on Stellar.

## Would both sides accept 4?

The potential customer has a reason to value a minimum cash amount. Suppose a desk may have to raise 110 VUSD from one token by Sunday. A sale at 96 leaves a shortfall of 14. Exercising leaves 116 after the premium, a cushion of 6 before fees. Selling on Friday also covers the need and gives up all subsequent upside. A desk without a cash constraint might prefer simply to hold.

For a deliberately simple stress test, suppose the only outcomes are 96 and 144, with a liquid Sunday market. The put adds 24 before premium in the first outcome and zero in the second. Its expected incremental proceeds are 24 times the probability of the drop, less 4. At one chance in six, both sides break even against Sunday market prices before costs. The figure is a threshold in this example. We have no measured probability, volatility estimate or firm quote. The premium is 3.33% of the locked strike for seven days, which can be expensive for routine hedging.

With identical forecasts and no other incentives, fees and capital costs make a trade harder to justify. The most useful interview is with a desk facing a cash constraint and an inventory buyer with a pre-existing acquisition mandate. For a paper pilot, ask each independently for the price they would accept. If the holder cannot cover the ask or the issuer prohibits escrow, walk away. The value of the price floor can exist even if no issuer restriction ever occurs.

## Why Stellar and where to stop

The [2026 Stellar review](https://stellar.org/blog/foundation-news/stellar-2026-year-in-review) describes the JQQQ equity tracker and an ecosystem moving from issuance to use. The [Full Orbit prompts](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/ideas) invite both tokenized asset exits and options with guarded quotes. None of the aggregate RWA statistics estimates demand for this trade. No named asset has been integrated.

Stellar makes a practical distinction between having an account trustline and having issuer authorization. A funded strike cannot solve an ineligible seller or an ineligible vault. [The issuer trial](ISSUER.md) shows which leg stops when a permission changes. [Stellar’s payout guide](https://developers.stellar.org/docs/build/guides/tokens/pay-out-from-a-contract) explains the underlying transfer checks.

An issuer might prohibit an economic sale to a restricted writer even if the contract can receive the token. On-chain transfer permission alone cannot settle that question. A real pilot requires explicit approval covering issuance terms, escrow, both beneficial owners, the option itself, the treatment of later restrictions and eventual release. Exclude closed funds, locked assets and any venue without approved custody and a policy for unresolved claims.

## Smallest useful pilot

1. Ask one issuer and its compliance reviewer to approve a single eligible asset, a limit per ticket, escrow controls, records, storage upkeep and a freeze or recovery process. Stop before taking funds if any approval is absent.
2. Collect independent time-stamped bids from inventory holders and asks from willing acquirers for identical lots and expiries. Compare every firm quote with immediate sale and a resting limit order. Record unfilled requests. Treat an absence of price overlap as a reason to stop.
3. Rehearse on Testnet with consenting operators. For each restriction record whether consideration moved, what remained reserved and time from authorization to delivery. A blocked sender or vault must never lose a token or cause payment. One wrong recipient or one double release ends the trial.
4. Proceed to a security and legal review only if both sides choose the terms voluntarily and the issuer accepts the residual custody risk. Until then all pricing is illustrative.
