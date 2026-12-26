# What happens if the put writer cannot receive the token?

**The holder must exercise before expiry. The writer can receive the tokens later.** In Vela’s physical put, the holder delivers the full lot to the contract and receives the fixed strike in the same transaction. The contract reserves that quantity for the original writer. Anyone can trigger delivery as soon as the writer can receive it, before or after expiry.

## What changed on Stellar Testnet

The holder paid 4 VUSD for the right to sell 1 VSTK for 120 VUSD. Both assets were test tokens.

### The issuer changed permissions after purchase

In the [issuer trial](../evidence/issuer.json), the holder, writer and contract were all authorized for VSTK at purchase. The issuer [revoked the writer’s authorization][revoke]. Five seconds later, the holder [exercised for 120 VUSD][reserve]. A delivery simulation returned Stellar Asset Contract error `#11`. At ledger 6,451,034, five seconds after expiry, the writer was still ineligible and the contract still reserved 1 VSTK. The issuer then [restored authorization][restore] and the holder [relayed delivery][release]. Delivery left the holder’s balances unchanged.

The same trial tested the limits. When the issuer revoked the holder’s or the contract’s VSTK authorization separately, each exercise simulation failed with `#11`. The [recorded authorization states](../evidence/issuer-archive.json) distinguish the affected addresses. The error code alone cannot.

### The writer started without a trustline

The [two trustline runs](TRUSTLINE.md) used separate accounts, issuers, deployments and exercise windows.

| Contract | What happened without a writer trustline |
|---|---|
| [Direct exchange](../contract/src/lib.rs#L269-L280) | The exercise simulation returned Stellar Asset Contract error `#13`. The holder [exercised successfully][direct] after the writer opened a trustline. |
| [Vela Delivery](../delivery/src/lib.rs#L271-L314) | The holder [received 120 VUSD][paid] before the writer opened a trustline. Only the delivery simulation returned `#13`. After the writer opened the trustline, the holder [relayed delivery][claimed] ten seconds after expiry. Only the writer received VSTK. |

The failed simulations were unsigned. The [reserve check](../delivery/src/lib.rs#L140-L157) accounts for obligations across tickets. The [expiry refund](../delivery/src/lib.rs#L329-L338) accepts only open or sold tickets, so a pending delivery cannot also return the strike.

## Closest comparisons

The [Full Orbit ideas](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/ideas) invite both tokenized asset exits and options venues. The [event gallery](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/build?sort=recent) listed submissions as private during this review. The first four projects below identify Full Orbit in their own repositories. Their submission status remains unconfirmed.

| Project | How settlement works |
|---|---|
| [Flint Protocol][flint] | Its [physical puts][flint-ex] also pay from a vault without reading an oracle. The exercisable quantity [decays over time][flint-decay]. Writers share net proceeds pro rata and [authorize withdrawal][flint-withdraw]. Vela fixes the lot and assigns it to one writer per ticket. |
| [Pawn Ticket][pawn] | A borrower can recover collateral even when the ticket holder cannot receive cash. The contract [tries the repayment][pawn-repay] and records any failed delivery for [holder-authorized collection][pawn-collect]. Vela always reserves the underlying at exercise and leaves delivery to a separate call. |
| [Writ][writ] | At or after expiry, an oracle price [sets the payoff][writ-ex]. The holder burns option tokens. A [put pays the positive difference][writ-math] between strike and settlement price in collateral. The holder need not deliver the underlying. |
| [OrbitSpread][orbit] | At or after expiry, the configured oracle authorizes a spot price. The contract [splits capped margin][orbit-settle] between internal balances. Each owner can [withdraw collateral][orbit-withdraw] separately. |
| [Zenith][zenith] | A long position requires a settlement price and an exercise window starting at expiry. The holder receives positive intrinsic value in the collateral token. |
| [Roster Finance on Solana][roster] | The public code already shows [put delivery into a vault][roster-ex] and [permissionless settlement to writer accounts][roster-accounts]. Its [writer settlement][roster-settle] waits for effective expiry and calculates each writer’s share. |

## What the public records establish

On 26 December 2026, Horizon showed successful Testnet calls for Flint’s [exercise][f1] and [withdrawal][f2] on series 318, Writ’s [settlement][w1] and [exercise][w2] on series 11, and OrbitSpread’s [spread settlement][o1]. Flint’s example was a call. Writ’s put paid zero. Pawn Ticket’s [repayment][p1] event recorded `delivered = false` for loan 3. Two ledgers later the holder [collected 62 TESTUSD][p2].

The transaction links show individual calls. We checked the public transaction envelopes and read Testnet RPC events for Flint, Writ and Pawn Ticket. We did not match peer deployments to the linked source revisions. Testnet history can expire.

Stellar already documents [recording an amount for later collection][guide] and [retrying failed payouts][fallback]. The practical limit is [asset authorization][auth]. The holder and contract still need permission to move their respective assets. If the writer never becomes eligible, the lot may remain in custody indefinitely. Maintaining or restoring archived storage remains necessary.

[revoke]: https://horizon-testnet.stellar.org/transactions/4771d3e024f6a04661c6794f2cd616cbc553d5d64cce16e9dc036f3c94397927
[reserve]: https://horizon-testnet.stellar.org/transactions/7d5219e3944af93d2d2a61e7bcbb6d907130b558fe671a8a5d6568b57f2c73a5
[restore]: https://horizon-testnet.stellar.org/transactions/26d693a094106d43a8da6740b874962282c4b0b49884174d335c337b758dbae4
[release]: https://horizon-testnet.stellar.org/transactions/dad33eceba57683a35ed0ee96d0f70bfdc26aa0843c15ec3b8e4a70159342e7a
[direct]: https://horizon-testnet.stellar.org/transactions/0023fcc945065f1bc68301c6cb9a31ddd468d420480e2315d3212f98bb97580b
[paid]: https://horizon-testnet.stellar.org/transactions/d3c5e0234ad24a2a1f975301d204a8ccde02755748c6dd303bd568d76ef326cd
[claimed]: https://horizon-testnet.stellar.org/transactions/fcdb2ccdc096ad639335adaccdf1143a3cfeda26dea337c53342d01e7e165fd7
[flint]: https://github.com/moudybk1/flint/blob/1bc49cf736ebf189b2dc4e1d32c9bd775bbc0af7/README.md#L1-L9
[flint-ex]: https://github.com/moudybk1/flint/blob/1bc49cf736ebf189b2dc4e1d32c9bd775bbc0af7/contracts/flint_market/src/lib.rs#L449-L523
[flint-decay]: https://github.com/moudybk1/flint/blob/1bc49cf736ebf189b2dc4e1d32c9bd775bbc0af7/contracts/flint_market/src/accounting.rs#L104-L126
[flint-withdraw]: https://github.com/moudybk1/flint/blob/1bc49cf736ebf189b2dc4e1d32c9bd775bbc0af7/contracts/flint_market/src/lib.rs#L525-L549
[pawn]: https://github.com/dnxcore/pawn-ticket/blob/b513bde3e5934d4af9051d5e1ec84ec60b6f64ef/README.md#L76-L79
[pawn-repay]: https://github.com/dnxcore/pawn-ticket/blob/b513bde3e5934d4af9051d5e1ec84ec60b6f64ef/contracts/pawn-shop/src/lib.rs#L158-L190
[pawn-collect]: https://github.com/dnxcore/pawn-ticket/blob/b513bde3e5934d4af9051d5e1ec84ec60b6f64ef/contracts/pawn-shop/src/lib.rs#L209-L228
[writ]: https://github.com/caxtonacollins/writ/blob/d1b5ce10441e5c9377f589d214962a3d4ab29b94/README.md#L1-L7
[writ-ex]: https://github.com/caxtonacollins/writ/blob/d1b5ce10441e5c9377f589d214962a3d4ab29b94/contracts/options-market/src/lib.rs#L255-L304
[writ-math]: https://github.com/caxtonacollins/writ/blob/d1b5ce10441e5c9377f589d214962a3d4ab29b94/contracts/options-market/src/math.rs#L59-L66
[orbit]: https://github.com/syk808/orbitspread/blob/93f3662e84b41ad325f16ab0fbc81114d2facf2a/README.md#L1-L7
[orbit-settle]: https://github.com/syk808/orbitspread/blob/93f3662e84b41ad325f16ab0fbc81114d2facf2a/contracts/orbitspread/src/lib.rs#L643-L709
[orbit-withdraw]: https://github.com/syk808/orbitspread/blob/93f3662e84b41ad325f16ab0fbc81114d2facf2a/contracts/orbitspread/src/lib.rs#L332-L356
[zenith]: https://github.com/Zenith-options/contracts/blob/4cd7ebdfb2b2fc910affc6f87b49748735c4a7be/options_market/src/lib.rs#L1205-L1264
[roster]: https://hackathons.solana.com/hackathons/stocklana/projects/a3436f56-dc4f-4454-9405-533b48823a52
[roster-ex]: https://github.com/CryptoInnovators/roster-stock-options/blob/4c6b41b0a2ee7bf89520f831811b3c9767e2b434/programs/roster_finance/src/instructions/exercise.rs#L86-L108
[roster-accounts]: https://github.com/CryptoInnovators/roster-stock-options/blob/4c6b41b0a2ee7bf89520f831811b3c9767e2b434/programs/roster_finance/src/instructions/settle.rs#L17-L43
[roster-settle]: https://github.com/CryptoInnovators/roster-stock-options/blob/4c6b41b0a2ee7bf89520f831811b3c9767e2b434/programs/roster_finance/src/instructions/settle.rs#L76-L128
[f1]: https://horizon-testnet.stellar.org/transactions/df216dccf6c723e834aa900d23530f97f24044b23817575514efb739cae2a18a
[f2]: https://horizon-testnet.stellar.org/transactions/4e4380d2f4ca1fda8a92ee90d45ba1d11b9ae7cb57ac7fae18f8a5e7392148f0
[w1]: https://horizon-testnet.stellar.org/transactions/1ca27c96491cb8d019784fd4d320a46183290ef22b567a718979624b14e61d09
[w2]: https://horizon-testnet.stellar.org/transactions/29a057a8d956716e9e030a7f644968137239897c0d38237224e6cdcc85499193
[o1]: https://horizon-testnet.stellar.org/transactions/79fa805758a6f20d29a1109d091752c1f621e6f89e0fbefe22a76c2f2e2642ea
[p1]: https://horizon-testnet.stellar.org/transactions/bcc438aa895847393c1e231df42235a6b2d405be99b162fe24908942b8080d6e
[p2]: https://horizon-testnet.stellar.org/transactions/2827a5ad9ad778633518837f15bb56b0e731f8999b02759ec004bb9e43a9e0c8
[guide]: https://developers.stellar.org/docs/build/guides/tokens/pay-out-from-a-contract#record-and-claim
[fallback]: https://developers.stellar.org/docs/build/guides/tokens/pay-out-from-a-contract#try-and-record
[auth]: https://developers.stellar.org/docs/build/guides/tokens/pay-out-from-a-contract#recipient-states
