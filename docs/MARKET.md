# A desk needs 110 VUSD by Monday. Why wait to sell?

**If the bill is all that matters, sell now for 120.** That covers the bill with 10 to spare, costs no premium and removes the risk of losing permission to sell later. The narrower case is an inventory desk holding a transferable tracker. It reviews exposure weekly and has permission to sell into an approved vault. It wants to retain the whole position through a weekend event, has a fallback for Monday and can pay for a downside limit if the sale stays authorized. Its question on Friday is what it would pay to keep the upside while arranging a buyer for the lot.

Consider one VSTK and a [seven-day put](QUOTES.md). The writer commits 120 VUSD up front. The holder pays 4 for the right to sell that token for 120 before expiry. At a Sunday market price of 96, an unprotected sale leaves a shortfall of 14. Exercising nets 116, leaving 6 after the bill. At 144, selling on the market instead nets 140, or 20 more than selling today.

| Decision today | Later price of 96 | Later price of 120 | Later price of 144 |
|---|---:|---:|---:|
| Sell immediately | 120 | 120 | 120 |
| Sell 11/12 immediately, then sell the rest | 118 | 120 | 122 |
| Wait and sell on the market | 96 | 120 | 144 |
| Buy the put and take the better sale price, net of premium | 116 | 116 | 140 |
| Writer’s premium less any loss on the acquired token | −20 | +4 | +4 |

If the asset is divisible, selling 11/12 immediately raises the 110 and leaves 1/12 exposed to price changes. At 144 that gives 122. The put preserves the full position and leaves 140. A desk that wants only cash has little reason to pay a premium. A restricted fund that forbids sale or vault custody is outside this use case.

These are hypothetical proceeds before fees. The example assumes a market at the stated price, timely action before expiry and permission to complete each sale. The holder must initiate exercise and deliver the token. At 118, exercise still beats selling at 118 because the holder has already paid the premium. The combined strategy trails an unprotected sale by 2.

**What if approval disappears?** If the [admin withdraws consent](CONSENT.md) through expiry, the writer keeps the 4. Even if a separate market sale at 96 remains possible, the holder nets only 92 and misses the bill by 18.

## Who would take the other side?

An inventory buyer willing to own a token at a net cost of 116 might accept 4 today for committing to buy at 120. The writer ties up 120, receives the token only if the holder exercises and could lose 116 if it becomes worthless. A resting bid preserves discretion. For the holder, a limit order may never fill, and a loan leaves both debt and price exposure. The Options Industry Council describes the traditional [holder](https://www.optionseducation.org/strategies/all-strategies/protective-put-married-put) and [writer](https://www.optionseducation.org/strategies/all-strategies/cash-secured-put) strategies.

In a world with just two outcomes, 96 and 144, the put adds 24 before premium only in the first. Both parties break even relative to the later market at a one-in-six chance of 96, ignoring costs. This threshold gives no estimate of the actual probability. Custody costs, adverse selection and funding can make the deal unattractive to the writer.

**The observed weekends did not produce the 96 scenario.** For the same 25 Fridays, a Sunday exit without protection always covered 110. The lowest modeled Sunday sale was 112.75. At a premium of 4, using the put strategy through Sunday cost 66.55 more in total than selling immediately. On 15 November the 112.75 sale would have left only 108.75 after a 4 premium if the issuer had blocked exercise but permitted a separate sale. That would turn zero shortfalls into one. This is a hypothetical refusal applied to a historical price move.

In a separate [25-week study](WEEKLY.md) from Friday to Friday using historical Stellar XLM/USDC changes, three unprotected sales missed the bill. All 25 protected sales covered it, yet the premium left the holder worse off in 13 weeks. At a premium of 4 the writer lost 19.32 VUSD across the sample. At 5 the writer gained 5.68 VUSD. Selling the whole lot immediately beat the put at 4 by 34.32 VUSD across the sample. Even selling 11/12 up front beat it by 29.85. The 25 examples illustrate price sensitivity. The model uses hypothetical premiums and executes no trades.

**Where did keeping the lot help?** The strongest full week was 14–21 August. The 120 lot rose to 144.54 in the model. The desk let the put lapse and sold for 140.54 net versus 122.04 after a partial Friday sale or 120 for an immediate full sale. Waiting without protection returned all 144.54. The desk paid for the choice to sell at the strike in a falling market. Select 14–21 August in the [market study](http://127.0.0.1:3000/#history) to check the trade.

**How much room is there to agree?** In these 25 examples, an unhedged writer would have needed 4.7730 per week on average to break even before costs. At 5 the writer has only 0.23 per lot left for funding, custody and delivery risk. A desk accepting 5 keeps a conditional floor of 115. The premium could be at most 10 before that floor drops below the 110 bill, even with no fees. This is a budget constraint. The desk might prefer an immediate or partial sale at any positive premium.

**Would funding erase the writer’s gain?** Assume a 10% simple annual cost of funds on the full strike for seven days, with no offsetting interest. The cost is `120 × 0.10 × 7 / 365 = 0.2301` per lot. That exceeds the unrounded 0.2270 average gain at a premium of 5. Across 25 lots the writer loses 0.08 VUSD after this single cost, before any custody delay. The rate is a sensitivity assumption. The [market study](WEEKLY.md) and slides report results before costs.

**If the issuer refuses**, the pre-funded cash cannot buy permission. With the 4 premium sunk, a separate sale at the weekly benchmark would miss 110 in 11 of 25 examples if such a sale remained legal. A desk with a hard deadline needs a fallback. The economic case depends on an issuer that will explain which events block this sale and which merely delay receipt.

## What real markets tell us

- [Janus Henderson and Centrifuge](https://centrifuge.io/blog/jqqq-janushenderson-nasdaq) launched JQQQ on Stellar to track the Nasdaq-100. Access is limited to eligible investors and excludes U.S. persons.
- A separate fund pays to hedge that benchmark. On 31 July 2026 [Global X QTR, page 5][holdings] reported two Nasdaq-100 puts and 63 Micro puts at a combined cost of $146,808. Its [quarterly strategy, page 3][strategy] settles in cash at expiry. Vela tests a different transaction, selling a specific lot before expiry.
- On the writer side, [WisdomTree’s WTPI, 31 August 2026, page 226][writer] reported two open series of SPY FLEX puts written. That is 3,491 plus 3,522 contracts. Premiums received totaled $13,800,894 and unrealized depreciation was $2,968,544. The fund also held Treasury bills. The premium alone cannot establish profitability. These exchange-traded positions involve a different index, term and clearing arrangement from either QTR or Vela.
- [Franklin Templeton’s money fund prospectus, pages 38–39][transfer] permits after-hours transfers between approved wallets. The transfer agent cannot ensure delivery of assets negotiated in return. This distinction matters when a seller needs cash by a deadline.

VSTK and VUSD are test assets with no claim on these products or on dollars. Vela has no live customers, firm quotes, issuer agreement or evidence that JQQQ may enter this vault.

## What would justify a pilot?

1. Ask an issuer to review the option, both beneficial owners, vault custody, pricing rules and treatment of later restrictions. A restricted writer may wait indefinitely. Stop if the issuer cannot approve these terms and a recovery process.
2. Ask inventory desks to choose between an immediate sale, partial sale, waiting or buying a put. Holders state the most they would pay for a seven-day, 120-strike lot. Separately ask writers for their lowest binding premium and for a resting bid. Give both the same restrictions, funding cost and recovery delay. Record refusals and timestamps. Stop if the bid and ask never overlap after costs or if everyone chooses the simpler sale. A price of 5 is a question for the pilot, not an offer.
3. Rehearse on Testnet. Measure failed sales, amounts reserved and time from authorization to delivery. Stop on any payment without the lot, wrong recipient or duplicate release. Real funds would require legal and security review.

[writer]: https://www.sec.gov/Archives/edgar/data/1350487/000121465926013880/wtt83126ncsr.htm#T134
[holdings]: https://assets.ctfassets.net/9gigg57dwmx9/funds-documents-qtr-prospectus-regulatory-q3-complete-c5d4d704b5/ec772c814ba54b1fd8c1341006fcc1f6/Q3-Complete-Holdings_QTR.pdf#page=5
[strategy]: https://assets.ctfassets.net/9gigg57dwmx9/funds-documents-qtr-prospectus-regulatory-summary-pro-83f19f7105/52cfc71d9871227ce8e988a83ff32a35/Summary-Prospectus_QTR.pdf#page=3
[transfer]: https://www.sec.gov/Archives/edgar/data/1786958/000165558926000970/c485bpos.htm#x23x2
