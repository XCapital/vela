# Vela speaker notes

## 1. Vela

A trading desk wants to protect one lot through the weekend. With Vela, it can decide whether to sell at a price another party has already funded. We use fictional assets throughout this demonstration.

### Sources

- <https://dorahacks.io/hackathon/stellar-hacks-full-orbit/ideas>

## 2. A weekend drop from 120 to 96 VUSD

At 96 the holder delivers one VSTK to receive 120 VUSD. The difference of 20 is relative to an unprotected sale. Against selling on Friday for 120, the premium costs four. These are illustrative prices for test assets. The contract does not read the scenario price.

### Sources

- <https://www.optionseducation.org/strategies/all-strategies/protective-put-married-put>
- Vela demo, Trade screen and docs/QUOTES.md

## 3. Who takes the other side?

The first audience is an inventory desk already holding a transferable asset. The second side must actually be willing to acquire it. A writer can lose much more than the premium and has to tie up the full strike. We have no live quoting partner or evidence of willingness to pay.

### Sources

- <https://www.optionseducation.org/strategies/all-strategies/cash-secured-put>
- <https://www.optionseducation.org/strategies/all-strategies/protective-put-married-put>

## 4. What if the issuer changes permissions?

This is an issuer authorization test with existing trustlines. An earlier direct swap control tested a missing writer trustline. Here the eligible seller transfers to an eligible contract. A suspended seller or vault still stops exercise. We never infer the offending account from the error number alone.

### Sources

- <https://developers.stellar.org/docs/build/guides/tokens/pay-out-from-a-contract>
- <https://stellar.expert/explorer/testnet/tx/859adcf204e9ba0bd282d8d1c49834d44aa1adcbc23538a6fc521b484948e4dd>
- <https://stellar.expert/explorer/testnet/tx/8981691a92c660cf6109d260e059dc703606ba5a6daf0354d09799631ec28172>
- <https://stellar.expert/explorer/testnet/tx/7d5219e3944af93d2d2a61e7bcbb6d907130b558fe671a8a5d6568b57f2c73a5>

## 5. The writer’s claim survives expiry

The exercise took place 50 seconds before expiry. A state read five seconds after expiry confirmed that the writer remained restricted. Ten seconds after expiry the issuer restored the permission. Five seconds later, the buyer relayed the writer’s claim. A second claim simulation failed. Vela cannot promise an issuer will restore access.

### Sources

- <https://stellar.expert/explorer/testnet/tx/7d5219e3944af93d2d2a61e7bcbb6d907130b558fe671a8a5d6568b57f2c73a5>
- <https://stellar.expert/explorer/testnet/tx/26d693a094106d43a8da6740b874962282c4b0b49884174d335c337b758dbae4>
- <https://stellar.expert/explorer/testnet/tx/dad33eceba57683a35ed0ee96d0f70bfdc26aa0843c15ec3b8e4a70159342e7a>
- evidence/issuer-archive.json and docs/ISSUER.md

## 6. One lot at a fixed price until the deadline

Roster already separates exercise and writer settlement. Stellar documents deferred payouts. Our contribution is the full fixed-lot obligation plus evidence of exactly when a permission change stops payment. Three synthetic readings protect local quote entry. The contract enforces a premium cap. No live oracle is claimed.

### Sources

- <https://github.com/moudybk1/flint/blob/1bc49cf736ebf189b2dc4e1d32c9bd775bbc0af7/contracts/flint_market/src/accounting.rs>
- <https://github.com/caxtonacollins/writ/blob/d1b5ce10441e5c9377f589d214962a3d4ab29b94/contracts/options-market/src/lib.rs#L255-L304>
- <https://hackathons.solana.com/hackathons/stocklana/projects/a3436f56-dc4f-4454-9405-533b48823a52>

## 7. Would a desk pay for this protection?

The first pilot must stop if either the trade or custody is prohibited. We need overlapping bids and asks from actual counterparties and a recovery policy for a permanently ineligible writer. The current proof covers Stellar Testnet only. Open the issuer controls tab and verify the signed transactions without a wallet.

### Sources

- <https://stellar.org/blog/foundation-news/stellar-2026-year-in-review>
- <https://stellar.expert/explorer/testnet/contract/CCFKOLERQIUWNAX5QGMR4HM5UTJFR6JVFFZBOC5IE2V5ERSNDBVVVNIP>
- docs/MARKET.md
