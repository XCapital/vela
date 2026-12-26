# Original direct swaps on Stellar Testnet

**Direct settlement control.** The current featured put and its separate transaction history are in [Trade consent](CONSENT.md).

For the latest deployment see [issuer controls](ISSUER.md). The following 14 transactions are the first run in the full verification suite.

On 25 December 2026 two separately signed test accounts exercised a call and a put. A third option expired and the writer recovered the collateral. A single script orchestrated the three trades on Stellar Testnet. VSTK represents a fictitious share and VUSD represents a unit of payment. Neither token has redemption rights or real-world value.

[Deployment receipt](https://horizon-testnet.stellar.org/transactions/360636e2f88a2d7d2d728cc043850c49a00a960e758f7f54bbbcb1215000d72d) · [Contract explorer](https://stellar.expert/explorer/testnet/contract/CBCQXQPWVZNHBFKZQQHFJH7XKUW374XHMR5LYTP7FJPUC72C2GCF77OQ) · [Complete transaction index](../evidence/proof.json)

| Item | Identifier |
|---|---|
| Vela | `CBCQXQPWVZNHBFKZQQHFJH7XKUW374XHMR5LYTP7FJPUC72C2GCF77OQ` |
| WASM SHA-256 | `3dbed2b759875c32e6e8a51ada07eae3bfa744d6512cb1f74c9eb15e5bece38e` |
| Shared test issuer | `GDLE5AQAR4X7IJXT7BIBNS4FMP6FLKZLGEMEOEEOQQBIGWEVGOA5ROWJ` |
| VSTK Stellar Asset Contract | `CCECE7OSL347OIP6BUWLPTTKZB2GE67F4LUK4GYWAX7BUQDVLVAAPH7J` |
| VUSD Stellar Asset Contract | `CBXRG2ZBP2DW3AXIJ3U7HZILY4XDIDPN5NTENR5VPJ6OIOF6GBTHMZB7` |

## Follow the money

Each option covers 1 VSTK. The strike is 120 VUSD. The buyer pays 4 VUSD upfront to the writer. Each party begins with 10 VSTK and 1,000 VUSD. Balances below exclude separate network charges in test XLM.

| Position | Writer locks | Buyer’s net change, including the premium | Final ledger |
|---|---|---|---|
| 1. Call | 1 VSTK | +1 VSTK, −124 VUSD | [6,440,246](https://horizon-testnet.stellar.org/transactions/ceb66b5d77db5792a8f5d8cacab97c112d60d20a6fd35ee8976c81faa053f8d5) |
| 2. Put | 120 VUSD | −1 VSTK, +116 VUSD | [6,440,249](https://horizon-testnet.stellar.org/transactions/32b92c2ebc16481aa7bdacfd214fb6510353fb1b1ff804aa7bf509ef8463b2c6) |
| 3. Call expires | 1 VSTK | 0 VSTK, −4 VUSD | [6,440,255](https://horizon-testnet.stellar.org/transactions/67ec80cfa3248b6298db7d56b6b2e60ad7d1f50cc0124cd4bef367662c91ad74) |

For each exercise, inspect the two transfer events within one invocation. The buyer delivers one leg directly to the writer and the contract releases the other to the buyer. No price feed enters settlement. On the third trade, expiry made the collateral eligible for release. A separate `reclaim` call returned it to the writer. The expired option did not move VSTK to the buyer.

The writer finished with 10 VSTK and 1,012 VUSD. The buyer held 10 VSTK and 988 VUSD. The contract held zero of each asset. The 14 recorded transactions cost 8.6783650 test XLM in total, including deployment and storage. Five transactions set up accounts, trustlines, test assets and the contract. Nine implemented the three trades. Friendbot funding is outside that count. These figures describe a single run and are not estimates of mainnet fees.

## Read-only checks

Use Node.js 24 and run `npm ci` in the project root. No wallet or secrets are required.

- `node network/verify.mjs` reads the [archived envelopes, results and metadata](../evidence/transactions.json). It verifies signatures, transaction hashes, the deployed address and WASM, event commitments, payment directions, expiry and balance reconciliation. An internally consistent archive alone cannot prove ledger inclusion.
- `node network/verify.mjs --online` fetches all 14 transactions from public Stellar RPC, compares signed envelopes, results, event lists and ledger positions, fetches the deployed WASM, reads each ticket, and checks current balances. It also simulates a second exercise of the closed call. The expected contract error is `NotSold` (#5). This simulation is read-only and adds no transaction.
- After `npm run build`, compare the rebuilt artifact with `cmp target/wasm32v1-none/release/vela.wasm evidence/vela.wasm` on Linux.

RPC transaction history is finite. Network resets, archived entries or later balance changes can also prevent a live match. A failed live check should be investigated separately from archived evidence. With an environment-configured HTTPS proxy, use Node 24 and `node --use-env-proxy --use-system-ca network/verify.mjs --online`.

## Optional new public transactions

Only use this command if you intend to deploy a fresh instance to public Stellar Testnet. Build the WASM first with `npm run build`.

```sh
node network/run.mjs --testnet
```

The runner generates three disposable keypairs in memory, funds a test issuer through Friendbot and creates a writer and a buyer. It never uses a connected wallet. It issues both assets, deploys their Stellar Asset Contracts, installs Vela, signs and submits the trades, checks balances and saves public evidence under `runs/<issuer-address>/`. The first two options have a seven-day term and are exercised immediately. The last option has a deliberately short 25-second term, so a slow network can prevent its purchase. In that case the partial run remains isolated in its own directory.

Run `node network/verify.mjs --online --dir=runs/<issuer-address>` with the printed directory to check the new run. Every run has unique addresses and receipts. The bundled reference evidence remains unchanged.
