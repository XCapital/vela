# Vela by XCapital

**Can you sell at the agreed price when the quote feed goes offline?** Vela gives token holders a fixed-price exit. The put writer locks the entire payment upfront. At exercise, Soroban exchanges both assets in one transaction using only the agreed terms and ledger time.

[Stellar Testnet receipts](docs/TESTNET.md) · [Quote model](docs/QUOTES.md) · [Soroban contract](contract/src/lib.rs) · [Deployment](https://horizon-testnet.stellar.org/transactions/360636e2f88a2d7d2d728cc043850c49a00a960e758f7f54bbbcb1215000d72d)

## How to run

With Node.js 24, run `npm ci` in the project root. Then start the recorded demo.

```sh
npm run replay
```

Open **http://127.0.0.1:3000** in a current browser. No wallet or configuration required. Optional overrides are `HOST` and `PORT`.

For **live local execution**, install [rustup](https://rustup.rs/) and [Stellar CLI](https://developers.stellar.org/docs/tools/cli/install-cli) 30.0.1. The workspace pins Rust 1.99.0 and `wasm32v1-none`. Stop the replay server, then run `npm start`. Each action replays the compiled WASM locally with simulated signers and a virtual clock. Reloading clears positions.

## Try a put during a feed outage

1. Keep the default seven-day put on 1 VSTK at 120 VUSD. Select **Review put** and **Pay 4 VUSD in demo**.
2. Select **Pause feed** and reopen **Trade**. The app suspends new orders.
3. Return to **Positions**, choose **Exercise put** and **Confirm exercise**. The holder delivers 1 VSTK and receives 120 VUSD. Net proceeds are **116 VUSD** after the premium, before network fees.
4. Open **Testnet proof** and select **Verify on Stellar**. This read-only check compares three separately recorded transactions with public RPC. The browser never signs or submits a trade.

## Verify the implementation

Stellar Testnet contract, deployed 25 December 2026

`CBCQXQPWVZNHBFKZQQHFJH7XKUW374XHMR5LYTP7FJPUC72C2GCF77OQ`

| Command | Result |
|---|---|
| `npm test` | Builds the contract and runs Rust and JavaScript tests. |
| `npm run verify` | Checks signatures, WASM, events and balances across 14 archived transactions. |
| `npm run verify:online` | Checks those transactions, deployed code and state against Stellar Testnet. RPC history can expire. |
| `npm run export` | Generates `dist/Vela.html`. Both the standalone file and replay use 1,500 checked local WASM paths across 300 sets of terms. |

**Optional public writes.** After `npm run build`, use `npm run testnet -- --testnet` to create a fresh Testnet deployment and trades with disposable accounts. See [reproduction instructions](docs/TESTNET.md).

## Scope and credits

The Testnet run exercised a call and a put and returned the collateral of an expired call. The lab also covers cancellation, transfer and bilateral buyback. The app simulates prices, writers and the outage. The app checks quotes. Soroban enforces the premium cap, collateral and settlement. VSTK and VUSD are test assets with no share rights or cash value. The option can expire worthless. The contract is unaudited.

[Roster Finance, first place at Stocklana](https://hackathons.solana.com/hackathons/stocklana/projects/a3436f56-dc4f-4454-9405-533b48823a52), inspired the fully collateralized, physically settled option design. Vela independently implements one-lot tickets using Soroban and two Stellar Asset Contracts. It uses no Roster code or assets. Live markets, pooled vaults and multi-writer fills are outside this prototype.
