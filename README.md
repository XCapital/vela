# Vela | Protected Exit

**A trading desk can lock a sale price without selling today or taking a loan.** The writer sets aside 120. Pay 4 to keep the upside for a week. If one token falls to 96, an approved sale at 120 leaves **116 after premium, 20 more than selling at 96** before fees.

**Can the issuer stop the sale?** Yes. Stellar Testnet recorded a [failed exercise](https://horizon-testnet.stellar.org/transactions/f566d14f4899784ec85ece2667e833dd77e9ff6088dc1bc39ca17669fdb1b1a0) with all 120 still locked. Ten seconds later, the same contract [paid the holder](https://horizon-testnet.stellar.org/transactions/f257f0ae77b3b3da874f666ce669276dbbb0e279f005a7c7126b20c1741ed60d) with renewed consent while the writer still could not receive the token. Only that writer [received it after expiry](https://horizon-testnet.stellar.org/transactions/c82fdb7ca915740ab117793b30e553a8c6c3dd4c58eb6078bf4256ec420fc360).

[Watch the 1:55 demo](docs/Vela-demo.mp4) · [Seven slides](docs/Vela-pitch.pdf) · [Speaker notes](docs/Speaker-notes.md) · [Read the evidence](docs/CONSENT.md) · [Inspect the contract](delivery/src/consent.rs) · [Study both sides](docs/MARKET.md)

![Vela’s test put with one VSTK, 120 VUSD strike, 4 VUSD premium and 96 VUSD scenario](docs/preview.jpg)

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
4. Open **Testnet proof → Trade consent → Verify 15 transactions**. Under **Can the writer collect twice?** select **Simulate on Testnet**. Expect `NoPendingDelivery (#10)` from the current state. The browser compares receipts. The command-line verifier below performs the full check.

## One contract, two permissions

**Stellar Testnet** · `CDWN5DBJW5JF764U5H5DUZ33TS5CI6QD7Z6E2JZD2Q3GIMJCZBZCK6CL` · [Ticket 1, all receipts and balances](docs/CONSENT.md)

The [underlying Stellar Asset Contract administrator](delivery/src/consent.rs) approves this ticket, buyer, writer and terms. Vela checks the current approval at purchase and again at exercise. Stellar independently enforces transfer authorization. The holder and vault must be eligible. The writer’s authorization to receive VSTK can return later. Both trustlines stayed open.

| Testnet ledger | Observed result |
|---|---|
| [6,455,189](https://horizon-testnet.stellar.org/transactions/f566d14f4899784ec85ece2667e833dd77e9ff6088dc1bc39ca17669fdb1b1a0) | Consent withdrawn. A signed exercise failed. No asset moved. The account paid a network fee and consumed a sequence number. Diagnostics identify Vela error 12. |
| [6,455,191](https://horizon-testnet.stellar.org/transactions/f257f0ae77b3b3da874f666ce669276dbbb0e279f005a7c7126b20c1741ed60d) | Consent restored, writer still restricted. The vault received 1 VSTK and paid 120 VUSD atomically. |
| [6,455,210](https://horizon-testnet.stellar.org/transactions/c82fdb7ca915740ab117793b30e553a8c6c3dd4c58eb6078bf4256ec420fc360) | Writer authorization restored. The holder triggered delivery 15 seconds after expiry. Only the writer received VSTK. Both reserves reached zero. |

The network write had 115 seconds left at inclusion. The local example uses seven days. The scenario price of 96 never enters a network call. A single script used disposable test accounts and free Testnet funds. Three additional unsigned simulations checked refusal, restricted delivery and a repeat claim. Ledger order proves when transactions executed. It cannot date an off-chain signature.

## Would both sides take the trade?

Selling now for 120 covers a 110 bill. Waiting preserves potential gains but risks a shortfall. A desk might pay for that choice. A writer willing to acquire inventory at an effective 116 earns 4 if the right expires unused and bears a loss of 20 at 96.

[Market study](http://127.0.0.1:3000/#history) applies 25 consecutive weekly XLM/USDC changes from Stellar to a hypothetical lot. At a premium of 4, protection covered all three shortfalls but cost the holder more than it saved in 13 weeks. Change the premium to 5 to see the writer’s total move from −19.32 to +5.68. [Data and method](docs/WEEKLY.md) explain the exercise assumptions. XLM shocks illustrate risk. They cannot establish demand, fair option prices or equity volatility. [Market evidence and pilot criteria](docs/MARKET.md) separate public disclosures from open questions.

## Reproduce and inspect

- **Offline replay.** `npm run export` builds a self-contained `dist/Vela.html`. The trial uses archived outcomes from local WASM execution. External links and live receipt checks require a connection.
- **Fresh local execution.** Install [rustup](https://rustup.rs/), a native build toolchain and [Stellar CLI 30.0.1](https://github.com/stellar/stellar-cli/releases/tag/v30.0.1). Rust 1.99.0 and `wasm32v1-none` are pinned. Stop replay, then use `npm start`. Each action runs a deterministic path with release WASM, simulated signers and a virtual clock. Positions have separate balances. Reloading clears the session.
- **Network evidence.** The read-only checks below need only Node and installed dependencies. Testnet history can expire. An unavailable online check gives no confirmation. The offline archive checks internal consistency without an independent network anchor.

```sh
npm run verify:consent
npm run verify
npm run verify:online
npm run verify:market
```

`verify:consent` checks the featured run online. `verify` checks the offline archives. `verify:online` checks **63 distinct signed Testnet transactions**, including setup, across five runs. Of those, 62 succeeded and one intentionally failed. `verify:market` queries Horizon for all 182 historical daily observations.

| Evidence | Signed transactions | Purpose |
|---|---:|---|
| [Trade consent](docs/CONSENT.md) | 15 | Withdrawal, signed refusal, reapproval and delivery. 32 linked ledger headers. |
| [Transfer controls](docs/ISSUER.md) | 15 | Holder, vault and writer restrictions in separate steps. 26 linked headers. |
| [Trustline controls](docs/TRUSTLINE.md) | 9 + 10 | Direct and reserved delivery with a missing trustline. |
| [Original contract](docs/TESTNET.md) | 14 | Direct put, call and expiry. |

`npm test` builds the direct contract and both delivery variants, then runs the Rust host and JavaScript suites. `npm run match` compares all three WASM binaries byte for byte with their deployment archives. `npm run archive` regenerates two local gzip fixtures for 300 direct tickets with five paths each and 150 reserved puts, including refusal and recovery. No normal setup, test or verification command submits a transaction. The experiment documents describe separate public runs with `--testnet`.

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

[Reserved delivery](delivery/README.md) is the default cash-secured put. The right expires. An existing delivery obligation survives. The [direct contract](contract/src/lib.rs) supplies the separate Write screen, direct puts, covered calls, full transfers and mutually approved buybacks. The control deployments lack trade consent. The direct contract also lacks aggregate reserve checks following clawback. Use them only with the supplied test assets.

[Quote checks](docs/QUOTES.md) guard **local entry only** with a synthetic median, freshness, quorum and spread limits. The contract binds the terms and checks the premium ceiling. It does not authenticate prices. A pause cannot cancel an existing right.

A real pilot would require issuer review of the economic sale, both parties and vault custody, storage maintenance, recovery procedures, verified token contracts, willing counterparties and legal and security reviews. A writer might wait indefinitely. Freezes, clawbacks, archived storage and insufficient balances can block transfers. No issuer partnership, production deployment or independent security certification is claimed.

[Competitive comparison](docs/COMPARISON.md) · [Roster Finance and prior art](docs/RESEARCH.md) · [Attribution and licenses](NOTICE.md)

Built for Stellar Hacks Full Orbit. Roster Finance inspired the funded trade and demonstration. Vela has an independent implementation, original interface and its own Testnet receipts.
