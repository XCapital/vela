// Additional invariants of the consent-enabled Testnet experiment.
import assert from "node:assert/strict";
import * as S from "@stellar/stellar-sdk";
import {
  passphrase,
  int,
  amount,
  addr,
  native,
  unit,
} from "./stellar.integration.mjs";

export const consentHash =
  "fcdbd494c987ecf0b32422b5e5ec7d0a43d455d8291bc0d2d766fe27f15106ef";
const X = S.xdr;
const encode = (x) => x.toXDR("base64");
const address = (x) => S.Address.fromScAddress(x).toString();
const symbol = (s) => S.nativeToScVal(s, { type: "symbol" });
const bool = (b) => X.ScVal.scvBool(b);
const valMap = (obj) =>
  X.ScVal.scvMap(
    Object.entries(obj).map(
      ([k, val]) => new X.ScMapEntry({ key: symbol(k), val }),
    ),
  );
const dataKey = (contract, key = X.ScVal.scvLedgerKeyContractInstance()) =>
  encode(
    X.LedgerKey.contractData(
      new X.LedgerKeyContractData({
        contract: new S.Address(contract).toScAddress(),
        key,
        durability: X.ContractDataDurability.persistent,
      }),
    ),
  );

// Execution time is local to the stellar-core node producing the diagnostic.
// Keep all other diagnostics, including the failing function, origin and code.
function diagnostics(events) {
  return events.map((e) => {
    const { topics, data } = e.event.body.v0;
    if (
      native(topics[0]) === "core_metrics" &&
      native(topics[1]) === "invoke_time_nsecs"
    ) {
      assert.equal(data.type, "scvU64");
      return [
        e.inSuccessfulContractCall,
        e.event.type.name,
        e.event.contractId,
        topics.map(encode),
      ];
    }
    return encode(e);
  });
}
export function compareMeta(saved, live, failedEvents) {
  const byOperation = (m) => m.operations.map((op) => op.events.map(encode));
  assert.deepEqual(byOperation(saved), byOperation(live));
  for (const key of ["txChangesBefore", "txChangesAfter", "events"])
    assert.deepEqual(saved[key].map(encode), live[key].map(encode));
  assert.equal(
    saved.sorobanMeta && encode(saved.sorobanMeta),
    live.sorobanMeta && encode(live.sorobanMeta),
  );
  assert.deepEqual(
    diagnostics(saved.diagnosticEvents),
    diagnostics(live.diagnosticEvents),
  );
  if (failedEvents !== null) {
    assert.ok(failedEvents?.length, "Missing RPC error diagnostics");
    assert.deepEqual(
      failedEvents.map(encode),
      live.diagnosticEvents.map(encode),
    );
  }
}

// Even a trapped invocation consumes a sequence number and pays XLM. Account
// changes at transaction scope are distinct from the operation effects.
function payer({ meta, row, tx, result }) {
  assert.deepEqual(meta.txChangesAfter, []);
  assert.deepEqual(
    meta.txChangesBefore.map((c) => c.type),
    ["ledgerEntryState", "ledgerEntryUpdated"],
  );
  const [before, after] = meta.txChangesBefore.map((c) => c.value.data.account);
  for (const a of [before, after]) {
    assert.equal(
      encode(a.accountId),
      encode(new S.Address(tx.source).toScAddress().accountId),
    );
  }
  assert.equal(after.seqNum, before.seqNum + 1n);
  assert.equal(after.seqNum, BigInt(tx.sequence));
  assert.equal(after.balance, before.balance);
  const marker = after.ext.v1.ext.v2.ext.v3;
  assert.equal(marker.seqLedger, row.ledger);
  assert.equal(marker.seqTime, BigInt(row.createdAt));
  if (before.ext.v1?.ext.v2?.ext.v3) {
    // A repeat payer already has sequence metadata. Nothing else may change.
    const expected = X.AccountEntry.fromXDR(before.toXDR());
    expected.seqNum = after.seqNum;
    expected.ext.v1.ext.v2.ext.v3.seqLedger = row.ledger;
    expected.ext.v1.ext.v2.ext.v3.seqTime = BigInt(row.createdAt);
    assert.equal(encode(expected), encode(after));
  }
  const charges = meta.events.map(({ stage, event }, i) => {
    assert.equal(
      stage.name,
      i === 0
        ? "transactionEventStageBeforeAllTxs"
        : "transactionEventStageAfterAllTxs",
    );
    assert.equal(
      S.Address.contract(event.contractId.value).toString(),
      S.Asset.native().contractId(passphrase),
    );
    const { topics, data } = event.body.v0;
    assert.deepEqual(
      topics.map(encode),
      [symbol("fee"), addr(tx.source)].map(encode),
    );
    assert.equal(data.type, "scvI128");
    const fee = native(data);
    assert.ok(i === 0 ? fee > 0n : fee < 0n);
    return fee;
  });
  assert.ok([1, 2].includes(charges.length));
  const refund = charges[1] ?? 0n;
  assert.equal(charges[0] + refund, result.feeCharged);
  assert.ok(result.feeCharged > 0n && charges[0] <= BigInt(tx.fee));
  if (meta.sorobanMeta) {
    const costs = meta.sorobanMeta.ext.v1;
    const resources = tx.toEnvelope().value.tx.ext.sorobanData.resourceFee;
    assert.equal(
      resources + refund,
      costs.totalNonRefundableResourceFeeCharged +
        costs.totalRefundableResourceFeeCharged,
    );
    if (result.result.type === "txFailed") {
      assert.equal(costs.totalRefundableResourceFeeCharged, 0n);
      assert.equal(costs.rentFeeCharged, 0n);
    }
  }
  const post = X.LedgerEntryData.fromXDR(
    meta.txChangesBefore[1].value.data.toXDR(),
  );
  post.account.balance -= refund;
  return {
    start: before.balance + charges[0],
    end: post.account.balance,
    image: encode(post),
  };
}

function checkFailure(p, raw, denied, paid) {
  assert.equal(p.preparedHash, p.failed);
  assert.equal(denied.tx.source, p.buyer);
  assert.equal(denied.tx.operations.length, 1);
  assert.ok(denied.row.createdAt < p.expiry);
  assert.deepEqual(denied.events, []);
  assert.deepEqual(denied.transfers, []);
  // The same invocation and buyer authorization succeed following reapproval.
  // This equality cannot establish when the failed envelope was signed.
  const a = denied.tx.toEnvelope().value.tx,
    b = paid.tx.toEnvelope().value.tx;
  assert.equal(encode(a.operations[0]), encode(b.operations[0]));
  assert.equal(BigInt(paid.tx.sequence), BigInt(denied.tx.sequence) + 1n);
  const d = denied.meta.diagnosticEvents;
  const sim = raw.simulations.policy;
  assert.equal(sim.events.length, 4);
  assert.deepEqual(d.slice(0, 4).map(encode), sim.events);
  const actions = d.map((e) => {
    assert.equal(e.inSuccessfulContractCall, false);
    assert.equal(e.event.type.name, "diagnostic");
    const { contractId, body } = e.event;
    return [
      contractId && S.Address.contract(contractId.value).toString(),
      body.v0.topics.map(native),
      native(body.v0.data),
    ];
  });
  const code = { type: "contract", code: 12 };
  assert.deepEqual(actions.slice(0, 5), [
    [
      null,
      [
        "fn_call",
        new S.Address(p.contract).toScAddress().contractId.value,
        "exercise_safe",
      ],
      [1n, p.buyer],
    ],
    [p.contract, ["error", code], ["failing with contract error", 12]],
    [
      p.contract,
      ["error", code],
      "escalating error to VM trap from failed host function call: fail_with_error",
    ],
    [
      p.contract,
      ["log"],
      ["VM call trapped with HostError", "exercise_safe", code],
    ],
    [null, ["host_fn_failed", code], null],
  ]);
  assert.equal(
    encode(d[0].event.body.v0.data),
    encode(X.ScVal.scvVec([int(1), addr(p.buyer)])),
  );
  const metrics = new Map();
  for (const [origin, [type, name], value] of actions.slice(5)) {
    assert.equal(origin, null);
    assert.equal(type, "core_metrics");
    assert.equal(typeof value, "bigint");
    assert.ok(!metrics.has(name));
    metrics.set(name, value);
  }
  for (const key of ["write_entry", "ledger_write_byte", "emit_event"])
    assert.equal(metrics.get(key), 0n);
}

// Account for every non-TTL operation write, including the state before
// purchase. The sold snapshot alone would miss a forged preimage on buy.
function checkImages(p, snapshots, txs) {
  const values = (stage) => snapshots[stage].values;
  const get = (field) => txs.get(p[field]).meta.operations[0];
  const fixture = txs.get(p.transactions[0].hash).meta.operations;
  const line = (i) =>
    fixture[i].changes.find(
      (c) =>
        c.type === "ledgerEntryUpdated" && c.value.data.type === "trustline",
    ).value.data;
  const issued = line(4);
  const initial = values("before").slice();
  initial[0] = initial[6] = null;
  initial[2] = encode(issued);
  initial[4] = encode(line(9));
  assert.equal(issued.value.balance, 1000n * unit);
  assert.equal(line(9).value.balance, 1000n * unit);
  const deployed = get("deployment").changes.find(
    (c) => c.type === "ledgerEntryCreated" && c.value.data.contractData,
  ).value.data;
  initial[8] = encode(deployed);
  const instance = deployed.value.val.value;
  assert.equal(
    Buffer.from(instance.executable.wasmHash.value).toString("hex"),
    p.wasm,
  );
  assert.equal(address(deployed.value.contract), p.contract);
  assert.deepEqual(
    instance.storage.map((k) => [native(k.key), native(k.val)]),
    [
      ["assets", { base: p.base.contract, quote: p.quote.contract }],
      ["totals", { base: 0n, quote: 0n }],
    ],
  );
  const open = values("before").slice();
  const ticket = X.LedgerEntryData.fromXDR(open[0], "base64");
  const fields = ticket.value.val.map;
  fields.find((f) => native(f.key) === "status").val = X.ScVal.scvVec([
    symbol("Open"),
  ]);
  fields.find((f) => native(f.key) === "holder").val = X.ScVal.scvVoid();
  open[0] = encode(ticket);
  open[4] = initial[4];
  const locked = X.LedgerEntryData.fromXDR(initial[2], "base64");
  locked.value.balance -= 120n * unit;
  open[2] = encode(locked);
  function changes(field, from, to, indices) {
    const actual = get(field)
      .changes.filter((c) => c.value.data.type !== "ttl")
      .map((c) => c.type + ":" + encode(c.value.data));
    const expected = indices.flatMap((i) =>
      from[i] === null
        ? ["ledgerEntryCreated:" + to[i]]
        : ["ledgerEntryState:" + from[i], "ledgerEntryUpdated:" + to[i]],
    );
    assert.deepEqual(actual.sort(), expected.sort(), field + " ledger effects");
  }
  changes("write", initial, open, [0, 2, 6, 8]);
  changes("buy", open, values("before"), [0, 2, 4, 8]);
  changes("revokeWriter", values("before"), values("writerRevoked"), [1]);
  changes(
    "safeExercise",
    values("permitted"),
    values("safePaid"),
    [0, 3, 4, 5, 6, 8],
  );
  changes(
    "restoreWriter",
    values("pendingAfterExpiry"),
    values("restored"),
    [1],
  );
  changes("claim", values("restored"), values("after"), [0, 1, 5, 8]);
}

export function verifyConsent(p, raw, txs, history) {
  const { contract, writer, buyer } = p;
  const issuer = p.base.issuer;
  const get = (field) => txs.get(p[field]);
  const snapshots = raw.snapshots;
  const key = snapshots.before.keys;
  const consentKey = X.ScVal.scvVec([symbol("consent"), int(1)]);
  const permission = dataKey(contract, consentKey);
  const code = encode(
    X.LedgerKey.contractCode(
      new X.LedgerKeyContractCode({ hash: Buffer.from(p.wasm, "hex") }),
    ),
  );
  const base = dataKey(p.base.contract),
    quote = dataKey(p.quote.contract);
  // One pinned code entry, and the same persistent decision for approval,
  // purchase, the failed exercise and the successful retry.
  function footprint(field, reads, writes) {
    const { tx, meta } = get(field);
    const fp = tx.toEnvelope().value.tx.ext.sorobanData.resources.footprint;
    assert.deepEqual(
      fp.readOnly.map(encode).sort(),
      [code, ...reads].sort(),
      field + " reads",
    );
    assert.deepEqual(
      fp.readWrite.map(encode).sort(),
      writes.sort(),
      field + " writes",
    );
    if (field !== "failed")
      assert.equal(meta.sorobanMeta.returnValue.type, "scvVoid");
  }
  footprint("write", [key[7], quote], [key[2], key[6], key[0], key[8]]);
  footprint(
    "buy",
    [base, key[6], quote, permission],
    [key[2], key[4], key[0], key[8]],
  );
  for (const field of ["failed", "safeExercise"])
    footprint(
      field,
      [key[7], base, quote, permission],
      [key[3], key[4], key[5], key[6], key[0], key[8]],
    );
  footprint("claim", [base], [key[1], key[5], key[0], key[8]]);

  const sac = txs
    .get(p.transactions[1].hash)
    .meta.operations[0].changes.find((c) => c.value.data.contractData);
  assert.equal(sac.type, "ledgerEntryCreated");
  const instance = sac.value.data.contractData;
  assert.equal(address(instance.contract), p.base.contract);
  assert.equal(instance.key.type, "scvLedgerKeyContractInstance");
  assert.equal(
    instance.val.value.executable.type,
    "contractExecutableStellarAsset",
  );
  const adminKey = X.ScVal.scvVec([symbol("Admin")]);
  const admins = instance.val.value.storage.filter(
    (k) => encode(k.key) === encode(adminKey),
  );
  assert.deepEqual(
    admins.map((k) => encode(k.val)),
    [encode(addr(issuer))],
  );

  const c = new S.Contract(contract);
  const decide = (args) =>
    c.call("decide", ...args).body.value.hostFunction.value;
  const terms = {
    writer: addr(writer),
    qty: amount(1),
    strike: amount(120),
    premium: amount(4),
    expiry: int(p.expiry),
  };
  const state = (allowed) =>
    valMap({ admin: addr(issuer), allowed: bool(allowed), buyer: addr(buyer) });
  for (const [field, allowed] of [
    ["approve", true],
    ["withdraw", false],
    ["reapprove", true],
  ]) {
    footprint(field, [base, key[0], key[8]], [permission]);
    const { tx, meta, row, actions } = get(field);
    assert.equal(tx.source, issuer);
    assert.ok(row.createdAt < p.expiry);
    const args = [int(1), addr(buyer), bool(allowed)];
    const op = tx.operations[0];
    assert.equal(op.func.type, "hostFunctionTypeInvokeContract");
    assert.equal(encode(op.func.value), encode(decide(args)));
    assert.equal(op.auth.length, 1);
    const [{ credentials, rootInvocation: root }] = op.auth;
    assert.equal(credentials.type, "sorobanCredentialsSourceAccount");
    assert.equal(root.function.type, "sorobanAuthorizedFunctionTypeContractFn");
    assert.equal(
      encode(root.function.value),
      encode(decide([...args, ...Object.values(terms)])),
    );
    assert.deepEqual(root.subInvocations, []);
    const details = {
      admin: addr(issuer),
      allowed: bool(allowed),
      buyer: addr(buyer),
      ...terms,
    };
    const sorted = Object.fromEntries(
      Object.keys(details)
        .sort()
        .map((k) => [k, details[k]]),
    );
    const { events, changes } = meta.operations[0];
    assert.equal(events.length, 1);
    assert.equal(events[0].type.name, "contract");
    const body = events[0].body.v0;
    assert.deepEqual(
      body.topics.map(encode),
      [symbol("consent"), int(1)].map(encode),
    );
    assert.equal(encode(body.data), encode(valMap(sorted)));
    assert.deepEqual(actions, [
      { contract, topics: ["consent", 1n], data: native(valMap(sorted)) },
    ]);
    const writes = changes.filter((c) => c.value.data.type !== "ttl");
    assert.deepEqual(
      writes.map((c) => c.type),
      field === "approve"
        ? ["ledgerEntryCreated"]
        : ["ledgerEntryState", "ledgerEntryUpdated"],
    );
    for (const entry of writes) {
      const data = entry.value.data.contractData;
      assert.equal(address(data.contract), contract);
      assert.equal(data.durability.name, "persistent");
      assert.equal(encode(data.key), encode(consentKey));
      assert.equal(
        encode(data.val),
        encode(state(entry.type === "ledgerEntryState" ? !allowed : allowed)),
      );
    }
  }

  checkImages(p, snapshots, txs);
  checkFailure(p, raw, get("failed"), get("safeExercise"));
  const fund = (who) => ({
    contract: S.Asset.native().contractId(passphrase),
    topics: ["transfer", issuer, who, "native"],
    data: 100n * unit,
  });
  const mint = (who, asset, n) => ({
    contract: asset.contract,
    topics: ["mint", who, asset.code + ":" + issuer],
    data: n * unit,
  });
  assert.deepEqual(txs.get(p.transactions[0].hash).actions, [
    fund(writer),
    mint(writer, p.quote, 1000n),
    fund(buyer),
    mint(buyer, p.base, 10n),
    mint(buyer, p.quote, 1000n),
  ]);
  const lastBalance = new Map([
    [writer, 100n * unit],
    [buyer, 100n * unit],
  ]);
  let currentIssuer;
  for (const entry of txs.values()) {
    const { row, tx } = entry;
    const { start, end, image } = payer(entry);
    if (lastBalance.has(tx.source))
      assert.equal(start, lastBalance.get(tx.source));
    lastBalance.set(
      tx.source,
      row.label === "Fixture" ? end - 200n * unit : end,
    );
    if (tx.source === issuer) currentIssuer = image;
    const next = p.transactions.find((t) => t.ledger > row.ledger);
    for (const snap of Object.values(snapshots)) {
      if (snap.ledger >= row.ledger && (!next || snap.ledger < next.ledger))
        assert.equal(snap.values[7], currentIssuer);
    }
  }
  // These snapshots deliberately exclude the decision key. Its changes are
  // checked in the exact operation images above. The other eight keys must
  // remain byte-identical up to the successful exercise.
  for (const stage of ["stopped", "refused", "afterFailure", "permitted"]) {
    for (const [i, v] of snapshots.writerRevoked.values.entries())
      if (i !== 7) assert.equal(snapshots[stage].values[i], v);
  }
  assert.deepEqual(snapshots.refused.values, snapshots.afterFailure.values);
  for (const [name, snap] of Object.entries(snapshots)) {
    const after = ["pendingAfterExpiry", "restored", "after", "final"].includes(
      name,
    );
    const time = history.get(snap.ledger).time;
    assert.ok(after ? time > p.expiry : time < p.expiry);
  }
}
