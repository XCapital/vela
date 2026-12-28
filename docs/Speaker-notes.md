# Vela speaker notes

## 1. Vela

The token falls to 96. With issuer approval, a trading desk can sell for 120 and keep 116 after the premium while the buyer waits for the token. The issuer can also stop this sale.

On Stellar Testnet, we tested both decisions on the same put. The price drop is hypothetical. VSTK and VUSD are fictional test assets. The desk has backup cash for a Monday payment of 110 and wants to keep the entire position through a weekend event.

### Sources

- [Full Orbit challenge prompts](COMPARISON.md#which-problem-does-each-project-solve)
- [Vela’s proposed use case](MARKET.md)
- [Testnet experiment](CONSENT.md)

## 2. Why lock in a sale price before the weekend?

This weekend price drop is hypothetical. Selling on Friday would cover the 110 VUSD bill but give up the weekend’s gains. At Sunday’s price of 96 the desk would be 14 short.

The desk exercises the seven-day put on Sunday with the issuer’s consent. The 120 sale leaves 116 VUSD after Friday’s 4 premium and 6 after the bill. At 144, selling on the market instead would leave 140 after the premium. Both examples exclude fees.

Friday and Sunday illustrate the selling decision. The local Rust test advances a virtual clock to one second before expiry. The separate Stellar Testnet run spans 115 seconds from funding to expiry. Neither test relies on an actual weekend or a market price at exercise.

### Sources

- [Local clock and exercise](../delivery-tests/src/bin/vela-check.rs#L89-L92)
- [Separate Testnet timestamps](CONSENT.md#ticket-1-in-ledger-order)
- [Vela’s weekend example](MARKET.md)
- [Demo quote and seven-day term](QUOTES.md)
- [Options Industry Council on protective puts](https://www.optionseducation.org/strategies/all-strategies/protective-put-married-put)

## 3. Why pay 4 VUSD to keep the whole token?

If all the desk needs is 110, it can sell eleven twelfths of a divisible token on Friday and keep the last twelfth. That strategy leaves 110 + 96/12 = 118 if the token falls, or 110 + 144/12 = 122 if it rises. With the put, the respective totals are 116 and 140. The desk pays to keep exposure to the full lot.

The desk buys the put. The writer sells it and must be willing to own the token. The writer sets aside the entire strike before the desk spends anything.

At 96, the writer pays 120 for an asset worth 96 and keeps the 4 premium. That leaves a loss of 20. If the token becomes worthless, the loss can reach 116 before fees.

Roster Finance inspired the trade. Stellar already supports deferred collection. Our question is whether a single approval can block this sale while a separate permission delays only delivery.

### Sources

- [Holder and writer economics](MARKET.md)
- [Vela’s comparisons and attribution](COMPARISON.md)
- [Options Industry Council on cash-secured puts](https://www.optionseducation.org/strategies/all-strategies/cash-secured-put)
- [Stellar guidance on later collection](COMPARISON.md#what-changes-the-result-on-stellar-testnet)

## 4. Can the desk sell if the writer can’t take delivery?

Imagine an issuer that has approved both parties, but temporarily prevents a wallet from receiving tokens during a review. The issuer might separately approve custody for that buyer, or prohibit the entire sale. This is a policy scenario to test with an issuer. No live issuer has authorized it.

Follow ticket 1 on one Stellar Testnet contract. The issuer served as VSTK’s administrator. Vela checks the current administrator’s approval of the parties and terms at purchase and again at exercise. We shortened the seven-day example for Testnet. The writer funded the put 115 seconds before expiry.

The issuer first stopped the writer from receiving VSTK. The desk and the vault could still transfer it. Then the issuer withdrew permission for this particular sale.

If that refusal lasts until expiry, the writer can reclaim the strike. A separate sale at 96, if permitted, would leave the desk just 92 after the premium.

### Sources

- [Issuer permissions and ticket terms](CONSENT.md)
- [Consent checks](../delivery/src/consent.rs#L26-L103)
- [Contract deployment CDWN5DBJW5JF764U5H5DUZ33TS5CI6QD7Z6E2JZD2Q3GIMJCZBZCK6CL](https://horizon-testnet.stellar.org/transactions/691c323c667a37a86aada5f369b060e6793e00de7802e989835c592647dcb724)
- [Writer funds 120 VUSD](https://horizon-testnet.stellar.org/transactions/06279abd39ddaff4e23287fae5a6d273d64811bceaa59417c7fb5a163bc7bdcc)
- [Issuer approves ticket 1](https://horizon-testnet.stellar.org/transactions/d48b501ec52ddc08f1a56eda57c78032fdca33a1386db35874956b1804e98236)
- [Desk pays 4 VUSD](https://horizon-testnet.stellar.org/transactions/0b89833ad95b84dc20d8133f2dd6ff48e4ecee7f0fa6eabd270f01a54af51c8f)
- [Issuer restricts the writer](https://horizon-testnet.stellar.org/transactions/b756d0d8c49bbeae1c42a9c6e8ba9d94d35c125f6925604776a58b4d85458d14)
- [Issuer withdraws trade consent](https://horizon-testnet.stellar.org/transactions/d50931972aca7dbc8100fa43688f5f77ff5c5c6572e4860738a4c570bcfb0958)

## 5. Vela paid the desk 10 seconds after the refusal

Open the ledger numbers to compare signed transactions. At 15:40:05 UTC the sale failed. The desk kept its token, the contract retained 120 VUSD and the network charged 14,689 stroops in test XLM. The RPC diagnostic identifies ConsentRequired, error 12.

Five seconds later the issuer approved the same ticket again. At 15:40:15 the vault received 1 VSTK and paid the desk 120 VUSD in one transaction. The writer still lacked permission to receive VSTK.

Exercise closed at 15:41:35. A read five seconds later showed one token still due. The issuer restored receipt at 15:41:45, and the desk triggered delivery five seconds later. Only the original writer could receive the token.

### Sources

- [Ledger chronology and limits of the diagnostics](CONSENT.md)
- [Recorded balances, decisions and pending delivery](../evidence/consent.json)
- [Signed envelopes, results and diagnostics](../evidence/consent-archive.json)
- [6,455,189. Failed exercise](https://horizon-testnet.stellar.org/transactions/f566d14f4899784ec85ece2667e833dd77e9ff6088dc1bc39ca17669fdb1b1a0)
- [6,455,190. Renewed consent](https://horizon-testnet.stellar.org/transactions/387bb7722101c420d8ca99b7c3315b553b2215c7191f400e1a35bd71088e1539)
- [6,455,191. Payment](https://horizon-testnet.stellar.org/transactions/f257f0ae77b3b3da874f666ce669276dbbb0e279f005a7c7126b20c1741ed60d)
- [6,455,209. Writer authorization restored](https://horizon-testnet.stellar.org/transactions/7ee707b22f966dd58bc818f3be50a0a7a4546d0a72e2632936f58aa13040bf9a)
- [6,455,210. Delivery](https://horizon-testnet.stellar.org/transactions/c82fdb7ca915740ab117793b30e553a8c6c3dd4c58eb6078bf4256ec420fc360)

## 6. When did the put help the desk?

Open Market study for a separate experiment. Each Friday starts a new example with one lot worth 120 VUSD and a 110 VUSD bill due the following Friday. We used 25 consecutive Friday-to-Friday changes in XLM/USDC on Stellar.

With a weekly premium of 4, protection helped in 12 weeks and hurt in 13 compared with waiting to sell at market. The worst market sale returned 103.04 VUSD. Exercising netted 116.

What if the issuer blocked exercise through expiry every week but still allowed a separate market sale? After paying 4 VUSD for each put, the desk would miss the 110 VUSD target in 11 of 25 Friday sales. The worst sale would net 99.04 VUSD. We have no estimate of how often an issuer would refuse.

Selling immediately in all 25 examples would have yielded 3,000 VUSD, or 34.32 more than the protected sales. It would also have given up all subsequent gains. The put beat selling immediately in only four weeks.

Raise the weekly premium to 5. All 25 protected sales still cover the bill. Relative to waiting and selling at market, the desk gives up 5.68 VUSD in total and the writer gains 5.68 before fees and funding costs.

For a shorter holding period, start on the same 25 Fridays from 3 July to 18 December and sell on Sunday. All 25 unprotected Sunday sales covered the bill. The lowest modeled price was 112.75 VUSD. The fall to 96 in the demo is a hypothetical stress case for early exercise.

If the desk paid 4 VUSD for a seven-day put each Friday and sold on Sunday at the better of the market price and the strike, total proceeds after premiums would be 2,933.45 VUSD. That is 66.55 less than selling immediately, before fees. This comparison assigns no resale value to an unused put.

A partial sale beat the protected strategy in 21 weeks. In all four weeks when the put beat a partial sale, the price rose. In the strongest rising week, 14–21 August, the market benchmark was 144.54, the protected strategy left 140.54 and selling 11/12 first left 122.04. The sample break-even premium for the writer was 4.7730 before costs. At 5 the writer gained 5.68 in total across 25 lots. Financing 120 for seven days at an illustrative 10% annual rate would cost 0.2301 per lot and erase that gain. The XLM scenarios cannot establish demand or a fair premium.

### Sources

- [Holder alternatives and funding assumptions](MARKET.md)
- [Method, dates and sensitivity table](WEEKLY.md)
- [182 daily averages](../evidence/weekly.json)
- [Calculation](../web/weekly.js)
- [Stellar Horizon XLM/USDC trade aggregates](https://horizon.stellar.org/trade_aggregations?base_asset_type=native&counter_asset_type=credit_alphanum4&counter_asset_code=USDC&counter_asset_issuer=GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&resolution=86400000&start_time=1782518400000&end_time=1798243200000&limit=200&order=asc)

## 7. Would an issuer allow the vault to hold the token?

The Franklin OnChain U.S. Government Money Fund prospectus describes permissioned peer-to-peer transfers. Its transfer agent cannot ensure the reliability of a separate transfer negotiated in exchange for shares. This is an example of a settlement risk. It does not authorize Vela to trade or hold those shares. A desk might prefer an immediate sale, especially if it cannot wait for approval.

Global X’s QTR fund reported a cost of $146,808 for Nasdaq-100 puts on 31 July 2026. On 31 August 2026, the WisdomTree Equity Premium Income Fund (WTPI) reported two sets of FLEX puts it had written on the SPDR S&P 500 ETF Trust (SPY). The fund listed 3,491 contracts with a September expiry and 3,522 with an October expiry.

WTPI received $13,800,894 in premiums on those 7,013 contracts and reported an unrealized loss of $2,968,544 on those positions. The funds traded different instruments. Neither fund is a Vela partner, and neither filing tells us what a desk would pay to hedge VSTK.

We would first ask an issuer to approve the trade and custody, including a recovery plan if a writer remains ineligible. Then we would collect independent bids and asks for identical terms. We would stop if the issuer declines or prices never overlap.

In Testnet proof, select Trade consent and choose Verify 15 transactions. The signed failure is expected. Three unsigned simulations test refusal, blocked delivery and a duplicate claim. They do not count toward the 15 transactions.

Testnet history can expire. The archive lets reviewers repeat the consistency checks offline. It cannot verify current network state. The browser review requires no wallet.

### Sources

- [Global X QTR, Schedule of Investments, 31 July 2026, page 5](https://assets.ctfassets.net/9gigg57dwmx9/funds-documents-qtr-prospectus-regulatory-q3-complete-c5d4d704b5/ec772c814ba54b1fd8c1341006fcc1f6/Q3-Complete-Holdings_QTR.pdf#page=5)
- [WisdomTree Equity Premium Income Fund (WTPI), Schedule of Investments, 31 August 2026, page 226](https://www.sec.gov/Archives/edgar/data/1350487/000121465926013880/wtt83126ncsr.htm#T134)
- [Franklin OnChain U.S. Government Money Fund prospectus, Peer-to-Peer Transfer of Shares, pages 38–39](https://www.sec.gov/Archives/edgar/data/1786958/000165558926000970/c485bpos.htm#x23x2)
- [Pilot conditions](MARKET.md)
- [Verification commands and limitations](CONSENT.md#check-the-records)
- [Testnet deployment CDWN5DBJW5JF764U5H5DUZ33TS5CI6QD7Z6E2JZD2Q3GIMJCZBZCK6CL](https://horizon-testnet.stellar.org/transactions/691c323c667a37a86aada5f369b060e6793e00de7802e989835c592647dcb724)
- [Read-only verifier](../network/check-issuer.mjs)
- [Trial screen](../web/trial.js)

### Reproduce the checks

Use Node.js 24 and run `npm ci` in the repository root. Start the recorded demo with `npm run replay` and open [Trade consent](http://127.0.0.1:3000/#proof/consent) or [Market study](http://127.0.0.1:3000/#history). To verify the two archives offline, run the following commands.

```sh
node network/check-issuer.mjs --consent
node network/check-weekly.mjs --weeks
```

Run `npm run verify:consent` and `npm run verify:market` for read-only network comparisons. A network failure leaves the online result unconfirmed.
