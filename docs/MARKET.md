# A desk needs 110 VUSD next Friday. Why wait to sell?

**If the bill is all that matters, sell now for 120.** That covers the bill with 10 to spare, costs no premium and removes the risk of losing permission to sell later. A desk might still want a week of exposure to an equity tracker. What would it pay to keep the upside while arranging a buyer for the whole lot?

Consider one VSTK and a [seven-day put](QUOTES.md). The writer commits 120 VUSD up front. The holder pays 4 for the right to sell that token for 120 before expiry. At a market price of 96, an unprotected sale leaves a shortfall of 14. Exercising nets 116, leaving 6 after the bill. At 144, selling on the market instead nets 140, or 20 more than selling today.

| Decision today | Later price of 96 | Later price of 120 | Later price of 144 |
|---|---:|---:|---:|
| Sell immediately | 120 | 120 | 120 |
| Wait and sell on the market | 96 | 120 | 144 |
| Buy the put and take the better sale price, net of premium | 116 | 116 | 140 |
| Writer’s premium less any loss on the acquired token | −20 | +4 | +4 |

These are hypothetical proceeds before fees. The example assumes a market at the stated price, timely action before expiry and permission to complete each sale. The holder must initiate exercise and deliver the token. At 118, exercise still beats selling at 118 because the holder has already paid the premium. The combined strategy trails an unprotected sale by 2.

**What if approval disappears?** If the [admin withdraws consent](CONSENT.md) through expiry, the writer keeps the 4. Even if a separate market sale at 96 remains possible, the holder nets only 92 and misses the bill by 18.

## Who would take the other side?

An inventory buyer willing to own a token at a net cost of 116 might accept 4 today for committing to buy at 120. The writer ties up 120, receives the token only if the holder exercises and could lose 116 if it becomes worthless. A resting bid preserves discretion. For the holder, a limit order may never fill, and a loan leaves both debt and price exposure. The Options Industry Council describes the traditional [holder](https://www.optionseducation.org/strategies/all-strategies/protective-put-married-put) and [writer](https://www.optionseducation.org/strategies/all-strategies/cash-secured-put) strategies.

In a world with just two outcomes, 96 and 144, the put adds 24 before premium only in the first. Both parties break even relative to the later market at a one-in-six chance of 96, ignoring costs. This threshold gives no estimate of the actual probability. Custody costs, adverse selection and funding can make the deal unattractive to the writer.

In [25 modeled weeks](WEEKLY.md) using historical Stellar XLM/USDC changes, three unprotected sales missed the bill. All 25 protected sales covered it, yet the premium left the holder worse off in 13 weeks. At a premium of 4 the writer lost 19.32 VUSD across the sample. At 5 the writer gained 5.68 VUSD. The 25 examples illustrate price sensitivity. The model uses hypothetical premiums and executes no trades.

## What real markets tell us

- [Janus Henderson and Centrifuge](https://centrifuge.io/blog/jqqq-janushenderson-nasdaq) launched JQQQ on Stellar to track the Nasdaq-100. Access is limited to eligible investors and excludes U.S. persons.
- A separate fund pays to hedge that benchmark. On 31 July 2026 [Global X QTR, page 5][holdings] reported two Nasdaq-100 puts and 63 Micro puts at a combined cost of $146,808. Its [quarterly strategy, page 3][strategy] settles in cash at expiry. Vela tests a different transaction, selling a specific lot before expiry.
- [Franklin Templeton’s money fund prospectus, pages 38–39][transfer] permits after-hours transfers between approved wallets. The transfer agent cannot ensure delivery of assets negotiated in return. This distinction matters when a seller needs cash by a deadline.

VSTK and VUSD are test assets with no claim on these products or on dollars. Vela has no live customers, firm quotes, issuer agreement or evidence that JQQQ may enter this vault.

## What would justify a pilot?

1. Ask an issuer to review the option, both beneficial owners, vault custody, pricing rules and treatment of later restrictions. A restricted writer may wait indefinitely. Stop if the issuer cannot approve these terms and a recovery process.
2. Collect independent, time-stamped premium bids from holders and asks from inventory buyers for identical lots and expiries. Include immediate sale and a resting bid in the choice. Record refusals. Stop if prices never overlap.
3. Rehearse on Testnet. Measure failed sales, amounts reserved and time from authorization to delivery. Stop on any payment without the lot, wrong recipient or duplicate release. Real funds would require legal and security review.

[holdings]: https://assets.ctfassets.net/9gigg57dwmx9/funds-documents-qtr-prospectus-regulatory-q3-complete-c5d4d704b5/ec772c814ba54b1fd8c1341006fcc1f6/Q3-Complete-Holdings_QTR.pdf#page=5
[strategy]: https://assets.ctfassets.net/9gigg57dwmx9/funds-documents-qtr-prospectus-regulatory-summary-pro-83f19f7105/52cfc71d9871227ce8e988a83ff32a35/Summary-Prospectus_QTR.pdf#page=3
[transfer]: https://www.sec.gov/Archives/edgar/data/1786958/000165558926000970/c485bpos.htm#x23x2
