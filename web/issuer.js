// The issuer, the holder and the option writer all have different powers.
// Build the receipt view from recorded transactions, never from local trades.
function issuerProof() {
  const p = VELA.issuer.ticket;
  const receipt = (k) => link(publicTx(p[k]), num(getRecord(p, p[k]).ledger));
  const exercise = getRecord(p, p.safeExercise),
    claim = getRecord(p, p.claim);
  const net =
    p.safePaid.balances.buyer[1] -
    p.before.balances.buyer[1] -
    Number(p.before.ticket.premium) / 1e7;
  const step = (title, body, k) =>
    `<div class="trail"><div>${icon("circle-check")}<b>${title}</b></div><div>${utc(getRecord(p, p[k]).createdAt)} UTC · ${body}</div><div>${receipt(k)}</div></div>`;
  return (
    head(
      "Stellar Testnet / 26 Dec 2026",
      "Who can stop the sale?",
      "The issuer suspended one account at a time after the buyer paid. The holder and writer both had trustlines throughout the test.",
    ) +
    `<div class="wrap page">
 <div class="optionbar">${proofTabs.map(([l, n]) => bt("proof-" + n, l, n === 5 ? "active" : "")).join("")}</div>
 <section class="panel compare"><div class="row"><h2>One put, three permission changes</h2><span class="mode">${icon("history")} Test assets · 90-second window</span></div>
 <p>The writer locked 120 VUSD. The buyer paid 4 VUSD for the right to sell 1 VSTK. Each restriction below affects VSTK only.</p>
 <div class="gates">
 <div><span class="label">Holder cannot send</span><strong>Sale blocked</strong><p>Exercise simulation stopped. The holder kept the token. All 120 VUSD stayed in escrow.</p><small>Revoke ${receipt("revokeBuyer")} · Restore ${receipt("restoreBuyer")}</small></div>
 <div><span class="label">Contract cannot receive</span><strong>Sale blocked</strong><p>Exercise simulation stopped again. Neither asset moved. The issuer restored permission.</p><small>Revoke ${receipt("revokeContract")} · Restore ${receipt("restoreContract")}</small></div>
 <div><span class="label">Writer cannot receive</span><strong>${net} VUSD net</strong><p>The sale settled into the authorized contract. The writer received nothing until approval returned.</p><small>Sale ${receipt("safeExercise")} · Delivery ${receipt("claim")}</small></div></div>
 <div class="row verify"><div id="issuer-status" role="status">Compare the 15 signed transactions with Stellar RPC. The four rejected simulations were never submitted.</div>
 ${bt("check-issuer", "Verify 15 transactions " + icon("shield-check"), "primary")}</div></section>
 <div class="position-layout proof"><section class="panel detail reserve"><h2>The right expires. The obligation remains.</h2>
 <p class="caption">Recorded on 26 December. Select a ledger number to inspect a signed transaction.</p>
 ${step("Issuer suspends the writer", "VSTK trustline still exists", "revokeWriter")}
 ${step("Holder receives 120 VUSD", p.expiry - exercise.createdAt + " seconds before expiry · 1 VSTK reserved", "safeExercise")}
 <div class="milestone">Exercise window closes at ${utc(p.expiry)} UTC. At ${utc(p.pendingTime)} the recorded balance was still ${p.pendingAfterExpiry.reserves[0]} VSTK.</div>
 ${step("Issuer restores the writer", "Only now can the writer receive VSTK", "restoreWriter")}
 ${step("Writer receives 1 VSTK", claim.createdAt - p.expiry + " seconds after expiry · escrow empty", "claim")}
 <p>The holder relayed the last call. The contract fixed the destination. A second claim failed in simulation.</p>
 <div class="retry"><div class="row"><b>Try a second claim</b>${bt("retry-claim", "Simulate on Testnet " + icon("repeat-2"), "outline")}</div>
 <p id="retry-status" role="status">Replay the unsigned claim against current contract state. No signature, fee or transfer.</p></div>
 <details><summary>All 15 signed receipts</summary>${p.transactions.map((t) => tag(t.label, link(publicTx(t.hash), num(t.ledger)))).join("")}</details>
 </section><aside class="panel aside"><h3>What this proves</h3><p>Two independent transfer checks protect the issuer’s permissions. One controls sale into the contract. The other controls release to the writer.</p><p>If eligibility never returns, the writer’s token can remain locked. No one can send it to a different account.</p>
 <p>Prices are examples. The contract never reads the scenario price. Network fees use test XLM.</p>
 ${link("https://stellar.expert/explorer/testnet/contract/" + p.contract, "View contract")}<div class="hash">${p.contract}</div>
 ${bt("save-issuer", "Download issuer evidence " + icon("download"), "outline getpack")}
 <p>Signed transactions, unsigned diagnostics and recorded snapshots. Only the signed transactions can be checked here against network history.</p></aside></div></div>`
  );
}
function downloadIssuer(series = VELA.issuer) {
  const el = document.createElement("a");
  el.download =
    series === VELA.consent
      ? "Vela-consent-evidence.json"
      : "Vela-issuer-evidence.json";
  el.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          { proof: series.ticket, records: series.records },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
  );
  el.click();
  setTimeout(() => URL.revokeObjectURL(el.href), 5000);
}
async function matchReceipt(series, h) {
  const result = await fetch("https://soroban-testnet.stellar.org", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getTransaction",
      params: { hash: h },
    }),
    signal: AbortSignal.timeout(14000),
  });
  if (!result.ok) throw Error("Could not read Testnet");
  const { result: r } = await result.json(),
    t = getRecord(series.ticket, h);
  if (!r || r.status === "NOT_FOUND") throw Error("No ledger entry");
  return (
    r.status === (t.outcome || "SUCCESS") &&
    (r.status !== "FAILED" ||
      (series === VELA.consent &&
        h === series.ticket.failed &&
        series.records.tx[h].diagnostics
          .slice(0, 5)
          .every((e, i) => e === r.diagnosticEventsXdr?.[i]))) &&
    r.txHash === h &&
    r.ledger === t.ledger &&
    r.applicationOrder === t.index &&
    r.envelopeXdr === (series.raw || series.records.tx)[h].envelope &&
    r.resultXdr === (series.raw || series.records.tx)[h].result &&
    JSON.stringify((r.events?.contractEventsXdr || []).flat()) ===
      JSON.stringify(t.events)
  );
}
async function checkArchive(button, status, checks) {
  button.disabled = true;
  try {
    let n = 0;
    for (let i = 0; i < checks.length; i += 5) {
      status.textContent = `Reading Stellar Testnet… ${i} of ${checks.length} checked`;
      const good = await Promise.all(
        checks.slice(i, i + 5).map(([series, h]) => matchReceipt(series, h)),
      );
      n += good.filter(Boolean).length;
    }
    status.textContent =
      n === checks.length
        ? `${n} of ${n} match Stellar RPC. ${checks[0][0] === VELA.consent ? "14 successful, 1 failed. Refusal diagnostics match (#12)." : "Envelopes, events, results and ledger order agree."}`
        : "Mismatch in the saved receipts. Verify the archive before relying on it.";
  } catch {
    status.textContent =
      "Live verification unavailable. Testnet history may expire. Showing archived receipts only.";
  } finally {
    button.disabled = false;
  }
}

// This input was independently decoded by network/check-issuer.mjs. A live
// probe must also match both diagnostic events, not just a numeric error.
async function simulateRepeatClaim(button) {
  const expected = (proofId === 6 ? VELA.consent : VELA.issuer).records
    .simulations.second;
  const status = document.getElementById("retry-status");
  status.textContent =
    "Simulating the archived unsigned claim on Stellar Testnet…";
  button.disabled = true;
  try {
    const response = await fetch("https://soroban-testnet.stellar.org", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "simulateTransaction",
        params: { transaction: expected.envelope },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error();
    const { result } = await response.json();
    if (!result || !Number.isInteger(result.latestLedger)) throw Error();
    const same =
      result.error === "HostError: Error(Contract, #10)" &&
      result.error === expected.error &&
      result.latestLedger >= expected.ledger &&
      JSON.stringify(result.events) === JSON.stringify(expected.events);
    status.textContent = same
      ? "Rejected at ledger " +
        num(result.latestLedger) +
        " · NoPendingDelivery (#10). Both diagnostic events match. No transaction submitted."
      : "The current simulation differs from the recorded refusal. Check the contract state and RPC history.";
  } catch {
    status.textContent =
      "Testnet simulation unavailable. Only the archived refusal is available.";
  } finally {
    button.disabled = false;
  }
}
