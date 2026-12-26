# What happens when the issuer revokes VSTK authorization after purchase?

**Transfer control experiment.** This deployment isolates Stellar token permissions. For the later contract that also checks consent for a specific trade, see [Trade consent](CONSENT.md).

**The buyer received 120 VUSD while the writer was barred from receiving VSTK.** The contract held 1 VSTK for the writer through expiry. Delivery succeeded only after the issuer restored the writer’s authorization. Revoking the buyer’s or contract’s VSTK authorization blocked exercise in separate unsigned simulations.

[Stellar Testnet contract](https://stellar.expert/explorer/testnet/contract/CCFKOLERQIUWNAX5QGMR4HM5UTJFR6JVFFZBOC5IE2V5ERSNDBVVVNIP) · [Transactions and balances](../evidence/issuer.json) · [Raw XDR, ledger headers and diagnostics](../evidence/issuer-archive.json) · [Delivery source](../delivery/src/lib.rs)

## One put, three restrictions

The issuer enabled `AUTH_REVOCABLE`. Both parties opened VSTK and VUSD trustlines. All four trustlines remained present throughout the trade. A zero VSTK balance for the writer means the trustline exists. The [missing-trustline experiment](TRUSTLINE.md) tests a different condition.

Ticket 1 covered 1 VSTK. The writer locked 120 VUSD and the buyer paid 4 VUSD once. The issuer changed one VSTK permission at a time. For accounts, it signed `SetTrustLineFlags`. For the contract, it signed `set_authorized` on the VSTK Stellar Asset Contract (SAC). VUSD permissions stayed enabled.

| Testnet ledger | Committed transaction or observation | Unsigned RPC simulation |
|---|---|---|
| [6,451,011](https://horizon-testnet.stellar.org/transactions/d4a88baa4f825ebd55e05e06e5d49c519cc28ed7d7c9dacc86dc1e7b359c77ee) | Issuer and both parties sign the account and trustline setup | |
| [6,451,016](https://horizon-testnet.stellar.org/transactions/5a4d7e75e4666771be043b6161c8be08c2f09ee6a68a7c0f9f33d412beedc3ba) | Writer locks 120 VUSD | |
| [6,451,017](https://horizon-testnet.stellar.org/transactions/2ce6cf24cb8676c8a9d53a6c631bc766a7d7262ac7ecfd0331b94ce34e95557b) | Buyer pays 4 VUSD | |
| [6,451,018](https://horizon-testnet.stellar.org/transactions/859adcf204e9ba0bd282d8d1c49834d44aa1adcbc23538a6fc521b484948e4dd) | Issuer restricts the buyer | Exercise blocked at VSTK transfer, SAC #11 |
| [6,451,019](https://horizon-testnet.stellar.org/transactions/f85faec7e95871765e01aaa3b6ef495f67f182fb5a6f69166ee2e6c9127708a4) | Issuer restores the buyer | |
| [6,451,020](https://horizon-testnet.stellar.org/transactions/8981691a92c660cf6109d260e059dc703606ba5a6daf0354d09799631ec28172) | Issuer restricts the contract | Exercise blocked at VSTK transfer, SAC #11 |
| [6,451,021](https://horizon-testnet.stellar.org/transactions/5ba210ac0d223db13c69e6f53f58a4f67aff1b4f6995bcf86de906bcc62ab3a6) | Issuer restores the contract | |
| [6,451,022](https://horizon-testnet.stellar.org/transactions/4771d3e024f6a04661c6794f2cd616cbc553d5d64cce16e9dc036f3c94397927) | Issuer restricts the writer | |
| [6,451,023](https://horizon-testnet.stellar.org/transactions/7d5219e3944af93d2d2a61e7bcbb6d907130b558fe671a8a5d6568b57f2c73a5) | Buyer exercises, sends 1 VSTK into escrow and receives 120 VUSD | Claim blocked at VSTK transfer, SAC #11 |
| 6,451,034 | State read after expiry still shows 1 VSTK reserved and the writer restricted | |
| [6,451,035](https://horizon-testnet.stellar.org/transactions/26d693a094106d43a8da6740b874962282c4b0b49884174d335c337b758dbae4) | Issuer restores the writer | |
| [6,451,036](https://horizon-testnet.stellar.org/transactions/dad33eceba57683a35ed0ee96d0f70bfdc26aa0843c15ec3b8e4a70159342e7a) | Buyer relays the claim. Only the writer receives 1 VSTK | Second claim blocked, Vela #10 |

Exercise settled at 09:52:55 UTC. The exercise window closed at 09:53:45 UTC. At 09:53:50 UTC the ticket still read `DeliveryPending`. The issuer’s restoration reached the ledger at 09:53:55 UTC. Delivery followed at 09:54:00 UTC. Ledger timestamps establish transaction order. The recorder waits for the post-expiry read before it constructs and signs the restoration.

| Balances in VSTK / VUSD | Buyer | Writer | Contract | Contract reserves |
|---|---|---|---|---|
| After purchase and both blocked exercises | 10 / 996 | 0 / 884 | 0 / 120 | 0 / 120 |
| After exercise, through expiry and restoration | 9 / 1,116 | 0 / 884 | 1 / 0 | 1 / 0 |
| After delivery and the second claim simulation | 9 / 1,116 | 1 / 884 | 0 / 0 | 0 / 0 |

The buyer’s VUSD increase was 116 after the premium. Test XLM fees are separate. The buyer could relay the claim because the contract fixes the recipient to the original writer.

## Verify the run

With Node.js 24 and `npm ci` in the project root, run either read-only check.

```sh
node network/check-issuer.mjs
node network/check-issuer.mjs --online
```

Run `node --test network/issuer.test.mjs` to check the original archive and 11 deliberately altered copies in a temporary directory.

The [verifier](../network/check-issuer.mjs) checks the following records.

- **15 signed transactions.** It checks Testnet signatures, account sequences, issuer operations, SAC identities, the deployed address, authorization trees, transfer amounts and ordered events. The put uses the [archived Delivery WASM](../evidence/safe.wasm) with SHA-256 `e6dadd2aeb6b61631306cd78f42ca71f87b952b62dcc362e15ef16e4b99c5e63`.
- **26 linked ledger headers.** The transaction hash, result and application index must match the result set committed by each relevant header. The close times establish exercise before expiry and issuer restoration afterward.
- **14 snapshots.** Each uses one `getLedgerEntries` call for the ticket, both parties’ trustlines, both escrow balances, the issuer settings and contract storage. The verifier compares changed entries with transaction metadata. Before the first VSTK balance entry, contract authorization follows the issuer’s default because `AUTH_REQUIRED` is clear. The SAC stores an explicit flag after the first restriction.
- **4 unsigned simulations.** The verifier checks the calls, diagnostic origins and unchanged state before and after each probe. The first three errors came from the VSTK SAC with `balance is deauthorized`. Vela’s own error #11 means `ReserveDeficit`, so the number alone is ambiguous. Vela returned `NoPendingDelivery` (#10) on the repeat claim.

Offline checks establish internal consistency. Online mode compares the final header and every transaction with Stellar Testnet RPC, verifies the deployed code and current state, reads aggregate reserves and repeats the second-claim simulation. The header chain relies on the RPC endpoint as its online reference.

Simulations have no submitted transaction, fee or committed state change. Historical snapshots and diagnostic events are RPC observations. The live contract has since changed state, so reproducing the earlier rejections requires a new run. Testnet resets, history retention and state archival may limit future online checks.

## Reproduce with fresh Testnet accounts

The first command **submits public Stellar Testnet transactions**. It uses the archived WASM, generates temporary keys in memory and requests free test funds through Friendbot. It prints an isolated directory under `runs/`. The 90-second exercise window allows the experiment to test delivery after expiry. Network delays can cause the run to miss that window.

```sh
node network/issuer.mjs --testnet
node network/check-issuer.mjs --online --dir=runs/issuer-REPLACE_WITH_PRINTED_ISSUER
```

**Limits.** The writer may remain unable to receive VSTK indefinitely. Exercise still requires an eligible buyer, an eligible contract and working transfers in both assets. This run isolates VSTK permissions. It does not test VUSD restrictions, clawback, issuer solvency or production readiness.

## Repeat the claim from the browser

Under **Testnet proof → Transfer controls → Try a second claim**, select **Simulate on Testnet**. The browser sends the archived unsigned claim envelope to `simulateTransaction`. This evaluates the call in the current state without a signature, fee or commit. Vela checks the live ledger sequence, error and both diagnostic events against the archive. If RPC behavior changes or the records disappear, the page reports the mismatch or unavailability. This probe cannot establish the earlier blocked scenarios after authorization has been restored.
