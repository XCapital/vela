# Vela

**Keep the upside. Lock a sale price for the whole lot on Stellar.** No loan, margin call or price feed at exercise. If only the option writer loses permission to receive the token, the authorized vault can still pay the eligible holder. The writer must wait for permission.

## The trade

A trading desk wants to hold inventory through the weekend but may need to sell by Monday. Selling on Friday gives up the upside. A limit order at 120 may never fill. Borrowing leaves the desk exposed to the price drop.

A willing buyer locks 120 VUSD on Soroban and receives a premium of 4. The desk now has the right to sell one transferable VSTK for 120 before expiry. If the market falls to 96, exercising leaves **116 after the premium**, 20 more than a Sunday sale and 4 less than selling on Friday. At 144, a market sale would leave 140. These examples exclude fees. The writer accepts the downside at an effective cost of 116.

## What we proved on Stellar

The put covers the full lot through the last second before expiry. New quotes pause when local price checks fail. A purchased right needs no spot price to settle.

In our issuer trial both VSTK trustlines stayed open. Restricting the holder or the vault stopped exercise in separate unsigned simulations. Restricting only the writer allowed the eligible holder to transfer 1 VSTK and receive 120 VUSD in one [Testnet transaction](https://stellar.expert/explorer/testnet/tx/7d5219e3944af93d2d2a61e7bcbb6d907130b558fe671a8a5d6568b57f2c73a5). The token stayed reserved for the original writer past expiry. After the issuer restored permission, the holder [triggered delivery](https://stellar.expert/explorer/testnet/tx/dad33eceba57683a35ed0ee96d0f70bfdc26aa0843c15ec3b8e4a70159342e7a). Both reserves fell to zero. A second claim failed in simulation.

**Testnet contract** `CCFKOLERQIUWNAX5QGMR4HM5UTJFR6JVFFZBOC5IE2V5ERSNDBVVVNIP`

## Reproduce it

Use Node.js 24. From the repository root run `npm ci` and `npm run replay`. Open http://127.0.0.1:3000/#proof/issuer and choose **Verify 15 transactions**. Then choose **Simulate on Testnet** to test a second claim. The README covers clean builds, fresh local WASM execution and full evidence verification. The English demo shows the trade at 0:00 and the Testnet evidence at 0:57.

## Scope

VSTK and VUSD are fictional Testnet assets. The browser uses simulated prices and counterparties. The 96 price illustrates a decision and never enters the contract. The Testnet script requested a 90-second window. The write reached the ledger with 85 seconds left. No wallet is needed to review it.

Roster Finance inspired the funded trade. Our own Soroban implementation separates an expiring right from a surviving, non-redirectable delivery obligation. The pilot would need issuer approval for the economic sale and custody, two-sided quotes and a security review. No issuer partnership, real asset support or customer adoption is claimed.
