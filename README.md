# Vela | Protected Exit

**[Try Vela](https://vela-stellar.skyguyeth.chatgpt.site/)** · [Watch the demo (1:58)](https://vela-stellar.skyguyeth.chatgpt.site/watch) · [Verify on Testnet](https://vela-stellar.skyguyeth.chatgpt.site/#proof/consent) · [Pitch deck (PDF)](https://vela-stellar.skyguyeth.chatgpt.site/Vela-pitch.pdf)

**Your token falls from 120 to 96. Your buyer still can’t receive it. Can you sell at 120?** With the issuer’s approval, Vela pays you from a funded vault on Stellar and holds the token for that buyer. The issuer can also veto the sale.

A trading desk wants to keep the whole position through a price swing. An option writer locks 120 VUSD. The desk pays 4 for the right to sell 1 VSTK at 120 within seven days. In the approved scenario, the desk keeps **116 after the premium, 20 more than selling at 96** before fees. The drop to 96 is hypothetical. VSTK and VUSD are fictional Testnet assets.

**One put, two issuer decisions.** Stellar Testnet recorded a [failed exercise](https://horizon-testnet.stellar.org/transactions/f566d14f4899784ec85ece2667e833dd77e9ff6088dc1bc39ca17669fdb1b1a0) with all 120 still locked. Ten seconds later, the same contract [paid the holder](https://horizon-testnet.stellar.org/transactions/f257f0ae77b3b3da874f666ce669276dbbb0e279f005a7c7126b20c1741ed60d) with renewed consent while the writer still could not receive the token. Only that writer [received it after expiry](https://horizon-testnet.stellar.org/transactions/c82fdb7ca915740ab117793b30e553a8c6c3dd4c58eb6078bf4256ec420fc360).

[Run locally](#how-to-run) · [Read the evidence](docs/CONSENT.md) · [Inspect the contract](delivery/src/consent.rs) · [Study both sides](docs/MARKET.md)

**Check the result in two clicks.** Open [Testnet proof](https://vela-stellar.skyguyeth.chatgpt.site/#proof/consent) and select **Verify 15 transactions**. Look for 14 successes and one recorded refusal. The browser replays local scenarios and reads real Testnet receipts. One script controlled the test accounts. No wallet required.

[![Vela’s test put with one VSTK, 120 VUSD strike, 4 VUSD premium and 96 VUSD scenario](docs/preview.jpg)](https://vela-stellar.skyguyeth.chatgpt.site/)

## How to run

Install **Node.js 24**. At the repository root install the locked dependencies with `npm ci`. Start the demo with one command.

```sh
npm run replay
```

Open the [trade](http://127.0.0.1:3000/) or [Testnet proof](http://127.0.0.1:3000/#proof/consent). No wallet, secrets or environment variables are required. The server binds to loopback by default. `PORT` and `HOST` are optional.

**Test assets only.** VSTK is a fictional transferable equity token. VUSD is a fictional payment token. Neither grants rights to shares, dollars or fund redemption. Prices, feeds, writers and liquidity in the interface are simulated. The browser never broadcasts a trade.

1. Choose **Weekend scenario → Try the weekend put**. Keep **Reserved delivery** and choose **Pay 4 VUSD in demo**. The writer has already locked 120.
2. Select **Pause feed**. This blocks new quotes. Choose **Withdraw consent** to replay the issuer decision and rejected exercise. The holder keeps the lot. The 120 remains locked. If consent stays withdrawn until expiry, the buyer loses the premium.
3. Choose **Reapprove trade → Exercise put → Confirm exercise**. The fixed strike works with the demo feed paused. The holder delivers 1 VSTK to the approved vault for 120 VUSD. Select **Restore & deliver after expiry**. Only the original writer receives the reserved token.
4. Open **Testnet proof → Trade consent → Verify 15 transactions**. Under **Can the writer collect twice?** select **Simulate on Testnet**. Expect `NoPendingDelivery (#10)` from the current state. The browser compares receipts. The command-line verifier below also checks deployed code, balances, authorization and reserves.

**Try the writer’s side.** Choose **Write → Review collateral**. The writer locks the entire strike before collecting a premium. Cancel the open offer to get 120 back or choose **Continue as buyer**. The same ticket keeps its settlement method. Open **Execution log** after withdrawal, reapproval and delivery to see each decision and the balances after each step. The [video](https://vela-stellar.skyguyeth.chatgpt.site/watch) takes this route at 0:30.

## One contract, two permissions

**Stellar Testnet** · `CDWN5DBJW5JF764U5H5DUZ33TS5CI6QD7Z6E2JZD2Q3GIMJCZBZCK6CL` · [Ticket 1, all receipts and balances](docs/CONSENT.md)

**Why the distinction matters.** Imagine an issuer reviewing a receiving wallet. It might permit temporary custody for the named writer, or veto the sale altogether. The [Franklin OnChain fund prospectus, pp. 38–39](https://www.sec.gov/Archives/edgar/data/1786958/000165558926000970/c485bpos.htm#x23x2) describes a related risk. Its transfer agent checks eligible wallets but cannot ensure delivery of assets negotiated in return. No fund has approved Vela. A transfer to an eligible vault alone cannot show whether the issuer approved this sale. A direct swap would require that writer to be able to receive the token now. Vela makes the decision explicit, then separates it from delivery to the named writer. [Earlier experiments and related projects](docs/COMPARISON.md) show which parts already exist.

The [underlying Stellar Asset Contract administrator](delivery/src/consent.rs) approves this ticket, buyer, writer and terms. Vela checks the current approval at purchase and again at exercise. Stellar independently enforces transfer authorization. The holder and vault must be eligible. The writer’s authorization to receive VSTK can return later. Both trustlines stayed open.

| Testnet ledger | Observed result |
|---|---|
| [6,455,189](https://horizon-testnet.stellar.org/transactions/f566d14f4899784ec85ece2667e833dd77e9ff6088dc1bc39ca17669fdb1b1a0) | Consent withdrawn. A signed exercise failed. No asset moved. The account paid a network fee and consumed a sequence number. Diagnostics identify Vela error 12. |
| [6,455,191](https://horizon-testnet.stellar.org/transactions/f257f0ae77b3b3da874f666ce669276dbbb0e279f005a7c7126b20c1741ed60d) | Consent restored, writer still restricted. The vault received 1 VSTK and paid 120 VUSD atomically. |
| [6,455,210](https://horizon-testnet.stellar.org/transactions/c82fdb7ca915740ab117793b30e553a8c6c3dd4c58eb6078bf4256ec420fc360) | Writer authorization restored. The holder triggered delivery 15 seconds after expiry. Only the writer received VSTK. Both reserves reached zero. |

The weekend is a decision scenario. The local seven-day test advances to one second before expiry. The [signed deployment](https://horizon-testnet.stellar.org/transactions/691c323c667a37a86aada5f369b060e6793e00de7802e989835c592647dcb724) used a compressed window with 115 seconds left when the writer funded the ticket. The scenario price of 96 never enters a network call. A single script used disposable test accounts and free Testnet funds. Three additional unsigned simulations checked refusal, restricted delivery and a repeat claim. Ledger order proves when transactions executed. It cannot date an off-chain signature.

## Would both sides take the trade?

For a fixed bill of 110, selling 11/12 of a divisible token on Friday raises the money immediately. Vela targets a desk with backup cash that wants to keep the whole position through an event. The writer wants to buy inventory at a net cost of 116 and accepts the risk of a loss and delayed delivery.

| Later price | Sell 11/12 now and the rest later | Keep the lot with a put | Writer’s gain or loss |
|---|---:|---:|---:|
| 96 | 118 | 116 | −20 |
| 144 | 122 | 140 | +4 |

All proceeds are in VUSD before fees. The first strategy raises 110 today and adds 1/12 of the later price. The second uses the better of the market price and an authorized sale at 120, less the premium of 4. The [video at 0:19](https://vela-stellar.skyguyeth.chatgpt.site/watch) walks through the choice.

[Market study](http://127.0.0.1:3000/#history) applies 25 consecutive weekly XLM/USDC changes from Stellar to a hypothetical lot. All 25 modeled Sunday sales covered 110 without protection. The lowest was 112.75. **The three shortfalls occurred over full Friday-to-Friday weeks.** At a premium of 4, protection covered all three but hurt the holder in 13 weeks compared with waiting to sell. Compared with selling immediately, the put was ahead in only 4 of 25 weeks and behind by 34.32 VUSD overall. The put trailed a partial sale in 21 of 25 weeks and by 29.85 overall. It beat a partial sale only in four rising weeks. Raising the premium to 5 moves the writer’s total from −19.32 to +5.68 before costs. The resulting average gain of 0.23 per lot could disappear entirely at an assumed 10% annual cost of funds. [Data and method](docs/WEEKLY.md) explain the exercise assumptions. XLM shocks illustrate risk. They cannot establish demand, fair option prices or equity volatility. [Market evidence and pilot criteria](docs/MARKET.md) separate public disclosures from open questions.

**Where that protection ends.** If the issuer blocks the sale through expiry, the premium is gone. An outside sale, if still legal, would miss 110 in 11 of those 25 weekly examples after paying 4. In the weakest Sunday example, withdrawal would turn 112.75 into 108.75 after the premium, below the 110 bill. A writer must value the inventory enough to fund the strike and bear a possible delivery delay.

A [Stellar tracker](https://centrifuge.io/blog/jqqq-janushenderson-nasdaq) and two [fund disclosures](docs/MARKET.md#what-real-markets-tell-us) show that the underlying exposure exists on Stellar and that conventional funds buy and write puts. Their instruments differ. We have no issuer agreement, independent quotes or external users. A pilot would need permission for custody and a holder bid that covers the writer’s price after costs.

## Reproduce and inspect

[Download video (MP4)](https://github.com/XCapital/vela/raw/refs/heads/main/docs/Vela-demo.mp4) · [English captions](docs/Vela-demo.en.vtt) · [Slides (PDF)](docs/Vela-pitch.pdf) · [Speaker notes](docs/Speaker-notes.md)

- **Offline replay.** `npm run export` builds a self-contained `dist/Vela.html`. The trial uses archived outcomes from local WASM execution. External links and live receipt checks require a connection.
- **Fresh local execution.** Install [rustup](https://rustup.rs/), a native build toolchain and [Stellar CLI 30.0.1](https://github.com/stellar/stellar-cli/releases/tag/v30.0.1). Rust 1.99.0 and `wasm32v1-none` are pinned. Stop replay, then use `npm start`. Each action runs a deterministic path with release WASM, simulated signers and a virtual clock. Positions have separate balances. Reloading clears the session.
- **Network evidence.** The read-only checks below need only Node and installed dependencies. Testnet history can expire. An unavailable online check gives no confirmation. The offline archive checks internal consistency without an independent network anchor.

```sh
npm run verify:consent
npm run verify
npm run verify:online
npm run verify:market
```

`verify:consent` checks the featured run online. Expect `14 SUCCESS, 1 FAILED`. An intentionally rejected trade is part of a passing run. `verify` checks the offline archives. `verify:online` checks **63 distinct signed Testnet transactions**, including setup, across five runs. Of those, 62 succeeded and one intentionally failed. `verify:market` queries Horizon for all 182 historical daily observations.

| Evidence | Signed transactions | Purpose |
|---|---:|---|
| [Trade consent](docs/CONSENT.md) | 15 | Withdrawal, signed refusal, reapproval and delivery. 32 linked ledger headers. |
| [Transfer controls](docs/ISSUER.md) | 15 | Holder, vault and writer restrictions in separate steps. 26 linked headers. |
| [Trustline controls](docs/TRUSTLINE.md) | 9 + 10 | Direct and reserved delivery with a missing trustline. |
| [Original contract](docs/TESTNET.md) | 14 | Direct put, call and expiry. |

The default `vela-delivery` build requires issuer consent. The transfer-only control requires explicit `--no-default-features`. `npm test` builds the direct contract and both delivery variants, then runs the Rust host and JavaScript suites. `npm run match` compares all three WASM binaries byte for byte with their deployment archives. `npm run archive` regenerates two local gzip fixtures for 300 direct tickets with five paths each and 150 reserved puts, including refusal and recovery. No normal setup, test or verification command submits a transaction. The experiment documents describe separate public runs with `--testnet`.

### Browser regression checks

Use a Python virtual environment with Playwright and Chromium. Run from the repository root after installing the Node dependencies. On Linux, install Chromium system libraries if needed.

```sh
python -m pip install playwright==1.62.0
python -m playwright install chromium
npm run export
python spec/browser.py
```

The test serves the exported page on loopback with external requests blocked. It checks paused entry, consent changes, exercise, delivery, expiry, proof links, price sensitivity and fallback messages at four widths. Append `--online` for read-only network checks or `--url http://127.0.0.1:3000` to test a running server.

## Scope and trust boundaries

[Reserved delivery](delivery/README.md) is the default cash-secured put. The deployment matches [consent.wasm](evidence/consent.wasm), SHA-256 `fcdbd494c987ecf0b32422b5e5ec7d0a43d455d8291bc0d2d766fe27f15106ef`. Its older transfer-only control uses `safe.wasm`. The right expires. An existing delivery obligation survives. Both sides default to reserved delivery for puts. The [direct contract](contract/src/lib.rs) supplies optional direct swaps, covered calls, full transfers and mutually approved buybacks. The control deployments lack trade consent. The direct contract also lacks aggregate reserve checks following clawback. Use them only with the supplied test assets.

[Quote checks](docs/QUOTES.md) guard **local entry only** with a synthetic median, freshness, quorum and spread limits. The contract binds the terms and checks the premium ceiling. It does not authenticate prices. A pause cannot cancel an existing right.

**A shared reserve can delay otherwise valid trades.** An issuer clawback can leave one pooled asset short. Vela blocks an attempted payout that would consume another ticket’s backing. The [consent WASM tests](delivery-tests/src/consent.rs#L74-L148) cover two writers, a short cash reserve, failed transfers and recovery after the test issuer replaces the missing units. These are local tests. Vela cannot force replenishment.

A real pilot would require issuer review of the economic sale, both parties and vault custody, storage maintenance, recovery procedures, verified token contracts, willing counterparties and legal and security reviews. A writer might wait indefinitely. Freezes, clawbacks, archived storage and insufficient balances can block transfers. No issuer partnership, production deployment or independent security certification is claimed.

[Competitive comparison](docs/COMPARISON.md) · [Roster Finance and prior art](docs/RESEARCH.md) · [Attribution and licenses](NOTICE.md)

Built for Stellar Hacks Full Orbit. Roster Finance inspired the funded trade and demonstration. Vela has an independent implementation, original interface and its own Testnet receipts.
