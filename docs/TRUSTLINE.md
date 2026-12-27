# What if the writer cannot receive the stock token?

**Trustline control experiment.** See [Trade consent](CONSENT.md) for a separate experiment with open trustlines, a withdrawn sale approval and a signed failure.

A Stellar account needs a [trustline](https://developers.stellar.org/docs/build/guides/basics/verify-trustlines) to receive a non-native issued asset. A put writer can lock the full strike in VUSD while lacking a VSTK trustline. This blocks a direct swap at the exact moment the buyer needs to exercise.

The experiments below use separate Testnet accounts, deployments and issuers. VSTK and VUSD are disposable demo assets. Both trades use a 1 VSTK put, a 120 VUSD strike and a single 4 VUSD premium. Net proceeds are 116 VUSD before test XLM fees. All balances refer to the buyer or contract holding these test assets.

## Direct settlement control

[Contract](https://stellar.expert/explorer/testnet/contract/CDMSHYTMFUSQ7JURIVX2B6EDNQ7EY47X52PMKSIANUZMWTYWKJ3OUA6J) · [Receipts and balance snapshots](../evidence/trustline.json) · [Raw XDR and simulation](../evidence/trustline-archive.json)

The control uses [the original contract](../contract/src/lib.rs) and its [archived WASM](../evidence/vela.wasm). The writer initially trusts only the payment currency. The buyer starts with 10 VSTK and 1,000 VUSD.

| Testnet ledger | Observed action | Buyer VSTK | Buyer VUSD | Contract VUSD |
|---|---|---:|---:|---:|
| [6,443,248](https://horizon-testnet.stellar.org/transactions/2e4e2dda65c141028550cf9d799c0f1f94afa69a481f7611c6c9b654d8595789) | Writer locks the strike | 10 | 1,000 | 120 |
| [6,443,249](https://horizon-testnet.stellar.org/transactions/6dcb18a84f13fcbac15a2ff35c87be3ddc204c201581f59bcd8fe74faa725ad2) | Buyer pays 4 VUSD | 10 | 996 | 120 |
| 6,443,249 | Unsigned exercise preflight reports missing trustline | 10 | 996 | 120 |
| [6,443,250](https://horizon-testnet.stellar.org/transactions/a4ed1e67a6ff36ff3488f0e5d2e3afb582f808bf13da58d8285b864b08736776) | Writer opens the VSTK trustline | 10 | 996 | 120 |
| [6,443,251](https://horizon-testnet.stellar.org/transactions/0023fcc945065f1bc68301c6cb9a31ddd468d420480e2315d3212f98bb97580b) | Buyer exercises the same ticket | 9 | 1,116 | 0 |

Stellar RPC returned contract error #13 and identified the writer’s missing trustline in the diagnostic event. The sold ticket and reserve were unchanged across the simulation. The successful exercise required action from the writer before expiry.

## Vela Delivery

[Contract](https://stellar.expert/explorer/testnet/contract/CAMP3IKDAABUS4GJRLYZN3PKAXCYJO37KIPUJQAW6QS67GKRZGXB4FHL) · [Receipts and balance snapshots](../evidence/safe.json) · [Raw XDR and simulation](../evidence/safe-archive.json)

The [put-only delivery contract](../delivery/src/lib.rs) changes the recipient of the first VSTK transfer. At exercise the buyer sends 1 VSTK to the contract, which reserves it for the original writer and releases the full 120 VUSD to the buyer in the same transaction. The writer claims the token separately. Anyone may relay that claim, but the contract fixes its recipient and allows exactly one release.

| Testnet ledger | Observed action | Buyer VSTK | Buyer VUSD | Contract VSTK |
|---|---|---:|---:|---:|
| [6,443,286](https://horizon-testnet.stellar.org/transactions/4486453caf61cb3b9e7681ec8e6bf1907f82c1765e004dbecc8ea856ff00d266) | Writer locks 120 VUSD | 10 | 1,000 | 0 |
| [6,443,287](https://horizon-testnet.stellar.org/transactions/123613cd83e0f44ea2d073bb373b385d5d01eab6b23caf4ba7b3a5fb8c93d1a7) | Buyer pays 4 VUSD | 10 | 996 | 0 |
| [6,443,288](https://horizon-testnet.stellar.org/transactions/d3c5e0234ad24a2a1f975301d204a8ccde02755748c6dd303bd568d76ef326cd) | Buyer exercises before expiry without a writer trustline | 9 | 1,116 | 1 |
| 6,443,288 | Unsigned claim preflight reports missing trustline | 9 | 1,116 | 1 |
| [6,443,289](https://horizon-testnet.stellar.org/transactions/282a2b2ba2b99d6ac84ecbfda4283c7fccc218dc5ad0112ae5d7a3c8afe3c932) | Writer opens the VSTK trustline | 9 | 1,116 | 1 |
| 6,443,295 | After expiry, the claim remains outstanding | 9 | 1,116 | 1 |
| [6,443,296](https://horizon-testnet.stellar.org/transactions/fcdb2ccdc096ad639335adaccdf1143a3cfeda26dea337c53342d01e7e165fd7) | Buyer relays the claim and only the writer receives VSTK | 9 | 1,116 | 0 |

For this test the exercise window closed at 23:08:49 UTC. The snapshot at 23:08:54 UTC showed `DeliveryPending`. At 23:08:59 UTC the claim moved only 1 VSTK to the writer, leaving both escrow balances at zero. The buyer's payment was already complete. The technical distinction is the timing of the payment relative to the writer's ability to receive the token. Neither trade changes the strike or charges a second premium.

## Verify the evidence

Use Node.js 24 and `npm ci` in the project root. Both commands are read-only.

```sh
node network/check-trustline.mjs --online
node network/check-trustline.mjs --safe --online
```

Omit `--online` for an offline consistency check. The verifier decodes signed envelopes, transaction results, ordered events and snapshots. Each snapshot uses one `getLedgerEntries` call for the ticket, trustlines and escrow balances. An absent trustline is encoded as `null`, distinct from a zero balance.

Online mode checks all nine transactions in the first run, or all ten transactions in the delivery run, against Testnet RPC. It also checks the deployed WASM, final balances and ticket. For Delivery it confirms the post-expiry ledger time and aggregate reserves, then simulates a second claim and expects `NoPendingDelivery` (#10).

The two failed preflights were unsigned RPC simulations. They have no transaction hash, network fee or committed state change. The archived simulation diagnostics and intermediate state reads are observations, not signed records of ledger history. A live verifier can no longer reproduce the original failure against the changed state. To reproduce it, start a fresh run. Testnet history may expire.

## Reproduce with new accounts

The following commands **submit public Testnet transactions** and require no wallet. Run only the desired experiment. V1 uses the archived WASM. Vela Delivery requires the Rust and Stellar build tools described in the README.

```sh
node network/trustline.mjs --testnet
```

```sh
stellar contract build --locked --package vela-delivery --no-default-features --out-dir target/control
stellar contract build --locked --package vela-delivery --out-dir target/consent
stellar contract build --locked --package vela-delivery
node network/trustline.mjs --safe --testnet
```

Each experiment generates temporary keys in memory and requests free test funds through Friendbot. It prints a new directory under `runs/`. Append `--dir=PATH` to the corresponding verifier to check that run. Delivery deliberately uses a 45-second exercise window to demonstrate a later claim. Network delays can prevent a new run from reaching exercise in time.

**Limits.** Delivery defers receipt for the writer. It cannot force anyone to authorize a trustline. If the writer never becomes eligible, the VSTK remains reserved. Issuer freezes, revoked authorizations, contract storage archival and network outages can still impede transfers. These experiments test a single missing writer trustline. They provide no assurance of commercial liquidity, issuer solvency or production readiness.

