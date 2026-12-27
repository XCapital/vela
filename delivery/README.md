# Vela Delivery

**Featured deployment.** The default build enables `consent` and requires [ticket-specific approval](src/consent.rs) at purchase and exercise. Only an explicit `--no-default-features` build preserves the earlier [transfer control](../docs/ISSUER.md). See the [Testnet comparison](../docs/CONSENT.md).

The issuer in this run is VSTK’s current Stellar Asset Contract administrator. Only the current admin may call `decide` for a live Open or Sold ticket. The authorized arguments bind ID, buyer, approval, writer, quantity, strike, premium and expiry. A change to a different admin makes the saved approval insufficient. A denial never returns a paid premium. If the buyer cannot exercise before expiry, the writer can reclaim the strike. After exercise, neither a decision nor a reclaim can undo the payment or change the beneficiary. Stellar transfer rules still apply.

A put buyer needs to sell an asset before expiry. A classic Stellar account must have a trustline to receive an issued asset. If the writer can no longer receive that asset, a direct two-way swap can fail even when the writer has deposited enough cash. This standalone Soroban contract separates the writer's withdrawal from the buyer's exercise. It handles cash-secured puts only.

## Exercise and collection

In the example, the writer locks 120 VUSD. The buyer pays a 4 VUSD premium to the writer. On exercise the holder deposits one VSTK with the contract and receives 120 VUSD, for net proceeds of 116 VUSD before network costs. The writer can collect the VSTK later. Both assets are test tokens.

| Action | Required authorization | Final state | Base reserved | Quote reserved |
| --- | --- | --- | ---: | ---: |
| `write` | Writer | Open | 0 | 120 |
| `buy` | Buyer | Sold | 0 | 120 |
| `exercise_safe` | Holder, strictly before expiry | DeliveryPending | 1 | 0 |
| `claim_writer` | Anyone may relay | Claimed | 0 | 0 |

Only the exercise window closes at expiry. A pending delivery has **no claim deadline**. The writer must first be able to receive the asset. A failed claim preserves the original lot and its beneficiary. The function accepts only the ticket ID, never a destination account. A relayer cannot redirect delivery. A buyer can therefore relay the writer's claim after expiry.

An unsold ask may be cancelled by its writer before expiry. Unexercised lots in Open or Sold can be reclaimed from expiry onward. Both actions return the locked quote exclusively to the writer. A paid premium remains with the writer. Cancellation and reclaim are disabled after exercise.

## Accounting and failure modes

- The constructor fixes the base and quote contracts. Use verified Stellar Asset Contracts with exact seven-decimal transfers. A production deployment must verify issuer controls and IDs. The constructor checks only that the addresses differ.
- IDs cannot be reused. Verify the complete immutable terms with `read(id)` before signing. The purchase limit caps the total premium, and all monetary arguments are integer totals in the smallest token units. There are no price-feed calls, exercise fees, administrative sweeps or upgrade functions. Stellar network fees still apply.
- `read(id)` returns each ticket's reserves. `reserves()` returns aggregate outstanding liabilities. The contract checks asset balances against corresponding liabilities after transfers. Soroban rolls back both legs and reserve changes if either leg fails. A clawback deficit in one pooled asset stops transfers against that reserve until the balance is replenished. This can delay unrelated holders of that asset.
- `DeliveryPending` always means a completed exercise awaiting writer collection. It does not diagnose a missing trustline. Verify the account's trustline separately. The holder must have inventory and be able to receive the quote. The contract must be able to hold both assets. Issuer freezes, authorization changes, clawbacks, or an inaccessible original account can still prevent settlement or collection.
- Expiry uses ledger timestamps in Unix seconds, with a maximum term of 30 days. Storage TTL uses ledger counts. At creation and exercise, the ticket and contract request a TTL extension to the smaller of 1,200,000 ledgers and the network maximum when below half that target. Anyone can invoke `keep_alive(id)` to request the same extension. It cannot change expiry, balances, or the recipient. Monitor both the contract and the asset entries. Archive restoration and fees may be necessary. There is no automated maintenance service.
- The prototype has no external audit. Pending deliveries require monitoring. The contract never adds trustlines on behalf of an account.

## Reproduce from the repository root

```sh
stellar contract build --locked --package vela-delivery --no-default-features --out-dir target/control
stellar contract build --locked --package vela-delivery --out-dir target/consent
stellar contract build --locked --package vela-delivery
cargo build --locked -p delivery-tests --bin vela-check
cargo test --locked -p delivery-tests
target/debug/vela-check 1 120 4 7
```

The runner takes whole-unit quantity, total strike, total premium and optional duration in days. It executes the release WASM with simulated signers and local Stellar Asset Contracts. It checks both replay attempts, advances the host ledger clock one second past expiry, and verifies the claim. It revokes and restores the holder, contract and writer permissions in sequence. The runner also checks an exercise refusal before reapproval and confirms that an unused right returns the same strike with consent withdrawn or intact. It separately cancels an unsold offer and verifies that all balances return to their starting values. See the [consent tests](../delivery-tests/src/consent.rs). It never removes a trustline or submits transactions.

The [consent-enabled tests](../delivery-tests/src/consent.rs#L74-L148) exercise both sides of a reserve deficit on the featured WASM. A cash shortage blocks purchase and settlement. With two writers owed one and two tokens, reducing the vault balance from three to two blocks either withdrawal. Replenishment lets the eligible writer collect just their own lot. The restricted writer’s claim survives. These local runs model a cooperative test issuer replenishing funds. No automatic recovery or public Testnet clawback is claimed.

The [transfer-only control tests](../delivery-tests/src/tests.rs) separately cover a classic writer account without a base trustline, issuer restrictions and recovery, failed settlement rollback, multiple writers, replay, authorization and expiry boundaries. The missing-trustline test uses an issuer account for quote funding so that only the underlying trustline is absent. A separate test uses a revocable asset to verify collection after the issuer restores authorization.
