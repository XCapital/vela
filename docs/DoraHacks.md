# Vela | Protected Exit

**When a token falls from 120 to 96, an approved sale through Vela nets 116.** An inventory desk can keep a transferable token through a price event and arrange a funded exit without borrowing. The issuer can block this specific sale. If the trade is approved and the writer cannot yet receive the token, the vault pays the eligible holder and reserves the lot for that writer.

## Why hold through the weekend?

A desk needs 110 by Monday. If the bill is all that matters, sell on Friday at 120. Our user has backup cash and wants to keep the whole position through an event. A limit order may never fill. Borrowing adds debt and leaves price exposure.

The option writer locks 120 VUSD on Soroban and collects 4 for a seven-day put. In a hypothetical Sunday stress test at 96, exercising leaves **116 after premium, 20 more than a market sale**. At 144, selling at market leaves 140 after premium. Selling 11/12 on Friday to fund the bill and the rest at 144 would yield 122. The writer wants inventory at an effective cost of 116. They earn 4 if the put expires unused and lose 20 if assigned at 96. These figures exclude fees.

## The same ticket, before and after consent

A vault’s ability to receive a token cannot tell us whether the issuer approves this particular sale. Vela asks the underlying Stellar Asset Contract administrator to authorize the buyer, writer and terms. Vela checks this decision before charging the premium and again before exercise. Stellar still enforces the actual transfers. Here is what happened with both trustlines open and the writer’s VSTK authorization suspended.

1. The admin withdrew consent. A [signed exercise failed](https://horizon-testnet.stellar.org/transactions/f566d14f4899784ec85ece2667e833dd77e9ff6088dc1bc39ca17669fdb1b1a0). The holder kept the lot. The full 120 stayed locked. The attempt cost a Testnet fee.
2. The admin approved the same sale again. Ten seconds after the refusal, the [holder received 120](https://horizon-testnet.stellar.org/transactions/f257f0ae77b3b3da874f666ce669276dbbb0e279f005a7c7126b20c1741ed60d) against 1 VSTK in one invocation. The writer remained restricted.
3. The issuer restored the writer’s authorization after expiry. The holder [triggered delivery](https://horizon-testnet.stellar.org/transactions/c82fdb7ca915740ab117793b30e553a8c6c3dd4c58eb6078bf4256ec420fc360) 15 seconds after expiry. Only the original writer received VSTK. Both reserves reached zero. A second claim failed in simulation.

[Testnet deployment](https://horizon-testnet.stellar.org/transactions/691c323c667a37a86aada5f369b060e6793e00de7802e989835c592647dcb724) `CDWN5DBJW5JF764U5H5DUZ33TS5CI6QD7Z6E2JZD2Q3GIMJCZBZCK6CL`

## Would anyone pay?

A [Nasdaq-100 tracker launched on Stellar](https://centrifuge.io/blog/jqqq-janushenderson-nasdaq). A separate fund, [Global X QTR, page 5](https://assets.ctfassets.net/9gigg57dwmx9/funds-documents-qtr-prospectus-regulatory-q3-complete-c5d4d704b5/ec772c814ba54b1fd8c1341006fcc1f6/Q3-Complete-Holdings_QTR.pdf#page=5), reported a combined $146,808 cost for Nasdaq-100 puts. On the other side of the market, [WisdomTree WTPI, page 226](https://www.sec.gov/Archives/edgar/data/1350487/000121465926013880/wtt83126ncsr.htm#T134) reported 7,013 written puts on an S&P 500 ETF. The funds use different strategies, terms and assets. None is integrated with Vela or has quoted this put.

We applied 25 historical XLM/USDC moves on Stellar to a hypothetical 120 lot. Every Sunday sale covered 110 without a put. The drop to 96 is a stress test. Over full Friday-to-Friday weeks, authorized exercise covered three shortfalls. At 4 the put beat waiting in 12 weeks and lost in 13. Selling immediately returned 34.32 more in total. If consent stayed withdrawn but a separate sale remained legal, 11 of 25 weekly sales would miss 110 after the premium.

The writer lost 19.32 across the sample at 4. At 5 the writer gained only 0.23 per lot on average before costs. A pilot needs issuer approval for sale and custody, plus executable bids and asks for identical terms. We have no such commitments.

## Verify the build

With Node.js 24 run `npm ci` and `npm run replay`. Open http://127.0.0.1:3000/#proof/consent and choose **Verify 15 transactions**. Run `npm run verify:consent` for a deeper live check. The 1:58 English demo shows the payoff at 0:00, the signed refusal at 0:04, the writer funding the offer at 0:33, the live receipt check at 1:12 and the market study at 1:28. The README covers clean WASM builds and offline evidence.

VSTK and VUSD are fictional test assets. The browser uses simulated roles and prices. It never submits trades. One script controlled all Testnet roles. The local clock exercises one second before expiry. The signed test had 115 seconds from funding to expiry. A price feed is needed for local quotes only. If consent stays withdrawn the right can lapse with the premium lost. A restricted writer may wait indefinitely. Roster Finance inspired the funded trade. We built our own Soroban implementation and interface. No live market, issuer integration or production security claim.
