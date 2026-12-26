# Vela speaker notes

## 1. Vela

Imagine a trading desk that already owns a token and needs cash next Friday. Can it keep the potential gain over the weekend and line up a buyer today?

Vela lets a buyer fund that offer on Stellar. A sale still needs the issuer’s consent. The team ran the test with fictional VSTK and VUSD assets.

### Sources

- [Full Orbit challenge prompts](COMPARISON.md#which-problem-does-each-project-solve)
- [Vela’s proposed use case](MARKET.md)
- [Testnet experiment](CONSENT.md)

## 2. A weekend drop from 120 to 96 VUSD

The desk can sell now at 120 and cover its 110 VUSD bill. If it waits and the token falls to 96, the desk is 14 short.

With an approved sale, the put leaves 116 VUSD after the 4 premium, enough to cover the bill with 6 to spare. At 144, a market sale leaves 140 after the premium. Both examples exclude fees.

These are illustrative prices. The holder must exercise before expiry. The Soroban contract never reads the scenario price.

### Sources

- [Vela’s weekend example](MARKET.md)
- [Demo quote and seven-day term](QUOTES.md)
- [Options Industry Council on protective puts](https://www.optionseducation.org/strategies/all-strategies/protective-put-married-put)

## 3. Who takes the other side?

The desk buys the put. The writer sells it and must be willing to own the token. The writer sets aside the entire strike before the desk spends anything.

At 96, the writer pays 120 for an asset worth 96 and keeps the 4 premium. That leaves a loss of 20. If the token becomes worthless, the loss can reach 116 before fees.

Roster Finance inspired the trade. Stellar already supports deferred collection. Our question is whether a single approval can block this sale while a separate permission delays only delivery.

### Sources

- [Holder and writer economics](MARKET.md)
- [Vela’s comparisons and attribution](COMPARISON.md)
- [Options Industry Council on cash-secured puts](https://www.optionseducation.org/strategies/all-strategies/cash-secured-put)
- [Stellar guidance on later collection](COMPARISON.md#what-changes-the-result-on-stellar-testnet)

## 4. Can the issuer stop a sale after the desk pays?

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

## 6. Would the desk cover a 110 VUSD bill?

Open Market study in Vela. This is a separate illustration. Each week starts with a new lot worth 120 VUSD. Historical XLM/USDC changes on Stellar supply the size of the price moves. They say nothing about actual VSTK prices or demand.

At a premium of 4, protection helped in 12 weeks and hurt in 13. In the worst week, a market sale returned 103.04 VUSD and exercise netted 116.

Raise the premium from 4 to 5. All 25 sales still cover the bill. The extra 25 VUSD in premiums changes the writer’s combined result from a loss of 19.32 to a gain of 5.68. These are hypothetical quotes before fees and funding costs.

### Sources

- [Method, dates and sensitivity table](WEEKLY.md)
- [182 daily averages](../evidence/weekly.json)
- [Calculation](../web/weekly.js)
- [Stellar Horizon XLM/USDC trade aggregates](https://horizon.stellar.org/trade_aggregations?base_asset_type=native&counter_asset_type=credit_alphanum4&counter_asset_code=USDC&counter_asset_issuer=GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&resolution=86400000&start_time=1782518400000&end_time=1798243200000&limit=200&order=asc)

## 7. Would both sides agree on a premium?

We would first ask an issuer to approve the trade and custody, including a recovery plan if a writer remains ineligible. Then we would collect independent bids and asks for identical terms. We would stop if the issuer declines or prices never overlap.

In Testnet proof, select Trade consent and choose Verify 15 transactions. The signed failure is expected. Three unsigned simulations test refusal, blocked delivery and a duplicate claim. They do not count toward the 15 transactions.

Testnet history can expire. The archive lets reviewers repeat the consistency checks offline. It cannot verify current network state. The browser review requires no wallet.

### Sources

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
