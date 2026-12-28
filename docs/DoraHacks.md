**One put. Two separate permissions.** A trading desk wants to keep its full token position through a price swing. On Stellar Testnet, the issuer blocked a signed sale, then approved the same deal. Vela paid the desk while the option writer still couldn't receive the token.

**The trade.** The writer locks 120 VUSD on Soroban. The desk pays 4 for the right to sell one token at 120 within seven days. At a hypothetical price of 96, an approved sale nets **116 after premium, 20 more than selling at 96**. The writer buys at a net 116 and loses 20. At 144, a market sale leaves the desk 140 and the writer keeps 4. Figures exclude fees.

**Check one Testnet ticket.** Choose **Verify on Testnet → Verify 15 transactions** in the demo. No wallet needed. The writer's trustline stayed open but the issuer blocked receipt during both attempts.

1. [Signed exercise refused](https://horizon-testnet.stellar.org/transactions/f566d14f4899784ec85ece2667e833dd77e9ff6088dc1bc39ca17669fdb1b1a0) — with consent withdrawn, the desk kept its token and all 120 stayed locked. A Testnet fee applied.
2. [Exercise succeeded](https://horizon-testnet.stellar.org/transactions/f257f0ae77b3b3da874f666ce669276dbbb0e279f005a7c7126b20c1741ed60d) — ten seconds after the refusal, with fresh consent, the vault took 1 VSTK and paid 120 VUSD in one call.
3. [Token delivered](https://horizon-testnet.stellar.org/transactions/c82fdb7ca915740ab117793b30e553a8c6c3dd4c58eb6078bf4256ec420fc360) — once the issuer restored permission, only the original writer received the token, 15 seconds after expiry. Both reserves reached zero.

A direct sale to the writer would fail twice. Checking only the vault's eligibility would miss the veto. Vela checks the asset administrator's approval at purchase and exercise. Stellar enforces each transfer. A veto through expiry costs the desk its premium. Delivery can wait indefinitely.

**Why keep the lot?** Selling 11/12 now raises 110 and is simpler for a fixed bill. At 96 it leaves 118, beating the put's 116. At 144 it leaves 122 against 140. Our desk has backup cash and wants the full upside.

A [fund prospectus, pp. 38–39](https://www.sec.gov/Archives/edgar/data/1786958/000165558926000970/c485bpos.htm#x23x2) explains why checking a wallet cannot guarantee payment. An issuer would have to allow vault custody during a wallet review. We use fictional tokens. No issuer partner, customers or firm quotes. In 25 modeled weeks of Stellar XLM/USDC changes, the put covered three Friday shortfalls but trailed a partial sale in 21 weeks. All 25 Sunday sales covered 110 without it.

**Run locally.** With Node.js 24 run `npm ci` then `npm run replay`. The browser replays local scenarios. One script ran all Testnet roles with 115 seconds from funding to expiry. Expect 14 successes and one intentional failure.

Roster Finance inspired the trade. See NOTICE.md for AI use and credits.

Stellar Testnet · `CDWN5DBJW5JF764U5H5DUZ33TS5CI6QD7Z6E2JZD2Q3GIMJCZBZCK6CL`
