"use strict";
const { proof, raw, glyphs, lab: packed } = window.VELA;
const $ = (s) => document.querySelector(s),
  root = $("#root"),
  dialog = $("#dialog");
const icon = (n) => glyphs[n] || "",
  num = (n) => Number(n).toLocaleString("en-US"),
  sign = (n) => (n > 0 ? "+" : "") + num(n);
const bt = (id, body, cls = "", attrs = "") =>
  `<button type="button" class="${cls}" data-do="${id}" ${attrs}>${body}</button>`;
const tag = (name, value) =>
  `<div class="key"><span>${name}</span><b>${value}</b></div>`;
const short = (t) => t.slice(0, 7) + "…" + t.slice(-7);
const link = (url, caption) =>
  `<a class="out" target="_blank" rel="noopener noreferrer" href="${url}">${caption}${icon("arrow-up-right")}</a>`;
const via = packed ? "Recorded WASM" : "Local WASM";
const ticket = { side: "put", qty: 1, days: 7, strike: 120 };
const spots = { call: 144, put: 96 };
let page = "trade",
  outage = false,
  seq = 0,
  positions = [],
  focusId = null,
  proofId = 6,
  busy = false,
  pending,
  noticeTimer,
  scenarioTab = "payoff";
let cache;
// Archived terms remain useful to explore a payoff during an outage. Only
// a guarded quote with live synthetic inputs can open a fresh demo position.
const quote = () => VelaQuotes.quote(ticket);
function entryQuote(order) {
  return VelaQuotes.quote(order, {
    feeds: outage ? [] : VelaQuotes.demoFeeds(),
  });
}
const onWriter = () => page === "write";
const isPut = (q) => q.side === "put";
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const title = (q) =>
  capital(q.side) + " · " + q.qty + " VSTK at " + num(q.strike) + " VUSD";
const backing = (q) =>
  isPut(q) ? num(q.totalStrike) + " VUSD" : q.qty + " VSTK";
const timeText = (d) => d + " day" + (d === 1 ? "" : "s");
const payoff = (q, x) =>
  q.qty * Math.max(0, isPut(q) ? q.strike - x : x - q.strike) - q.premium;
const unit = (n, name = "VUSD") =>
  `${typeof n === "string" ? n : num(n)} <em>${name}</em>`;
function toast(message) {
  clearTimeout(noticeTimer);
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  noticeTimer = setTimeout(() => ($("#toast").hidden = true), 4200);
}
function modal(title, body, kind = "") {
  dialog.innerHTML = `<div class="modal ${kind}"><div class="row"><h2 id="modal-heading">${title}</h2>${bt("close", icon("x"), "icon", "aria-label='Close'")}</div>${body}</div>`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function prettyState(q) {
  return isPut(q)
    ? `Sell ${q.qty} VSTK for ${q.totalStrike} VUSD`
    : `Buy ${q.qty} VSTK for ${q.totalStrike} VUSD`;
}
const current = () => positions.find((x) => x.id === focusId);
const numberActive = () =>
  positions.filter((p) =>
    ["Open", "Sold", "DeliveryPending"].includes(p.step.status),
  ).length;
function nav() {
  for (const e of document.querySelectorAll("header a[href]")) {
    const active = e.hash === "#" + page;
    e.classList.toggle("here", active);
    if (active) e.setAttribute("aria-current", "page");
    else e.removeAttribute("aria-current");
  }
  $("#count").textContent = numberActive() || "";
}
function go(name) {
  if (location.hash !== "#" + name) location.hash = name;
  else {
    render();
    scrollTo(0, 0);
  }
}
function statusDot() {
  return bt(
    "outage",
    `<i class="${outage ? "off" : ""}"></i> ${outage ? "Feed paused" : "Demo feed"} ${icon("sliders-horizontal")}`,
    "feed " + (outage ? "off" : ""),
    'aria-pressed="' + outage + '" title="Toggle the simulated quote feed"',
  );
}
function market() {
  const q = quote(),
    put = isPut(q),
    writer = onWriter();
  const summary = writer
    ? `Lock ${backing(q)}. Collect ${q.premium} VUSD when a buyer accepts.`
    : put
      ? `Keep the upside. Buy the right to sell ${q.qty} VSTK within ${timeText(q.days)}.`
      : `Pay ${q.premium} VUSD for the right to buy ${q.qty} VSTK for ${q.totalStrike} VUSD within ${timeText(q.days)}.`;
  return `<section class="night"><div class="wrap banner"><div class="sculpt"></div>
 <div class="intro${put && !writer ? " holder" : ""}"><div class="eyebrow"><span class="code">VSTK <span>/</span> VUSD</span> <span class="sep"></span> Test assets only</div>
 <h1>${writer ? (put ? "Write a cash-secured put" : "Write a covered call") : put ? "Lock in your exit price" : "Fix your purchase price"}<span>.</span></h1>
 <p>${summary}</p>
 ${put && !writer ? `<div class="exit-terms" aria-label="Proceeds if the issuer approves and you exercise">
 <span><b>${num(q.totalStrike)}</b> Sale price</span><em>−</em><span><b>${num(q.premium)}</b> Premium</span><em>=</em><span><b>${num(q.totalStrike - q.premium)} VUSD</b> Net if exercised</span>
 </div>` : ""}
 ${put ? `<p class="why">${writer ? "With reserved delivery, the vault holds VSTK for you until the issuer permits collection." : "The issuer can veto the sale. With approval, you get paid even if the writer must wait for the token."}</p>` : ""}
 <div class="inline">${bt("story", icon("play") + " Weekend scenario", "ghost")}<a class="bare" href="#proof/consent" data-proof="6">${icon("shield-check")} Verify on Testnet ${icon("arrow-up-right")}</a></div>
 </div></div></section>
 <div class="wrap desk">
 <div class="col">
 <section class="panel chart">
 <div class="row tabs"><div class="inline">${bt("payoff", "Payoff at expiry", scenarioTab === "payoff" ? "sel" : "")}${bt("book", "Quotes", scenarioTab === "book" ? "sel" : "")}</div>${statusDot()}</div>
 <div id="scenario">${scenarioTab === "payoff" ? chartPanel(q, writer) : book(q)}</div>
 </section>
 <section class="stripe">${icon("shield-check")}<div><strong>${writer ? "Risk for the writer" : put ? "What if the writer can’t receive the token?" : "Full collateral before you pay"}</strong><p>${writer ? (put ? "You could have to buy the token above market value." : "You could have to sell the token below market value.") : put ? `The writer locks ${backing(q)}. Both you and the vault must be eligible. If approval is withdrawn, a sale fails and the strike stays locked until exercise or expiry.` : `The writer locks ${backing(q)}. Exercise requires no external price.`}</p></div>${bt("explain", icon("chevron-right"), "icon", 'aria-label="How collateral works"')}</section>
 </div>
 <section class="panel ticket"><div class="row"><h2>${writer ? "Write an option" : "Option ticket"}</h2><span class="mode">${icon("layers")} ${via}</span></div>
 <div class="seg sides">${["put", "call"].map((s) => bt(s, icon(s === "put" ? "arrow-down-left" : "arrow-up-right") + capital(s), s === q.side ? "checked" : "", "aria-pressed=" + (s === q.side))).join("")}</div>
 <div class="row field"><label>Expiry</label><small>From opening</small></div>
 ${segment("d", [1, 7, 30], q.days, timeText)}
 <div class="row field"><label>Strike price</label><small>VUSD per VSTK</small></div>
 ${segment("s", [100, 110, 120, 130, 140], q.strike, num)}
 <div class="row field lot"><div><label>Quantity</label><small> VSTK</small></div><div class="stepper">${bt("less", icon("minus"), "icon", `aria-label="Decrease quantity" ${q.qty <= 1 ? "disabled" : ""}`)}<b>${q.qty}</b>${bt("more", icon("plus"), "icon", `aria-label="Increase quantity" ${q.qty >= 10 ? "disabled" : ""}`)}</div></div>
 <div class="cost">
 ${tag(writer ? "Premium if sold" : "Premium today", unit(q.premium))}
 ${tag(writer ? "Collateral to lock" : "Break-even per token", writer ? backing(q) : unit(q.breakEven))}
 ${tag(writer ? "Receive if assigned" : "Deliver to exercise", writer ? (put ? q.qty + " VSTK" : q.totalStrike + " VUSD") : put ? q.qty + " VSTK" : q.totalStrike + " VUSD")}</div>
 ${outage ? `<div class="warn">Quotes paused. Existing strikes stay fixed. Issuer restrictions still apply.</div>${bt("resume", "Restore demo feed", "primary")}` : bt("review", (writer ? "Review collateral" : "Review " + q.side) + icon("arrow-right"), "primary")}
 <p class="fine center">${outage ? "Reference terms only" : writer ? "Local trial. No wallet needed." : "Test assets only. No wallet needed."}</p>
 </section></div>
 <div class="wrap extra"><a class="quick" href="#guide">${icon("book-open")} <span>New to options? <b>Try a plain language order</b></span> ${icon("arrow-right")}</a><span>${via} &nbsp; / &nbsp; Network fees excluded</span></div>`;
}
const segment = (key, choices, chosen, fmt) =>
  `<div class="seg">${choices.map((n) => bt(key + "-" + n, fmt(n), n === chosen ? "checked" : "", "aria-pressed=" + (n === chosen))).join("")}</div>`;
function chartPanel(q, writer) {
  const position = spots[q.side];
  return `<div class="row scenario"><div><span class="label">${writer ? "Writer result vs. holding collateral" : isPut(q) ? "Value vs. selling without the put" : "Option profit or loss"}</span><div id="result" aria-live="polite"></div></div>
 <div class="right"><span class="label">Scenario price</span><strong id="scenario-price"></strong></div></div>
 <div id="plot"></div>
 <input id="spot" aria-label="Scenario price per token in VUSD" type="range" min="60" max="180" value="${position}" step="1">
 <div class="row numbers"><span>60</span><span>Drag to change the price</span><span>180</span></div>
 <div class="metrics">${metric("Strike price", unit(q.strike))}${metric("Break-even", unit(q.breakEven))}${metric(writer ? "Max premium" : "Max option loss", unit(q.premium))}</div>
 <div class="context" id="context"></div>`;
}
function metric(a, b) {
  return `<div><span class="label">${a}</span><strong>${b}</strong></div>`;
}
function plot() {
  if (!$("#plot")) return;
  const q = quote(),
    put = isPut(q),
    x = spots[q.side],
    writer = onWriter(),
    pn = (n) => payoff(q, n) * (writer ? -1 : 1);
  const result = pn(x),
    wide = $("#plot").clientWidth || 660,
    H = 195,
    W = wide,
    L = 36,
    R = W - 12,
    T = 16,
    B = H - 24;
  const lo = Math.min(pn(60), pn(180), -4) - Math.max(3, 6 * q.qty),
    hi = Math.max(pn(60), pn(180), 4) + Math.max(3, 5 * q.qty);
  const xx = (p) => L + ((R - L) * (p - 60)) / 120,
    yy = (p) => B - ((B - T) * (p - lo)) / (hi - lo),
    point = (p) => xx(p) + "," + yy(pn(p));
  let points = [60, q.strike, q.breakEven, 180].sort((a, b) => a - b);
  const poscolor = "#086b59",
    negcolor = "#ce4b29",
    stroke = pn(x) < 0 ? negcolor : poscolor;
  const ticks = [pn(60), 0, pn(180)]
    .sort((a, b) => b - a)
    .filter((t, i, u) => !i || yy(t) - yy(u[i - 1]) > 14 || t === 0);
  const stripe = xx(q.breakEven);
  $("#result").className = result < 0 ? "minus" : "plus";
  $("#result").innerHTML = unit(sign(result));
  $("#scenario-price").innerHTML = unit(x);
  $("#spot").style.setProperty("--progress", (x - 60) / 1.2 + "%");
  $("#plot").innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${q.side} payoff at expiry. Break-even ${q.breakEven}.">
 <defs>${[poscolor, negcolor].map((c, i) => `<linearGradient id="shade${i}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="${i ? 0.06 : 0.22}"/><stop offset="100%" stop-color="${c}" stop-opacity="${i ? 0.2 : 0.022}"/></linearGradient>`).join("")}</defs>
 ${ticks
   .filter((t) => !t || Math.abs(yy(t) - yy(0)) >= 15)
   .map(
     (t) =>
       `<line x1="${L}" y1="${yy(t)}" x2="${R}" y2="${yy(t)}" stroke="${t ? "#e2e4ec" : "#98a1b4"}" stroke-dasharray="${t ? "3 4" : "0"}"/><text x="${L - 6}" y="${yy(t) + 4}" text-anchor="end">${sign(t)}</text>`,
   )
   .join("")}
 ${[60, 90, 120, 150, 180].map((t) => `<text x="${xx(t)}" y="${H - 3}" text-anchor="middle">${t}</text>`).join("")}
 ${points
   .slice(1)
   .map((b, i) => {
     const a = points[i],
       up = pn((a + b) / 2) >= 0;
     return `<path d="M${point(a)} L${point(b)} V${yy(0)} H${xx(a)}Z" fill="url(#shade${up ? 0 : 1})"/><path d="M${point(a)} L${point(b)}" stroke="${up ? poscolor : negcolor}" stroke-width="2.7" fill="none" stroke-linecap="round"/>`;
   })
   .join("")}
 <line x1="${stripe}" x2="${stripe}" y1="${T}" y2="${B}" stroke="#8c93aa" stroke-dasharray="4 4"/>
 <circle cx="${stripe}" cy="${yy(0)}" r="3" fill="#26314e"/>
 <line x1="${xx(x)}" x2="${xx(x)}" y1="${yy(pn(x))}" y2="${B}" stroke="${stroke}" stroke-dasharray="2 3"/>
 <circle cx="${xx(x)}" cy="${yy(pn(x))}" r="11" fill="${stroke}" opacity=".13"/>
 <circle cx="${xx(x)}" cy="${yy(pn(x))}" r="5" stroke="white" stroke-width="2" fill="${stroke}"/>
 </svg>`;
  const itm = (put ? q.strike - x : x - q.strike) > 0;
  if (put && !writer && itm) {
    $("#context").textContent =
      `At ${x}, sell for ${q.totalStrike} less ${q.premium} premium. Net proceeds of ${q.totalStrike - q.premium} vs. ${x * q.qty} VUSD on the market.`;
    return;
  }
  $("#context").textContent = writer
    ? `At ${x}, ${itm ? "exercise costs you " + num(Math.abs(x - q.strike) * q.qty) + " VUSD relative to holding the collateral." : "an unexercised option leaves you the premium."}${itm ? " You keep the " + q.premium + " VUSD premium." : ""}`
    : itm
      ? `At ${x}, exercising is worth ${Math.abs(x - q.strike) * q.qty} VUSD before the ${q.premium} VUSD premium.`
      : `At ${x}, letting the option expire limits the loss to the ${q.premium} VUSD premium.`;
}
function book(q) {
  return `<div class="scenes"><h3>${q.qty} VSTK at a ${q.strike} strike</h3><p>Three simulated offers for matching terms. One writer covers the complete lot.</p>
 <div class="grid3 headings"><span>Writer</span><span>Available</span><span>Total premium</span></div>
 ${q.asks.map((a, i) => `<div class="grid3 ${i === 0 ? "best" : ""}"><b>${a.maker}</b><span>${a.capacity} VSTK</span><b>${a.premium} VUSD</b></div>`).join("")}
 <p>${outage ? "0 of 3 feeds available. These are sample prices. New orders are paused." : `Demo feeds · ${q.guard.feeds.map((x) => x.price).join(" / ")} VUSD. Median ${q.spot}. At least two fresh prices must agree within ${q.guard.maxSpread} VUSD. Quotes expire in 120 seconds.`}</p></div>`;
}

async function path(q, mode) {
  const { side, qty, totalStrike, premium, days, strike } = q;
  if (packed) {
    if (!cache) {
      const gz = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0));
      cache = await new Response(
        new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).json();
    }
    const found = cache[[side, qty, totalStrike, premium, days].join("/")];
    return [
      ...found.initial.slice(0, mode === "cancel" ? 2 : 3),
      ...found[mode],
    ];
  }
  const r = await fetch(
    "/lab?" + new URLSearchParams({ side, qty, strike, days, mode }),
  );
  if (!r.ok) throw Error("Unavailable");
  const run = await r.json();
  if (
    run.premium !== premium ||
    run.strike !== totalStrike ||
    run.days !== days
  )
    throw Error("Mismatch");
  return run.steps;
}
const settlementName = (reserved) =>
  reserved ? "Reserved delivery" : "Direct swap";
function settlementInfo(reserved, writer) {
  if (!reserved)
    return "Separate contract without a ticket consent check. Both sides need eligible accounts and trustlines. An issuer clawback can leave other tickets underfunded.";
  return writer
    ? "The issuer must approve the trade at purchase and exercise. If you can’t receive VSTK, the vault holds it for you, even after expiry."
    : "The issuer must approve your trade at purchase and exercise. The vault holds the token until the writer can receive it.";
}
function review(offer = null) {
  if (outage) {
    toast("Restore the demo feed before entering a new trade.");
    return;
  }
  if (offer && offer.step.status !== "Open") return;
  const q = entryQuote(offer?.q ?? ticket),
    writer = onWriter() && !offer,
    put = isPut(q),
    reserved = offer ? offer.protected : put;
  if (offer && offer.q.premium !== q.premium) {
    toast("The current premium no longer matches this offer.");
    return;
  }
  pending = {
    q,
    action: writer ? "write" : "buy",
    offer,
    protected: reserved,
  };
  const obligation = `If the buyer exercises, you must ${put ? "buy" : "sell"} ${q.qty} VSTK for ${num(q.totalStrike)} VUSD.`;
  const risk = put
    ? `If VSTK falls to zero and the buyer exercises, you lose ${num(q.totalStrike - q.premium)} VUSD after premium, before fees.`
    : `Above ${q.breakEven} VUSD per token, holding VSTK would pay more even after premium. The upside you give up has no limit.`;
  modal(
    writer ? "Review your offer" : "Review your " + q.side,
    `<div class="exline">${title(q)}</div>
 <p>${writer ? obligation : "You can " + prettyState(q).replace(/^[A-Z]/, (x) => x.toLowerCase()) + " before expiry if permitted."}</p>
 ${put && !offer ? `<div class="seg paths">${bt("delayed", settlementName(true), "checked", 'aria-pressed="true"')}${bt("instant", settlementName(false), "", "aria-pressed=false")}</div>` : tag("Settlement", settlementName(reserved))}
 <p class="fine" id="choice" aria-live="polite">${settlementInfo(reserved, writer)}</p>
 <div class="lines">${tag("Term", timeText(q.days))}${tag(writer ? "You lock" : "Writer locks", backing(q))}${tag("Total strike", unit(q.totalStrike))}
 ${tag(writer ? "Premium if sold" : "Premium", unit(q.premium))}${writer ? "" : tag("Holder delivers to exercise", put ? q.qty + " VSTK" : q.totalStrike + " VUSD")}</div>
 <div class="note">${writer ? risk : "If approval lapses or transfers fail, you could lose the premium plus fees."}</div>
 ${bt("confirm", writer ? "Lock " + backing(q) : "Pay " + q.premium + " VUSD in demo", "primary")}<p class="fine center">${via} · Simulated accounts · No network submission</p>`,
  );
}
function recordStep(position, step, decision) {
  position.step = step;
  // The host returns unchanged balances on a refusal. Label the local replay
  // separately so it does not appear to be a second premium payment.
  position.steps.push(decision ? { ...step, decision } : step);
}
function formatStep(p, q, reserved) {
  const desc = {
    "withdraw-consent":
      "Simulated issuer withdrew consent. Exercise rejected. No assets moved.",
    "approve-consent": "Simulated issuer reapproved the trade.",
    start: "Fund independent test accounts",
    write: "The writer locks " + backing(q),
    buy: reserved
      ? `Issuer approved this trade. Buyer paid ${q.premium} VUSD. Issuer then suspended the writer’s VSTK receipt.`
      : "The buyer pays " + q.premium + " VUSD",
    transfer: "The holder transfers the full option to a second account",
    buyback: "Both parties approve a sale back for " + q.premium + " VUSD",
    cancel: "Return unsold collateral to the writer",
    reclaim: "Advance to expiry and return collateral to the writer",
    exercise_safe: `Holder receives ${num(q.totalStrike)} VUSD. The contract reserves ${q.qty} VSTK for the writer.`,
    claim_writer: "Issuer restored receipt after expiry. Only the writer receives the reserved asset.",
    exercise: `Exchange ${q.qty} VSTK for ${num(q.totalStrike)} VUSD in one invocation`,
  };
  return `<div class="log">${icon(p.decision === "withdraw-consent" ? "circle-x" : "circle-check")}<div><strong>${desc[p.decision || p.action]}</strong><p>Escrow holds ${p.vault.base} VSTK and ${num(p.vault.vusd)} VUSD.</p></div></div>`;
}
async function withBusy(button, fn) {
  if (busy) return;
  busy = true;
  const original = button.innerHTML;
  button.disabled = true;
  button.textContent = "Checking…";
  try {
    await fn();
  } catch (err) {
    if (
      ["QuoteExpired", "QuoteMoved", "FeedQuorum", "FeedDisagreement"].includes(
        err.code,
      )
    ) {
      dialog.close();
      toast("Quote expired or moved. Review the current terms again.");
    } else {
      dialog.close();
      toast("No change made. Could not read the WASM result. Try again.");
      console.error(err);
    }
  } finally {
    button.disabled = false;
    button.innerHTML = original;
    busy = false;
  }
}
function positionLabel(position) {
  return position.denied && position.step.status === "Sold"
    ? "Consent withdrawn"
    : stageName(position.step.status);
}
function offerDetail(p) {
  const { q, step } = p;
  if (step.status === "Cancelled")
    return `<div class="completion">${icon("circle-check")}<div><h3>Collateral returned to the writer</h3><p>The writer recovered ${backing(q)}. No buyer paid a premium.</p></div></div>
    <div class="ctas"><a class="primary" href="#write">Write another option</a></div>`;
  return `<h3>Offer open · ${q.premium} VUSD premium if sold</h3>
    <p>You can cancel before a buyer accepts. Switch to the buyer to review the same offer${p.protected ? " with simulated issuer approval" : ""}.</p>
    <div class="ctas">${bt("take", "Continue as buyer", "primary", outage ? "disabled" : "")}${bt("act-cancel", "Cancel offer", "outline")}</div>`;
}
function displayPositions() {
  const p = current() || positions[0];
  if (!p)
    return `<section class="panel blank">${icon("wallet")}<h2>No local positions yet</h2><p>Choose an option and pay the test premium to open a position.</p><a class="primary" href="#trade">Explore options ${icon("arrow-right")}</a><a href="#proof">See recorded Testnet trades</a></section>`;
  const { q, step, steps } = p,
    open = step.status === "Open",
    sold = step.status === "Sold",
    closed = !open && !sold,
    writer = open || step.status === "Cancelled",
    label = writer ? "Writer change" : "Buyer change",
    delta = writer ? step.delta.writer : step.delta.buyer;
  return `<div class="position-layout"><div class="list"><div class="row"><b>This session</b><span>${positions.length}</span></div>${positions.map((a) => bt("pos-" + a.id, `<span class="row"><b>${capital(a.q.side)} · ${a.q.strike} VUSD</b><span>#${a.id}</span></span><span class="row"><span>${a.q.qty} VSTK / ${timeText(a.q.days)}</span><strong>${positionLabel(a)}</strong></span>`, "entry " + (a === p ? "highlight" : ""))).join("")}<a href="#trade" class="bare">${icon("plus")} New position</a></div>
 <section class="panel detail">
 <div class="row"><h2>${title(q)}</h2><span class="stamp${p.denied && sold ? " denied" : ""}">${positionLabel(p)}</span></div>
 <p class="caption">${via} · ${timeText(q.days)} · ${settlementName(p.protected)} · Separate test balances</p>
 ${closed ? "" : `<div class="recovery ${outage ? "paused" : ""}"><div><b>${outage ? "Simulated feed paused" : "Simulated price feed"}</b><p>${outage ? "No fresh prices. The contract still uses the original strike." : "Pause the feed to test whether an existing position can settle."}</p></div>${bt("outage", outage ? "Restore feed" : "Pause feed", "outline")}</div>`}
 <div class="metrics">${metric("Escrow", step.vault.base ? unit(step.vault.base, "VSTK") : unit(step.vault.vusd))}${metric(label, sign(delta.base) + " <em>VSTK</em>")}${metric(label, sign(delta.vusd) + " <em>VUSD</em>")}</div>
 ${p.protected && ["DeliveryPending", "Claimed"].includes(step.status) ? `<div class="net"><div><span>Sale proceeds after premium</span><strong>${q.totalStrike} − ${q.premium} = ${q.totalStrike - q.premium} VUSD</strong></div><div><span>Compared with a sale at ${p.comparison} per token</span><strong>${sign(q.totalStrike - q.premium - p.comparison * q.qty)} VUSD</strong></div></div>` : ""}
 ${
   writer
     ? offerDetail(p)
     : p.protected
       ? deliveryDetail(p)
       : sold
         ? `<h3>${prettyState(q)}</h3><p>Exercise now or advance to expiry. A real option can expire unexercised. You must still own the asset you deliver.</p>
 <div class="ctas">${bt("act-exercise", "Exercise " + q.side + icon("arrow-right"), "primary")}${bt("act-expire", "Let it expire", "outline")}</div>
 <details><summary>Transfer or sell back</summary><p>In the local test, transfer moves the right to account B, which immediately exercises. Buyback requires the writer and buyer to agree on a price. This example uses the original premium.</p><div class="ctas">${bt("act-transfer", "Transfer & exercise", "outline")}${bt("act-buyback", "Sell back", "outline")}</div></details>`
         : `<div class="completion">${icon("circle-check")}<div><h3>${step.status === "Exercised" ? "Both transfers settled together" : "Collateral returned to the writer"}</h3>
 <p>${step.status === "Exercised" ? (p.noFeed ? "The settlement completed with the demo feed paused. " : "") + "The exchange used the original terms. No price lookup was needed." : step.status === "Expired" ? "The writer kept the premium and reclaimed the collateral." : "The option has closed."}</p></div></div>
 <div class="ctas"><a href="#proof" class="primary" data-proof="${isPut(q) ? 2 : step.status === "Expired" ? 3 : 1}">${step.status === "Expired" && isPut(q) ? "See a separate exercised put" : "Testnet examples"} ${icon("arrow-right")}</a><a class="outline" href="#trade">New trade</a></div>`
 }
 <details ${closed ? "open" : ""}><summary>Execution log</summary>${steps.map((s) => formatStep(s, q, p.protected)).join("")}
 <div class="grid3 headings"><span>Net changes</span><span>VSTK</span><span>VUSD</span></div>
 ${Object.entries(step.delta)
   .map(
     ([k, v]) =>
       `<div class="grid3"><span>${k === "other" ? "Account B" : capital(k)}</span><b>${sign(v.base)}</b><b>${sign(v.vusd)}</b></div>`,
   )
   .join("")}</details>
 <p class="fine">This isolated lab uses a virtual clock. Each action ${packed ? "shows a precomputed" : "replays a"} Soroban run through the selected step. Reloading clears local positions.</p></section></div>`;
}
async function accept() {
  const { q, action, offer, protected: protectedPut } = pending;
  if (offer && (offer.step.status !== "Open" || offer.protected !== protectedPut))
    return;
  VelaQuotes.confirm(q, { feeds: outage ? [] : VelaQuotes.demoFeeds() });
  const result = protectedPut
    ? (await deliveryPath(q)).steps
    : await path(q, "exercise");
  if (offer) {
    recordStep(offer, result[2]);
    focusId = offer.id;
  } else {
    const steps = result.slice(0, action === "buy" ? 3 : 2);
    focusId = ++seq;
    positions.unshift({
      q,
      steps,
      step: steps.at(-1),
      id: focusId,
      protected: protectedPut,
      comparison: spots[q.side],
    });
  }
  dialog.close();
  go("positions");
}
function askEnd(mode) {
  const p = current(),
    q = p.q;
  const detail = {
    exercise: [
      "Exercise " + q.side + "?",
      prettyState(q) +
        (p.protected
          ? ". Consent is active. You receive the strike and Vela reserves the token for the writer in one transaction."
          : ". The original premium has already been paid. Both assets move together or neither moves."),
    ],
    expire: [
      "Advance to expiry?",
      "The option will lapse. The writer keeps the premium and can reclaim " +
        backing(q) +
        ".",
    ],
    transfer: [
      "Transfer the option?",
      "Give account B the right to exercise this one lot. The lab will exercise it as B and show the net balance changes.",
    ],
    buyback: [
      "Sell back to the writer?",
      "Both simulated accounts approve a " +
        q.premium +
        " VUSD buyback. The writer recovers the collateral.",
    ],
    cancel: [
      "Cancel the offer?",
      "Return " + backing(q) + " to the writer. No premium will change hands.",
    ],
  }[mode];
  modal(
    detail[0],
    `<p>${detail[1]}</p>${tag("Terms", timeText(q.days) + " / " + q.strike + " VUSD")}${tag("Price reference", outage ? "Offline" : "Demo price")}
 ${bt("end-" + mode, "Confirm " + (mode === "expire" ? "expiry" : mode), "primary")}<p class="fine center">${via} · Simulation only</p>`,
  );
}
async function finish(mode) {
  const p = current();
  if (!p || p.step.status !== (mode === "cancel" ? "Open" : "Sold")) return;
  if (p.protected) {
    if (p.denied && mode === "exercise") return;
    const run = await deliveryPath(p.q);
    const next = {
      cancel: run.cancelled,
      expire: run.lapsed,
      exercise: run.steps[3],
    }[mode];
    if (!next) return;
    recordStep(p, next);
  } else {
    p.steps = await path(p.q, mode);
    p.step = p.steps.at(-1);
  }
  p.noFeed = outage;

  dialog.close();
  render();
  scrollTo(0, 0);
}
function head(kicker, heading, lead) {
  return `<section class="night"><div class="wrap mid"><div class="eyebrow">${kicker}</div><h1>${heading.endsWith("?") ? heading.slice(0, -1) + "<span>?</span>" : heading + "<span>.</span>"}</h1><p>${lead}</p></div></section>`;
}
function evidence() {
  if (proofId === 6) return consentProof();
  if (proofId === 5) return issuerProof();
  if (proofId === 4) return comparison();
  const row = proof.positions.find((p) => p.id === proofId);
  const txs = [row.write, row.buy, row.exercise || row.reclaim].map((h) =>
    proof.transactions.find((t) => t.hash === h),
  );
  const url = "https://stellar.expert/explorer/testnet/";
  const roles = (a) =>
    a === proof.buyer
      ? "Buyer"
      : a === proof.writer
        ? "Writer"
        : a === proof.contract
          ? "Escrow"
          : "Account";
  const change = (a) =>
    txs
      .flatMap((t) => t.transfers)
      .filter((t) => t.asset === a)
      .reduce(
        (n, t) =>
          n +
          (t.to === proof.buyer ? t.amount : 0) -
          (t.from === proof.buyer ? t.amount : 0),
        0,
      );
  return (
    head(
      "Stellar Testnet / 25 Dec 2026",
      "Settlement receipts",
      "Three recorded trades with test assets. Check both transfers and the collateral return directly on Stellar.",
    ) +
    `<div class="wrap page">
 <div class="optionbar">${proofTabs.map(([l, n]) => bt("proof-" + n, l, n === proofId ? "active" : "")).join("")}</div>
 <div class="position-layout proof"><section class="panel detail">
 <div class="row"><h2>${capital(row.side)} · 1 VSTK at 120 VUSD</h2><span class="stamp">${capital(row.status)}</span></div>
 <div class="metrics">${metric("Buyer", sign(change("VSTK")) + " <em>VSTK</em>")}${metric("After premium", sign(change("VUSD")) + " <em>VUSD</em>")}${metric("Final escrow", row.balances.escrow.every((x) => x === 0) ? "Empty" : "Check")}</div>
 ${txs
   .map(
     (
       t,
       i,
     ) => `<div class="proofline"><div class="row"><b>${["Collateral locked", "Premium paid", row.exercise ? "Physical settlement" : "Collateral returned"][i]}</b>${link(url + "tx/" + t.hash, short(t.hash))}</div>
 ${t.transfers.map((a) => `<div class="transfer">${roles(a.from)} ${icon("move-right")} ${roles(a.to)} <strong>${a.amount} ${a.asset}</strong></div>`).join("")}
 <small>Ledger ${num(t.ledger)} · Position ${t.index} · Fee ${(Number(t.feeStroops) / 1e7).toFixed(7)} XLM</small></div>`,
   )
   .join("")}
 <div class="row verify"><div id="status" role="status">Compare the 3 calls against Stellar RPC. Read only.</div>${bt("verify", "Verify on Stellar " + icon("shield-check"), "primary")}</div></section>
 <aside class="panel aside"><h3>Deployed contract</h3><p>Two Stellar Asset Contracts move test tokens VSTK and VUSD. The same Soroban contract handles the call, put and expiry.</p>
 <div class="hash">${proof.contract}</div>${link(url + "contract/" + proof.contract, "Open contract")}
 <details><summary>Deployment details</summary>${link(url + "tx/" + proof.deployment, "Deployment receipt")}<p>WASM SHA-256</p><div class="hash">${proof.wasm}</div><p>VSTK and VUSD issuer</p><div class="hash">${proof.base.issuer}</div></details>
 <p>The archived run has 5 setup transactions and 9 option calls. It uses two test signers under one script. Public Testnet history can expire.</p>
 ${bt("download", "Download receipts " + icon("download"), "outline")}</aside></div></div>`
  );
}
async function verify(button) {
  const status = $("#status"),
    pos = proof.positions.find((p) => p.id === proofId);
  status.textContent = "Checking envelopes, results and events…";
  button.disabled = true;
  try {
    const good = await Promise.all(
      [pos.write, pos.buy, pos.exercise || pos.reclaim].map(async (h) => {
        const resp = await fetch("https://soroban-testnet.stellar.org", {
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
        const { result: r } = await resp.json();
        if (!r || r.status === "NOT_FOUND") throw Error();
        const t = proof.transactions.find((a) => a.hash === h);
        return (
          r.status === "SUCCESS" &&
          r.txHash === h &&
          r.ledger === t.ledger &&
          r.applicationOrder === t.index &&
          r.envelopeXdr === raw[h].envelope &&
          r.resultXdr === raw[h].result &&
          JSON.stringify((r.events?.contractEventsXdr || []).flat()) ===
            JSON.stringify(t.events)
        );
      }),
    );
    status.textContent = good.every(Boolean)
      ? "All 3 calls match Stellar RPC, including the transfer events."
      : "Mismatch. Do not rely on these receipts.";
  } catch {
    status.textContent =
      "Live check unavailable. Testnet history may have expired. These are archived results.";
  } finally {
    button.disabled = false;
  }
}
function story() {
  modal(
    "A weekend stress test",
    `<p>Your desk has backup cash and wants to keep the whole token. You buy a seven-day put at a strike of 120. On Sunday the price falls to 96.</p>
 <div class="lines">${tag("Sell on Sunday", unit(96))}${tag("Exercise with issuer approval", unit(120))}${tag("Premium paid", unit(4))}${tag("After premium", unit(116))}</div>
 <div class="note"><b>20 more</b> than selling at 96. Selling 11/12 on Friday covers Monday’s 110 bill and leaves 118 in total. At 144, that partial sale leaves 122 against 140 with the put. Fees excluded.</div>
 <p>The writer agrees to buy your token. They lock 120 and collect 4. At 96 they lose 20. If the issuer blocks the sale through expiry, you lose the premium.</p>
 ${bt("preset", "Try the weekend put " + icon("arrow-right"), "primary")}<p class="fine center">Test assets only. The drop to 96 is hypothetical.</p>`,
  );
}
function guide() {
  return (
    head(
      "How it works",
      "A price you can choose to use",
      "An option gives its holder a choice. The writer takes the obligation and posts collateral before collecting the premium.",
    ) +
    `<div class="wrap page">
 <div class="panel detail ask"><h2>Start with a goal</h2><p>Choose an example or type a request using the format below. A local rule translates it into a ticket.</p>
 <form id="ask"><input id="intent" aria-label="Order request" value="Sell 1 VSTK at 120 in 7 days" maxlength="60" required><button class="primary">Build ticket ${icon("arrow-right")}</button></form>
 <div class="inline">${bt("goal-put", "Sell 1 VSTK at 120 in 7 days", "outline")}${bt("goal-call", "Buy 2 VSTK at 130 in 30 days", "outline")}</div>
 <p role="status" id="ask-info">1–10 tokens. Valid strikes are 100, 110, 120, 130 or 140. Terms are 1, 7 or 30 days.</p></div>
 <div class="lessons"><section><h2>Put · right to sell</h2><p>You own a token. The writer locks the full purchase price. Exercise by sending the token and receiving the agreed amount.</p>${bt("preset", "120 strike · 116 after premium " + icon("arrow-right"), "outline")}</section>
 <section><h2>Call · right to buy</h2><p>The writer deposits the asset. You pay only the premium up front. Exercising later requires the full strike amount.</p>${bt("cap", "Try a covered call " + icon("arrow-right"), "outline")}</section></div>
 <section class="panel detail"><h2>What happens if prices disappear?</h2><p>In this demo, the app pauses new quotes if the simulated feed goes offline. Existing contracts keep the original exchange amounts. Before expiry the holder must sign and deliver. Transfers must be allowed, and a reserved put still needs current trade consent. The Soroban contract makes both transfers in one transaction.</p>
 <details><summary>What is real?</summary><p>In Trade, Write and Positions, synthetic prices and simulated accounts let you explore the contract on a virtual clock. This version uses ${packed ? "recorded local WASM results" : "a local Soroban test host"}. Testnet proof contains separate signed network transactions with two issued test assets, plus a read-only RPC check.</p></details>
 <details><summary>What can go wrong?</summary><p>A buyer can lose the entire premium. A writer may have to buy above market or sell below it. An expired option cannot be exercised. A blocked asset, insufficient spendable balance or missing trustline can prevent delivery. A failed transfer rolls back the swap. There is no automatic exercise. With reserved delivery, a missing writer trustline delays the writer’s collection. The holder must still be able to send VSTK and receive VUSD.</p></details>
 <details><summary>Which tokens are eligible?</summary><p>The trial uses a fictional, transferable token. Reserved delivery requires current trade consent at purchase and exercise. If consent stays withdrawn, the premium is lost at expiry. Direct swaps are a separate technical control. A real issuer would need to permit the trade and contract custody. The holder must be able to send the token and receive the strike. A restricted writer must wait for the issuer to restore access. There is no automatic fund redemption.</p></details>
 <details><summary>Design credit</summary><p>Vela is an independent Stellar implementation of fully funded delivery options inspired by ${link("https://hackathons.solana.com/hackathons/stocklana/projects/a3436f56-dc4f-4454-9405-533b48823a52", "Roster Finance at Stocklana")}. Vela uses one fictional equity market, a full lot per position and two Stellar Asset Contracts.</p></details></section></div>`
  );
}
function render() {
  nav();
  root.innerHTML =
    page === "trade" || page === "write"
      ? market()
      : page === "positions"
        ? head(
            "Position manager / " + via,
            "Your options",
            "Exercise or let an option expire. Direct swaps also support transfers and buybacks.",
          ) +
          '<div class="wrap page">' +
          displayPositions() +
          "</div>"
        : page === "proof"
          ? evidence()
          : page === "history"
            ? historyPage()
            : guide();
  for (const anchor of document.querySelectorAll("a[data-proof]"))
    anchor.href = proofHash(Number(anchor.dataset.proof));
  if ($("#spot")) {
    const range = $("#spot");
    range.oninput = () => {
      spots[ticket.side] = Number(range.value);
      plot();
    };
    const picker = $("#plot");
    picker.onpointerdown = (e) => {
      picker.setPointerCapture(e.pointerId);
      updateChart(e);
    };
    picker.onpointermove = (e) => {
      if (picker.hasPointerCapture(e.pointerId)) updateChart(e);
    };
    const updateChart = (e) => {
      const b = picker.getBoundingClientRect();
      range.value = Math.max(
        60,
        Math.min(180, 60 + (120 * (e.clientX - b.left - 36)) / (b.width - 48)),
      );
      range.oninput();
    };
    plot();
  }
  if ($("#ask"))
    $("#ask").onsubmit = (e) => {
      e.preventDefault();
      const m = $("#intent")
        .value.trim()
        .match(
          /^(sell|buy)\s+(10|[1-9])\s+vstk\s+at\s+(100|110|120|130|140)\s+in\s+(1|7|30)\s+days?$/i,
        );
      if (!m) {
        $("#ask-info").textContent =
          "Check the format. Try “Sell 1 VSTK at 120 in 7 days”.";
        return;
      }
      Object.assign(ticket, {
        side: m[1].toLowerCase() === "buy" ? "call" : "put",
        qty: +m[2],
        strike: +m[3],
        days: +m[4],
      });
      scenarioTab = "payoff";
      go("trade");
    };
}
const proofRoutes = [
  "",
  "call",
  "put",
  "expiry",
  "comparison",
  "issuer",
  "consent",
];
const proofHash = (id) => "#proof/" + proofRoutes[id];
function route() {
  clearTimeout(noticeTimer);
  $("#toast").hidden = true;
  if (dialog.open) dialog.close();
  const [name, experiment] = location.hash.slice(1).split("/");
  page = ["guide", "positions", "proof", "trade", "write", "history"].includes(
    name,
  )
    ? name
    : "trade";
  if (page === "proof") {
    const selected = proofRoutes.indexOf(experiment);
    proofId = selected > 0 ? selected : 6;
  }
  render();
  window.scrollTo(0, 0);
}
function refresh(action) {
  const top = scrollY;
  render();
  window.scrollTo(0, top);
  const keep = document.querySelector('[data-do="' + action + '"]');
  if (keep && !keep.disabled) keep.focus({ preventScroll: true });
}
document.addEventListener("click", (e) => {
  const target = e.target.closest("[data-do],[data-proof]");
  if (!target) return;
  if (busy && target.dataset.do !== "resume" && target.dataset.do !== "outage")
    return;
  if (target.dataset.proof) {
    e.preventDefault();
    location.hash = proofHash(Number(target.dataset.proof));
    return;
  }
  const a = target.dataset.do;
  if (a === "close") return dialog.close();
  if (a === "story") return story();
  if (a === "explain") {
    location.hash = proofHash(isPut(ticket) ? 6 : 1);
    return;
  }
  if (["preset", "cap"].includes(a)) {
    dialog.close();
    Object.assign(ticket, {
      side: a === "preset" ? "put" : "call",
      qty: 1,
      days: 7,
      strike: 120,
    });
    spots[ticket.side] = isPut(ticket) ? 96 : 144;
    scenarioTab = "payoff";
    if (outage) {
      const showPaused = () => {
        render();
        const control = document.querySelector('[data-do="resume"]');
        control.scrollIntoView({ block: "center" });
        control.focus({ preventScroll: true });
        toast("Quotes are paused. Restore the demo feed to enter a new trade.");
      };
      if (page === "trade") showPaused();
      else {
        window.addEventListener("hashchange", showPaused, { once: true });
        go("trade");
      }
      return;
    }
    if (page === "trade") {
      render();
      review();
    } else {
      window.addEventListener("hashchange", () => review(), { once: true });
      go("trade");
    }
    return;
  }
  if (a.startsWith("goal-")) {
    $("#intent").value = target.textContent;
    return;
  }
  if (a === "instant" || a === "delayed") {
    if (pending.offer || !isPut(pending.q)) return;
    pending.protected = a === "delayed";
    dialog.querySelectorAll(".paths button").forEach((b) => {
      b.classList.toggle("checked", b === target);
      b.setAttribute("aria-pressed", b === target);
    });
    $("#choice").textContent = settlementInfo(
      pending.protected,
      pending.action === "write",
    );
    return;
  }
  if (a === "withdraw-consent" || a === "approve-consent") {
    const p = current();
    if (!p?.protected || p.step.status !== "Sold") return;
    return withBusy(target, async () => {
      const run = await deliveryPath(p.q);
      if (p.step.status !== "Sold") return;
      p.denied = a === "withdraw-consent";
      recordStep(p, p.denied ? run.withdrawn : run.steps[2], a);
      if (page === "positions") render();
    });
  }
  if (a === "check-consent")
    return checkArchive(
      target,
      $("#issuer-status"),
      VELA.consent.ticket.transactions.map((t) => [VELA.consent, t.hash]),
    );
  if (a === "save-consent") return downloadIssuer(VELA.consent);
  if (a === "market-check") return verifyMarket(target);
  if (a.startsWith("premium-")) {
    samplePremium = Number(a.slice(8));
    refresh(a);
    return;
  }
  if (a.startsWith("week-")) {
    sampleWeek = Number(a.slice(5));
    const w = VelaWeekly.analyze(VELA.weekly, samplePremium).weeks[sampleWeek];
    for (const b of document.querySelectorAll(".weekmark"))
      b.setAttribute("aria-pressed", b === target);
    $("#week-read").innerHTML = weekDetail(w);
    return;
  }
  if (a === "claim") return withBusy(target, claimPosition);
  if (a === "retry-claim") return simulateRepeatClaim(target);
  if (a === "check-issuer")
    return checkArchive(
      target,
      $("#issuer-status"),
      VELA.issuer.ticket.transactions.map((t) => [VELA.issuer, t.hash]),
    );
  if (a === "save-issuer") return downloadIssuer();
  if (a === "check-pair") return checkPair(target);
  if (a === "review") return review();
  if (a === "take") return review(current());
  if (a === "confirm") return withBusy(target, accept);
  if (a.startsWith("act-")) return askEnd(a.slice(4));
  if (a.startsWith("end-")) return withBusy(target, () => finish(a.slice(4)));
  if (a === "verify") return verify(target);
  if (a === "download") {
    const element = document.createElement("a");
    element.href = URL.createObjectURL(
      new Blob([JSON.stringify({ proof, transactions: raw }, null, 2)], {
        type: "application/json",
      }),
    );
    element.download = "Vela-Testnet.json";
    element.click();
    setTimeout(() => URL.revokeObjectURL(element.href), 3000);
    return;
  }
  if (a.startsWith("d-")) ticket.days = Number(a.slice(2));
  if (a.startsWith("s-")) ticket.strike = Number(a.slice(2));
  if (a === "more" || a === "less")
    ticket.qty = Math.min(
      10,
      Math.max(1, ticket.qty + (a === "more" ? 1 : -1)),
    );
  if (a === "put" || a === "call") ticket.side = a;
  if (a === "book" || a === "payoff") scenarioTab = a;
  if (a === "outage" || a === "resume") {
    outage = a === "resume" ? false : !outage;

    toast(
      outage ? "No fresh prices. New quotes paused." : "Demo prices restored.",
    );
  }
  if (a.startsWith("proof-")) {
    location.hash = proofHash(Number(a.slice(6)));
    return;
  }
  if (a.startsWith("pos-")) focusId = +a.slice(4);
  refresh(a);
});
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) dialog.close();
});
window.addEventListener("hashchange", route);
window.addEventListener("resize", plot);
