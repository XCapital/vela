# Who can stop a sale, and who can collect later?

**Selling now for 120 VUSD covers the [110 VUSD bill](MARKET.md).** Vela gives a holder who chooses to wait a right to sell a fixed lot before expiry. The right depends on continuing approval. If the holder exercises while the writer cannot receive the asset, the contract can pay the holder and reserve the lot for that writer.

The useful test for an issuer is to **keep the writer restricted and change only consent for the sale**. A transfer check alone would miss a veto while the vault remains eligible. A direct swap would reject both attempts. Vela rejected the first attempt, funded the second against the token, and delivered later to one fixed recipient. The [signed refusal and payment](CONSENT.md) make that distinction testable. It is a choice for issuers that permit custody under those conditions. A blanket freeze or a requirement for immediate delivery rules it out.

## What changes the result on Stellar Testnet?

| Test | What happened |
|---|---|
| [Consent for this ticket](CONSENT.md) | The writer’s VSTK authorization stayed off across two signed attempts. With consent withdrawn, exercise failed. With consent restored, the same holder delivered 1 VSTK and received 120 VUSD. Delivery to the writer followed after expiry and restoration of the writer’s authorization. |
| [Transfer permissions only](ISSUER.md) | Revoking the holder’s or contract’s VSTK authorization separately blocked exercise in unsigned simulations. With only the writer restricted, [exercise succeeded][reserve] and [delivery waited][release]. This deployment had no ticket consent check. |
| [Missing writer trustline](TRUSTLINE.md) | [Direct exchange](../contract/src/lib.rs#L269-L280) failed in simulation until the writer opened a trustline. In a separate deployment, Vela [paid the holder][paid] before the writer opened one. Only the delivery simulation failed. The holder [relayed delivery][claimed] after expiry. |

These runs used separate accounts and deployments. Stellar already documents [later collection][guide] and [retrying failed payouts][fallback]. Vela combines [approval by the current asset administrator](../delivery/src/consent.rs#L26-L43), [exercise without a spot price](../delivery/src/lib.rs#L275-L297) and [delivery to one fixed writer](../delivery/src/lib.rs#L300-L318). The writer may wait indefinitely. Escrow requires [transfer permission][auth] and storage upkeep.

## Which problem does each project solve?

The [Full Orbit prompts](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/ideas) invite both tokenized asset exits and options venues. The [event gallery](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/build?sort=recent) listed submissions as private during review. These are public technical comparisons. Submission, acceptance and judging outcomes remain unverified.

**Afterhours offers an immediate sale.** Its [desk checks][after-code] seller and desk eligibility, the quote and available funds. In a [failed Testnet sale][after-denied] the desk was authorized and the seller was ineligible. One ledger later, a [different holder][after-sale] sold 2,000 MOCKFUND for 1,998 TESTUSD. That is a useful alternative for cash today. Vela commits a future purchase price and checks the same holder’s ticket again at exercise.

**Sideriq buys protection with the asset.** Its [purchase logic][sid-code] matches put size to the amount received. In [one transaction][sid-buy], `plan_run.received` and `offer_filled.qty` both equal 136216, or 0.0136216 TGOLD. Position 54 cost 0.5310959 TESTUSD in premium. That record establishes the purchase. Vela’s test starts from inventory already held and follows the put through delivery.

**Ombrelle uses put proceeds to repay debt.** Its [policy][omb-code] caps repayment at proceeds earned. A [partial sale of put 378][omb-sale] raised 1.9170463 Testnet USDC. Five seconds later, the same account [repaid that amount][omb-repay] in the team’s test pool. The authors also [report one external tester][omb-user] and [compare immediate debt repayment][omb-replay]. Vela’s [weekly examples](WEEKLY.md) measure hypothetical shortfalls. We have no equivalent evidence of an outside user choosing Vela.

## How other contracts settle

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

We checked individual Stellar Testnet transactions using Horizon and read RPC events for Ombrelle, Sideriq, Afterhours, Flint, Writ and Pawn Ticket on 26 December 2026. We did not match peer deployments to source revisions or run their builds. Testnet history can expire.

[reserve]: https://horizon-testnet.stellar.org/transactions/7d5219e3944af93d2d2a61e7bcbb6d907130b558fe671a8a5d6568b57f2c73a5
[release]: https://horizon-testnet.stellar.org/transactions/dad33eceba57683a35ed0ee96d0f70bfdc26aa0843c15ec3b8e4a70159342e7a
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
[after-code]: https://github.com/Dotman-Bei/afterhours/blob/e80480b5ab15af21751e6d5371bce3a096aa9446/contracts/desk/src/sell.rs#L23-L44
[after-denied]: https://horizon-testnet.stellar.org/transactions/ca6f98c7d8e33250de27f4fbb94a70e4851235a2f81841391bd91de8d4d20d09
[after-sale]: https://horizon-testnet.stellar.org/transactions/462661fffdcc86659c154795f6f1361d3d511785d044e0d3aa33ef85523aaf47
[sid-code]: https://github.com/murat48/Sideriq/blob/e3fc30e1860895669c7764ee93d75aae42007c29/contracts/stellar/contracts/auto_buy/src/lib.rs#L599-L632
[sid-buy]: https://horizon-testnet.stellar.org/transactions/5f7a0f76c62718cef7565d6f5cfbc4471061f341d109bd47e695663b1ec7e950
[omb-code]: https://github.com/Wilivms/ombrelle/blob/a2c7e774dfaf8cd4394408c6e225b38f120b23ba/contracts/ombrelle_policy/loan_guard/src/lib.rs#L371-L385
[omb-sale]: https://horizon-testnet.stellar.org/transactions/709ef66beb30bbe5462723d90e5797af75bb103dcccb9d2d98fc0ad444bd0408
[omb-repay]: https://horizon-testnet.stellar.org/transactions/9f9c175949b4f1650e1c1ccc42c2fd08acef7bbdbb9c1773289c8305855d547f
[omb-user]: https://github.com/Wilivms/ombrelle/blob/a2c7e774dfaf8cd4394408c6e225b38f120b23ba/docs/users.md#L1-L13
[omb-replay]: https://github.com/Wilivms/ombrelle/blob/a2c7e774dfaf8cd4394408c6e225b38f120b23ba/docs/replay-loans.md#L5-L30
