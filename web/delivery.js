// The interactive demo and the independently signed network runs use
// separate data sources. Only archived Testnet operations have explorer links.
const proofTabs = [
  ["Trade consent", 6],
  ["Transfer controls", 5],
  ["Direct vs. reserved", 4],
  ["Put exercised", 2],
  ["Call exercised", 1],
  ["Call expired", 3],
];
const stageName = (s) =>
  ({
    DeliveryPending: "Holder paid",
    Claimed: "Delivered",
    Sold: "Ready to exercise",
  })[s] || s;
let pathCache;
async function deliveryPath(q) {
  let result;
  if (packed) {
    if (!pathCache) {
      const gz = Uint8Array.from(atob(VELA.paths), (c) => c.charCodeAt(0));
      pathCache = await new Response(
        new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).json();
    }
    result = pathCache[[q.qty, q.strike, q.days].join("/")];
  } else {
    const resp = await fetch(
      "/lab?" +
        new URLSearchParams({
          side: "put",
          qty: q.qty,
          strike: q.strike,
          days: q.days,
          mode: "delivery",
        }),
    );
    if (!resp.ok) throw Error("No execution result");
    result = await resp.json();
  }
  if (
    result.mode !== "delivery" ||
    result.premium !== q.premium ||
    result.strike !== q.totalStrike ||
    result.qty !== q.qty ||
    result.days !== q.days ||
    result.steps[1].status !== "Open" ||
    result.cancelled?.status !== "Cancelled" ||
    result.cancelled.action !== "cancel" ||
    result.cancelled.holder !== null ||
    result.cancelled.afterExpiry !== false ||
    JSON.stringify(result.cancelled.delta) !==
      JSON.stringify(result.steps[0].delta) ||
    JSON.stringify(result.withdrawn) !== JSON.stringify(result.steps[2]) ||
    !result.withdrawn ||
    !result.repeatClaimRejected ||
    !result.repeatExerciseRejected ||
    !result.issuerChecks?.consentRestored ||
    !result.issuerChecks.holderBlocked ||
    !result.issuerChecks.escrowBlocked ||
    !result.issuerChecks.writerBlockedAfterExpiry ||
    !result.issuerChecks.refundRejected ||
    !result.issuerChecks.restored
  )
    throw Error("Unexpected settlement");
  return result;
}
async function claimPosition() {
  const pos = current();
  if (!pos?.protected || pos.step.status !== "DeliveryPending") return;
  const full = await deliveryPath(pos.q);
  recordStep(pos, full.steps.at(-1));
  render();
  scrollTo(0, 0);
}
function deliveryDetail(p) {
  const { q, step } = p;
  if (step.status === "Sold") {
    return `<h3>${prettyState(q)}</h3>
    <div class="approval-box ${p.denied ? "paused" : ""}"><div>
    <b>${p.denied ? "Sale blocked · consent withdrawn" : "Trade approved · writer cannot receive VSTK"}</b>
    <p>${p.denied ? `Exercise failed. You still own the lot. All ${q.totalStrike} VUSD remain locked. The premium is at risk if consent never returns.` : "The issuer permits this sale to the vault. The writer must wait for permission to collect the token."}</p></div>
    ${bt(p.denied ? "approve-consent" : "withdraw-consent", p.denied ? "Reapprove trade" : "Withdraw consent", "outline")}</div>
    <div class="ctas">${bt("act-exercise", "Exercise put " + icon("arrow-right"), "primary", p.denied ? "disabled" : "")}${bt("act-expire", "Let it expire", "outline")}</div>
    <p class="fine">Simulated issuer decisions · <a href="#proof/consent" class="out">Check the signed Testnet refusal ${icon("arrow-up-right")}</a></p>`;
  }
  const held = step.status === "DeliveryPending",
    expired = step.status === "Expired";
  const text = held
    ? `${p.noFeed ? "The simulated feed is paused. " : ""}The holder received ${q.totalStrike} VUSD. The contract holds ${q.qty} VSTK for the writer. Delivery waits for issuer approval, even after expiry.`
    : expired
      ? "The buyer loses only the premium. The writer recovered the entire strike."
      : "The issuer restored the writer’s permission after expiry. The writer received the token once. A second claim failed and the buyer’s payment stayed unchanged.";
  return `<div class="completion">${icon("circle-check")}<div><h3>${held ? "Holder paid · token reserved" : expired ? "Collateral returned" : "Writer received " + q.qty + " VSTK"}</h3><p>${text}</p></div></div>
 <div class="ctas">${held ? bt("claim", "Restore & deliver after expiry " + icon("arrow-right"), "primary") : ""}<a href="#proof" class="${held ? "outline" : "primary"}" data-proof="6">${expired ? "See a separate exercised put" : "Compare Testnet receipts"} ${icon("arrow-up-right")}</a></div>
 ${held ? '<p class="fine">This local trial advances a virtual clock. Only the issuer can restore access. Testnet receipts come from a separate run.</p>' : ""}`;
}
const publicTx = (h) => "https://stellar.expert/explorer/testnet/tx/" + h;
const utc = (t) => new Date(t * 1000).toISOString().slice(11, 19);
const getRecord = (p, h) => p.transactions.find((t) => t.hash === h);
const runIds = (p, delivery) =>
  delivery
    ? [p.write, p.buy, p.safeExercise, p.repair, p.claim]
    : [p.write, p.buy, p.repair, p.exercise];
function comparison() {
  const ctrl = VELA.direct.ticket,
    d = VELA.delivery.ticket;
  const receipt = (p, h) => link(publicTx(h), num(getRecord(p, h).ledger));
  const exercise = getRecord(d, d.safeExercise),
    claim = getRecord(d, d.claim);
  const gain =
    d.safePaid.balances.buyer[1] -
    d.before.balances.buyer[1] -
    Number(d.before.ticket.premium) / 1e7;
  const point = (headline, sub, h) =>
    `<div class="trail"><div>${icon("circle-check")}<b>${headline}</b></div><div>${sub}</div><div>${receipt(d, h)}</div></div>`;
  return (
    head(
      "Stellar Testnet / 25 Dec 2026",
      "The holder gets paid first",
      "A writer can fund a put but lack permission to receive its token. We tested the same trade on two contracts.",
    ) +
    `<div class="wrap page">
 <div class="optionbar">${proofTabs.map(([l, n]) => bt("proof-" + n, l, n === 4 ? "active" : "")).join("")}</div>
 <div class="panel compare"><div class="row"><h2>One missing VSTK trustline</h2><span class="mode">${icon("history")} Recorded on Testnet</span></div>
 <p>Each writer locked 120 VUSD. Each buyer paid 4 VUSD for the right to sell 1 VSTK. What happened before the writer enabled the asset?</p>
 <div class="versus">
 <section><span class="label">Direct swap</span><strong>Exercise blocked</strong><p>A Stellar RPC simulation reported a missing trustline. No failed transaction was submitted. The strike stayed in escrow.</p>
 <div class="outcome">${icon("clock")} Paid after the writer enabled VSTK</div>
 <div class="inline">${receipt(ctrl, ctrl.repair)} ${icon("arrow-right")} ${receipt(ctrl, ctrl.exercise)}</div></section>
 <section><span class="label">Vela reserved delivery</span><strong>+${gain} VUSD net</strong><p>The holder delivered 1 VSTK to the contract and received 120 VUSD. Only the writer’s token collection had to wait.</p>
 <div class="outcome">${icon("shield-check")} Paid before the writer enabled VSTK</div>
 <div class="inline">${receipt(d, d.safeExercise)} ${icon("arrow-right")} ${receipt(d, d.repair)}</div></section></div>
 <div class="row verify"><div id="pair-status" role="status">Check the nine trade and trustline transactions. Network fees in test XLM are separate.</div>
 ${bt("check-pair", "Verify 9 transactions " + icon("shield-check"), "primary")}</div></div>
 <div class="position-layout proof"><section class="panel detail reserve"><h2>From exercise to collection</h2><p class="caption">25 Dec 2026, UTC. Select a ledger number to open the transaction.</p>
 ${point("Holder receives 120 VUSD", utc(exercise.createdAt) + " · 1 VSTK held for writer", d.safeExercise)}
 ${point("Writer enables VSTK", utc(getRecord(d, d.repair).createdAt) + " · Trustline added", d.repair)}
 <div class="milestone">Exercise window closes at ${utc(d.expiry)} UTC. The token stays reserved.</div>
 ${point("Only the writer receives VSTK", utc(claim.createdAt) + " · " + (claim.createdAt - d.expiry) + " seconds after expiry", d.claim)}
 <p>Anyone can relay the last call. The contract fixes the recipient. The holder’s payment is final once exercised.</p>
 <details><summary>All transaction receipts</summary>${[ctrl, d]
   .map(
     (p, i) =>
       `<h3>${i ? "Reserved delivery" : "Direct swap"}</h3>${runIds(p, !!i)
         .map((h) => tag(getRecord(p, h).label, receipt(p, h)))
         .join("")}`,
   )
   .join("")}</details></section>
 <aside class="panel aside"><h3>What is a trustline?</h3><p>A Stellar account sets a trustline to hold an asset from a specific issuer. The writer in this test could receive VUSD but initially had no VSTK trustline.</p>
 <p>The tests used separate contracts, accounts and issuers. The direct put ran on a seven-day term. The reserved put had a short 45-second test window to demonstrate collection after expiry.</p>
 <p>These are test tokens. Issuer restrictions can still block transfers.</p>
 ${link("https://stellar.expert/explorer/testnet/contract/" + d.contract, "View delivery contract")}<div class="hash">${d.contract}</div></aside></div>
 </div>`
  );
}

function checkPair(button) {
  return checkArchive(
    button,
    $("#pair-status"),
    [VELA.direct, VELA.delivery].flatMap((series, i) =>
      runIds(series.ticket, i === 1).map((h) => [series, h]),
    ),
  );
}
