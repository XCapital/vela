# Can the issuer stop exercise after the holder pays?

**Yes. On 26 December 2026, a signed exercise failed on Stellar Testnet after the administrator withdrew consent.** The holder kept the token, the contract kept the strike and the writer kept the premium. When the administrator approved the same ticket again, a fresh exercise paid 120 VUSD even though the writer still could not receive VSTK.

[Signed deployment][deploy] · [Contract explorer][vault] · [Transactions and balances](../evidence/consent.json) · [Raw XDR and diagnostics](../evidence/consent-archive.json) · [Deployed WASM](../evidence/consent.wasm)

**Testnet contract** `CDWN5DBJW5JF764U5H5DUZ33TS5CI6QD7Z6E2JZD2Q3GIMJCZBZCK6CL`

**WASM SHA-256** `fcdbd494c987ecf0b32422b5e5ec7d0a43d455d8291bc0d2d766fe27f15106ef`

## Two permissions control different actions

This [consent contract](../delivery/src/consent.rs#L26-L43) looks up the current administrator of the underlying VSTK Stellar Asset Contract (SAC). In this run the test issuer held that role. A caller cannot nominate the authority. The [administrator authorizes](../delivery/src/consent.rs#L53-L103) the ticket ID, buyer, decision, writer, quantity, strike, premium and expiry. The contract stores the latest decision by ticket and emits the full terms.

Both [purchase](../delivery/src/lib.rs#L249-L270) and [exercise](../delivery/src/lib.rs#L275-L297) require approval for this buyer from the current admin before transfers. A replacement admin would have to approve again. Separately, Stellar checks each transfer. The writer needs VSTK authorization to receive the token. Exercise sends it to the contract, so the writer can remain restricted during an approved sale.

## Ticket 1 in ledger order

The archive contains **15 signed transactions, 14 successful and one failed**. Five set up the accounts, assets and [deployment][deploy] at ledgers 6,455,179 through 6,455,183. Both parties retained their trustlines. The holder and contract remained authorized for VSTK. All times are UTC.

| Ledger | Action and result |
|---|---|
| 6,455,184–6,455,186 | The writer [locked 120 VUSD][write], the admin [approved][approve] and the holder [paid 4 VUSD][buy] for the right to sell 1 VSTK. |
| [6,455,187][restrict] | The issuer revoked the writer’s VSTK authorization. |
| [6,455,188][withdraw] | The admin withdrew ticket consent. |
| [6,455,189][failed] | At 15:40:05 the signed exercise failed. The ticket stayed `Sold` with 120 VUSD reserved. The holder retained 10 VSTK and 996 VUSD. The attempt consumed a sequence number and cost 14,689 stroops in test XLM. |
| [6,455,190][allow] | The admin restored ticket consent. The writer remained restricted. |
| [6,455,191][pay] | At 15:40:15 the holder delivered 1 VSTK into escrow and received 120 VUSD atomically. Balances became 9 VSTK and 1,116 VUSD. |
| 6,455,208 | [A read](../evidence/consent.json#L653-L696) at 15:41:40, five seconds after expiry, showed `DeliveryPending` and 1 VSTK reserved. |
| [6,455,209][restore]–[6,455,210][claim] | The issuer restored writer authorization. The holder relayed delivery at 15:41:50. Only the writer received VSTK. Both reserves fell to zero. |

## How to interpret error #12

The [denied exercise](../evidence/consent.json#L182-L193) has a [raw result and diagnostic trace](../evidence/consent-archive.json#L53-L82). The result identifies a failed invocation (`txFailed`, `invokeHostFunctionTrapped`). The [verifier](../network/consent-audit.mjs) checks the more specific evidence.

- The trace names `exercise_safe`, ticket 1 and the buyer. It attributes error 12 to Vela, where [`ConsentRequired`](../delivery/src/consent.rs#L30-L43) means the approval check failed. The first four diagnostic events match the unsigned exercise probe.
- The failed call recorded zero ledger writes and zero contract events. [Snapshots before and after the failure](../evidence/consent.json#L386-L562) show unchanged asset balances, ticket and reserves.
- The signed decisions changed the same stored approval from true to false and back. The next exercise used the same operation bytes, including buyer authorization, in a new transaction with the next sequence number.

The [recorder](../network/issuer.mjs) prepares and signs while consent is active, then submits after withdrawal. The [saved `preparedHash`](../evidence/consent.json#L384) matches the failed transaction. Ledger order establishes when the withdrawal and failure took effect. The hash alone cannot date the signature.

Three additional [unsigned RPC simulations](../evidence/consent.json#L274-L287) changed no balances and incurred no fees. Exercise returned Vela #12 at ledger 6,455,188. Delivery returned VSTK SAC #11 (deauthorized balance) at 6,455,191. A repeat delivery returned Vela #10 (no pending delivery) at 6,455,210. These observations and historical snapshots depend on RPC. The linked ledger headers commit transaction results without authenticating the diagnostic text.

## Check the records

Use Node.js 24 and `npm ci` in the repository root. Both checks are read-only. For a network using an HTTPS proxy and system trust store, set `NODE_USE_ENV_PROXY=1` and `NODE_USE_SYSTEM_CA=1` before the online check.

```sh
node network/check-issuer.mjs --consent
node network/check-issuer.mjs --consent --online
```

Expect `14 SUCCESS, 1 FAILED`, 32 linked headers, 12 snapshots and 3 unsigned preflights. The expected failure is part of a passing run. The [offline check](../network/check-issuer.mjs) tests consistency across signed envelopes, results, headers, decision events, balances and diagnostics. It has no external reference for the final header.

Online mode compares the final header, transactions, diagnostics and deployed code with Testnet RPC. It ignores node-specific execution time. It checks the current SAC admin, decision, claimed ticket and zero reserves, then simulates another claim. Recreating the earlier permission changes requires a fresh run.

In a separate check, Horizon returned matching hashes, ledger numbers, fees, envelopes and results for all 15 transactions. History retention, archival and Testnet resets can prevent later checks.

## Reproduce with new accounts

**A fresh run signs and broadcasts public Testnet transactions**, including an intentional failure. It uses temporary in-memory keys and Friendbot funds. Network delays can exhaust the 120-second window. Use the printed directory for verification.

```sh
node network/issuer.mjs --consent --testnet
node network/check-issuer.mjs --consent --online --dir=runs/consent-REPLACE_WITH_PRINTED_ISSUER
```

## What the holder still risks

If consent stays withdrawn through expiry, the [writer can reclaim the strike](../delivery/src/lib.rs#L333-L342) and retains the premium. [Local tests](../delivery-tests/src/consent.rs#L57-L72) cover administrator replacement and lapse. After exercise, the decision is closed. [Anyone can relay delivery](../delivery/src/lib.rs#L300-L318) only to the original writer, potentially after indefinite custody and storage restoration. The [separate issuer trial](ISSUER.md) tests blocked holder and contract transfers. This team-run experiment establishes no legal permission, commercial issuer approval or guaranteed [cash floor](MARKET.md).

[vault]: https://stellar.expert/explorer/testnet/contract/CDWN5DBJW5JF764U5H5DUZ33TS5CI6QD7Z6E2JZD2Q3GIMJCZBZCK6CL
[deploy]: https://horizon-testnet.stellar.org/transactions/691c323c667a37a86aada5f369b060e6793e00de7802e989835c592647dcb724
[write]: https://horizon-testnet.stellar.org/transactions/06279abd39ddaff4e23287fae5a6d273d64811bceaa59417c7fb5a163bc7bdcc
[approve]: https://horizon-testnet.stellar.org/transactions/d48b501ec52ddc08f1a56eda57c78032fdca33a1386db35874956b1804e98236
[buy]: https://horizon-testnet.stellar.org/transactions/0b89833ad95b84dc20d8133f2dd6ff48e4ecee7f0fa6eabd270f01a54af51c8f
[restrict]: https://horizon-testnet.stellar.org/transactions/b756d0d8c49bbeae1c42a9c6e8ba9d94d35c125f6925604776a58b4d85458d14
[withdraw]: https://horizon-testnet.stellar.org/transactions/d50931972aca7dbc8100fa43688f5f77ff5c5c6572e4860738a4c570bcfb0958
[failed]: https://horizon-testnet.stellar.org/transactions/f566d14f4899784ec85ece2667e833dd77e9ff6088dc1bc39ca17669fdb1b1a0
[allow]: https://horizon-testnet.stellar.org/transactions/387bb7722101c420d8ca99b7c3315b553b2215c7191f400e1a35bd71088e1539
[pay]: https://horizon-testnet.stellar.org/transactions/f257f0ae77b3b3da874f666ce669276dbbb0e279f005a7c7126b20c1741ed60d
[restore]: https://horizon-testnet.stellar.org/transactions/7ee707b22f966dd58bc818f3be50a0a7a4546d0a72e2632936f58aa13040bf9a
[claim]: https://horizon-testnet.stellar.org/transactions/c82fdb7ca915740ab117793b30e553a8c6c3dd4c58eb6078bf4256ec420fc360
