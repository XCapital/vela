// The transaction detail page reads only the signed Testnet experiment.
// The historical comparison below never enters the trading or settlement path.
function consentProof() {
  const { ticket: p } = VELA.consent;
  const row = (key) => getRecord(p, p[key]);
  const receipt = (k) =>
    link(
      "https://horizon-testnet.stellar.org/transactions/" + p[k],
      num(row(k).ledger),
    );
  const when = (k) => utc(row(k).createdAt);
  const net =
    p.safePaid.balances.buyer[1] -
    p.before.balances.buyer[1] -
    Number(p.before.ticket.premium) / 1e7;
  const elapsed = row("safeExercise").createdAt - row("failed").createdAt;
  const lag = row("claim").createdAt - p.expiry;
  const steps = [
    [
      "approve",
      "Issuer approves the ticket",
      "1 VSTK · 120 strike · 4 premium",
    ],
    ["buy", "Holder buys the put", "4 VUSD paid to the writer"],
    [
      "revokeWriter",
      "Issuer suspends receipt",
      "The writer’s VSTK trustline stays open",
    ],
    [
      "withdraw",
      "Issuer withdraws trade consent",
      "The writer remains restricted",
    ],
    ["failed", "Signed sale fails", "120 VUSD still locked · no VSTK moved"],
    [
      "reapprove",
      "Issuer approves this trade again",
      "The writer still cannot receive VSTK",
    ],
    [
      "safeExercise",
      "Holder receives 120 VUSD",
      "Vault reserves 1 VSTK for the writer",
    ],
    [null, "Exercise window closes", "The obligation to deliver remains"],
    [
      "restoreWriter",
      "Issuer restores receipt",
      "The writer can now receive VSTK",
    ],
    [
      "claim",
      "Holder triggers delivery",
      "1 VSTK goes to the writer · vault empty",
    ],
  ];
  return (
    head(
      "Stellar Testnet / 26 Dec 2026",
      "One put. Two separate permissions",
      "The issuer can approve this sale while the writer still cannot receive the token. The holder and vault must both be eligible.",
    ) +
    `<div class="wrap page consent">
  <div class="optionbar">${proofTabs.map(([l, n]) => bt("proof-" + n, l, n === 6 ? "active" : "")).join("")}</div>
  <section class="panel compare"><div class="row"><h2>Same contract, same ticket, two decisions</h2><span class="mode">${icon("history")} Test assets · 1 VSTK</span></div>
  <div class="gates">
  <div><span class="label">Trade consent withdrawn</span><strong>Sale blocked</strong><p>A signed exercise failed. The holder kept the token. All 120 VUSD stayed in the vault.</p><small>Revoke ${receipt("withdraw")} · Refusal ${receipt("failed")}</small></div>
  <div><span class="label">Trade approved again</span><strong>${net} VUSD net</strong><p>${elapsed} seconds later, the vault paid 120. The writer still could not receive VSTK. The premium was 4.</p><small>Approve ${receipt("reapprove")} · Sale ${receipt("safeExercise")}</small></div>
  <div><span class="label">Receipt permission restored</span><strong>1 VSTK delivered</strong><p>${lag} seconds after expiry, the holder triggered delivery to the original writer. Both reserves reached zero.</p><small>Restore ${receipt("restoreWriter")} · Delivery ${receipt("claim")}</small></div></div>
  <div class="row verify"><div id="issuer-status" role="status">14 successful transactions and 1 recorded failure. Three separate simulations were never submitted.</div>
  ${bt("check-consent", "Verify 15 transactions " + icon("shield-check"), "primary")}</div></section>
  <div class="position-layout proof"><section class="panel detail reserve"><div class="row"><h2>What changed on Stellar?</h2><span class="mode">UTC</span></div>
  <p class="caption">Ticket 1 · 115 seconds from funding to expiry. Open a ledger number for its signed receipt.</p>
  ${steps.map(([k, a, b]) => (k ? `<div class="trail ${k === "failed" ? "denied" : ""}"><div>${icon(k === "failed" ? "x" : "circle-check")}<b>${a}</b></div><div>${when(k)} · ${b}</div><div>${receipt(k)}</div></div>` : `<div class="milestone">${utc(p.expiry)} · ${a}. ${b}.</div>`)).join("")}
  <details><summary>All signed receipts, including setup</summary>${p.transactions.map((t) => tag(t.label, link("https://horizon-testnet.stellar.org/transactions/" + t.hash, num(t.ledger)))).join("")}</details>
  </section><aside class="panel aside"><h3>Can the writer collect twice?</h3>
  <p>Ask Testnet to simulate another claim against the current state. No signature or payment.</p>
  ${bt("retry-claim", "Simulate on Testnet " + icon("repeat-2"), "outline getpack")}
  <p id="retry-status" role="status">The archived simulation returned NoPendingDelivery (#10).</p>
  <details open><summary>What does consent mean?</summary>
  <p>VSTK’s test administrator signed the decision for this buyer, writer and ticket. The contract checks consent before purchase and again at exercise. If consent stays withdrawn until expiry, the buyer loses the premium.</p>
  <p>These are test accounts. Real issuers must permit the sale and custody. If receipt never resumes, the token can stay locked.</p></details>
  <details><summary>Check the recorded failure</summary><p>Ledger ${num(row("failed").ledger)} recorded a failed host call. RPC diagnostics show ConsentRequired (#12). The network charged ${(Number(row("failed").feeStroops) / 1e7).toFixed(7)} test XLM. Ledger data alone cannot establish when a signature was prepared.</p></details>
  ${link("https://horizon-testnet.stellar.org/transactions/" + p.deployment, "View signed deployment")}<div class="hash">${p.contract}</div>
  ${bt("save-consent", "Download evidence " + icon("download"), "outline getpack")}
  <p>Testnet history can expire. Only the recorded transactions count toward the 15 checks.</p>
  <a class="out" href="#history">Compare 25 price moves ${icon("arrow-right")}</a>
  </aside></div></div>`
  );
}

let samplePremium = 4;
let sampleWeek;
const prettyWeekDate = (s) =>
  new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const signedAmount = (n) =>
  (n < 0 ? "−" : n > 0 ? "+" : "") + Math.abs(n).toFixed(2);
function historyPage() {
  const r = VelaWeekly.analyze(VELA.weekly, samplePremium);
  const selected =
    r.weeks[sampleWeek] ??
    r.weeks.reduce((a, b) => (a.market < b.market ? a : b));
  const vsNow = r.protectedTotal - r.immediateTotal;
  const money = (n) =>
    n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const weekTitle = (w) =>
    prettyWeekDate(w.start) + " – " + prettyWeekDate(w.end);
  const variants = [2, 4, 5, 6, 11];
  const mark = (x) =>
    `<strong class="${x < 0 ? "loss" : "gain"}">${signedAmount(x)} <em>VUSD</em></strong>`;
  const plot = r.weeks
    .map((w, i) => {
      const pct = (v) => Math.abs(v) * 3;
      return `<button type="button" class="weekmark ${w.delta < 0 ? "below" : ""}" data-do="week-${i}" aria-label="${weekTitle(w)}, holder difference ${signedAmount(w.delta)} VUSD" aria-pressed="${w === selected}">
     <span style="height:${Math.max(0.7, pct(w.delta))}%"></span></button>`;
    })
    .join("");
  return (
    head(
      "Market study / 3 Jul – 25 Dec 2026",
      "Would you pay for the floor?",
      `We applied 25 XLM/USDC moves on Stellar to a 120 VUSD lot. Without a put, ${r.misses} sales missed 110 by the next Friday. ${r.weekends.misses === 0 ? "None" : r.weekends.misses} missed it on Sunday.`,
    ) +
    `<div class="wrap page study"><div class="study-top"><strong>Weekly premium · VUSD</strong>
    <div class="seg">${variants.map((n) => bt("premium-" + n, n, n === samplePremium ? "checked" : "", "aria-pressed=" + (n === samplePremium))).join("")}</div>
    <span>Scenario only · No live quotes</span></div>
    <div class="study-grid">
    <section class="panel samples"><div class="row"><h2>Protection vs. waiting to sell</h2><span class="mode">1 lot per week</span></div>
    <div class="split-result" aria-live="polite"><div><span class="label">Holder · all 25 weeks</span>${mark(r.net)}</div><div><span class="label">Writer · all 25 weeks</span>${mark(r.writerNet)}</div></div>
    <div class="weekly-bars">${plot}</div>
    <div class="axis"><span>Jul</span><span>Aug</span><span>Sep</span><span>Oct</span><span>Nov</span><span>Dec</span></div>
    <div class="week-read" id="week-read" aria-live="polite">${weekDetail(selected)}</div>
    <p>Choose any bar. Protection improved the holder’s outcome in <b>${r.above} weeks</b> and cost more than it saved in <b>${r.below}</b>.</p></section>
    <aside class="panel budget"><span class="label">Weeks below 110 VUSD</span>
    <div class="risk-pair${r.protectedMisses > r.misses ? " riskier" : ""}"><div><strong>${r.misses}</strong><span>Wait to sell</span></div>${icon("arrow-right")}<div><strong>${r.protectedMisses}</strong><span>Approved put</span></div></div>
    ${tag("Net floor if exercised", unit(r.floor))}${tag("Total premiums", unit(r.premiums))}${tag("Gross exercise value", unit(r.payout.toFixed(2)))}
    <p id="consent-risk">If consent stays withdrawn, <b>${r.revokedMisses} of ${r.count} sales</b> fall short after the ${r.premium} premium, assuming a sale elsewhere remains legal.</p>
    <a class="out" href="#proof/consent">See the Testnet sale ${icon("arrow-right")}</a></aside></div>
    <section class="panel alternatives" aria-labelledby="alternatives-title">
    <div class="row"><h2 id="alternatives-title">Why not sell today?</h2><span class="mode">25 independent lots · VUSD</span></div>
    <div class="outcomes">
    ${metric("Sell today", money(r.immediateTotal))}
    ${metric("Sell 11/12 today", money(r.partialTotal))}
    ${metric("Wait a week", money(r.marketTotal))}
    ${metric("Wait with a put", money(r.protectedTotal))}
    </div>
    <p class="now-comparison" aria-live="polite">The put returned <strong>${money(Math.abs(vsNow))} VUSD ${vsNow < 0 ? "less" : "more"}</strong> in total than an immediate sale. You beat an immediate sale in <strong>${r.beatImmediate} of 25 weeks</strong>.</p>
    <p>For a firm payment, selling today is simpler. If fractions are tradable, selling 11/12 now covers the bill and leaves 1/12 exposed to price changes. The put preserves the upside on the full lot. If the issuer blocks the sale through expiry, the buyer loses the premium.</p>
    </section>
    <section class="panel detail method"><h2>What about the weekend?</h2>
    <p id="sunday-result">The fall to 96 is a stress scenario. Across the same ${r.count} starting Fridays, <b>${r.weekends.misses} of ${r.count} Sunday sales</b> fell below 110 without protection. The lowest was ${money(r.weekends.min)} VUSD. Paying ${r.premium} for seven days and exiting on Sunday returned ${money(r.weekends.protectedTotal)} VUSD in total, beating an immediate sale in ${r.weekends.beatImmediate} weeks.</p>
    <h3>Would a writer agree?</h3>
    <p id="writer-study">A writer willing to own the token at ${r.floor} VUSD locks 120. At a premium of ${r.premium}, the writer ${r.writerNet < 0 ? "lost" : "gained"} ${money(Math.abs(r.writerNet) / r.count)} VUSD per week on average, before funding and delivery costs. The sample breaks even at ${r.breakEvenPremium.toFixed(2)}. Actual bids and asks are unknown.</p>
    <h3>What the comparison measures</h3>
    <p>Each week starts with a new lot worth 120. The comparison assumes permission to sell and no return on cash. Exercise requires the holder to act before expiry while the sale is permitted. The writer risks losing up to ${r.floor} VUSD on a delivered lot and may have to wait for delivery.</p>
    <p>We used all 26 Friday averages in 182 daily Horizon records. We apply each Friday-to-Friday percentage move to 120, then subtract the selected premium from the better of the market price and 120. Test assets only. XLM is a stress scenario for VSTK. It does not measure equity volatility, customer demand or tradable prices. Fees, delays and funding costs are excluded.</p>
    <div class="source-row">${link(VelaWeekly.source, "Source · Stellar Horizon")}${bt("market-check", "Verify 182 daily records " + icon("shield-check"), "outline")}</div>
    <p id="market-status" role="status">Historical observations · archived on 26 Dec 2026</p>
    <details><summary>All 25 modeled weeks · VUSD</summary><div class="history-scroll"><table><thead><tr><th>2026 UTC</th><th>Next Friday</th><th>Sunday</th><th>Sell 11/12 now</th><th>Approved put</th><th>External sale after denial</th><th>Holder Δ</th><th>Writer Δ</th></tr></thead><tbody>${r.weeks.map((w) => `<tr><td>${weekTitle(w)}</td><td>${w.market.toFixed(2)}</td><td>${w.sunday.toFixed(2)}</td><td>${w.partial.toFixed(2)}</td><td>${w.protected.toFixed(2)}</td><td>${w.externalSale.toFixed(2)}</td><td>${signedAmount(w.delta)}</td><td>${signedAmount(w.writerNet)}</td></tr>`).join("")}</tbody></table></div></details>
    </section></div>`
  );
}
function weekDetail(w) {
  return `<b>${prettyWeekDate(w.start)} – ${prettyWeekDate(w.end)}</b><span>Market ${w.market.toFixed(2)}</span><span>With put ${w.protected.toFixed(2)}</span><b>${signedAmount(w.delta)} VUSD</b>`;
}
async function verifyMarket(btn) {
  const msg = $("#market-status");
  btn.disabled = true;
  msg.textContent = "Reading daily prices from Horizon…";
  try {
    const response = await fetch(VelaWeekly.source, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error();
    const rows = (await response.json())._embedded.records;
    msg.textContent =
      rows.length === 182 &&
      rows.every(
        ({ timestamp, avg }, i) =>
          timestamp === VELA.weekly.records[i].timestamp &&
          avg === VELA.weekly.records[i].avg,
      )
        ? "182 of 182 timestamps and average prices match Stellar Horizon."
        : "The series differs from the archive. Review the source before relying on it.";
  } catch {
    msg.textContent =
      "Horizon unavailable. Using archived price observations only.";
  } finally {
    btn.disabled = false;
  }
}
