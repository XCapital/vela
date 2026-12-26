# Vela | Protected Exit

**Keep the upside. Lock a sale price without borrowing.** A cash-secured put on Stellar lets an eligible holder sell a whole lot before expiry. The issuer can stop that specific sale. If the sale is approved but the writer cannot yet receive the token, the vault pays the holder and reserves the lot for the writer.

## A desk needs 110 by Monday

Sell today at 120 and the bill is covered, but the upside is gone. A limit order may never fill. Borrowing leaves the price exposure and adds debt.

With Vela, an inventory buyer locks 120 VUSD on Soroban and collects 4. If one VSTK falls to 96, exercising leaves **116 after premium, 20 more than a market sale**. At 144, selling on the market leaves 140. The writer is willing to acquire the lot at an effective 116. At 96 the writer bears the 20 loss. These examples exclude fees.

## The same ticket, before and after consent

The underlying Stellar Asset Contract administrator approves a specific buyer, writer and set of terms. Vela checks this decision before charging the premium and again before exercise. Stellar still enforces the actual transfers. Here is what happened with both trustlines open and the writer’s VSTK authorization suspended.

1. The admin withdrew consent. A [signed exercise failed](https://horizon-testnet.stellar.org/transactions/f566d14f4899784ec85ece2667e833dd77e9ff6088dc1bc39ca17669fdb1b1a0). The holder kept the lot. The full 120 stayed locked. The attempt cost a Testnet fee.
2. The admin approved the same sale again. Ten seconds after the refusal, the [holder received 120](https://horizon-testnet.stellar.org/transactions/f257f0ae77b3b3da874f666ce669276dbbb0e279f005a7c7126b20c1741ed60d) against 1 VSTK in one invocation. The writer remained restricted.
3. The issuer restored the writer’s authorization after expiry. The holder [triggered delivery](https://horizon-testnet.stellar.org/transactions/c82fdb7ca915740ab117793b30e553a8c6c3dd4c58eb6078bf4256ec420fc360) 15 seconds after expiry. Only the original writer received VSTK. Both reserves reached zero. A second claim failed in simulation.

**Testnet contract** `CDWN5DBJW5JF764U5H5DUZ33TS5CI6QD7Z6E2JZD2Q3GIMJCZBZCK6CL`

## Would anyone pay?

A [Nasdaq-100 tracker launched on Stellar](https://centrifuge.io/blog/jqqq-janushenderson-nasdaq). A separate fund, [Global X QTR, page 5](https://assets.ctfassets.net/9gigg57dwmx9/funds-documents-qtr-prospectus-regulatory-q3-complete-c5d4d704b5/ec772c814ba54b1fd8c1341006fcc1f6/Q3-Complete-Holdings_QTR.pdf#page=5), reported a combined $146,808 cost for Nasdaq-100 puts. Neither product is integrated with Vela.

Our Market study applies 25 weekly XLM/USDC changes from Stellar to a hypothetical lot. A 4 premium covered three budget shortfalls but hurt the holder in 13 weeks. At 5 the writer’s aggregate result turned positive. A pilot needs an issuer willing to approve the trade and custody, plus executable bids and asks for identical terms. We have no such commitments.

## Verify the build

With Node.js 24 run `npm ci` and `npm run replay`. Open http://127.0.0.1:3000/#proof/consent and choose **Verify 15 transactions**. Run `npm run verify:consent` for a deeper live check. The English demo shows the trade at 0:00, consent at 0:43, Testnet receipts at 1:09 and the market study at 1:28. The README covers clean WASM builds and offline evidence.

VSTK and VUSD are fictional test assets. The browser uses simulated counterparties, prices and a seven-day example. The signed test used disposable roles and 115 seconds from funding to expiry. A price feed is needed for local quotes only. If consent stays withdrawn the right can lapse with the premium lost. A restricted writer may wait indefinitely. Roster Finance inspired the funded trade. All contracts, interface and receipts are our own. No live market, issuer integration or production security claim.
