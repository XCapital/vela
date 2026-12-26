// Offline validates the internal consistency of signed records. Only --online
// checks their existence with Stellar Testnet and checks the current state.
import * as S from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  rpc,
  passphrase,
  int,
  addr,
  unit,
  native,
  digest,
  parse,
  archive,
  serialize,
} from "./stellar.integration.mjs";
import { collectIssuer, unpackIssuer, deliveryHash } from "./issuer-state.mjs";

import { verifyConsent, compareMeta, consentHash } from "./consent-audit.mjs";

const consent = process.argv.includes("--consent");
const prefix = consent ? "consent" : "issuer";
const online = process.argv.includes("--online");
const dir =
  process.argv.find((s) => s.startsWith("--dir="))?.slice(6) || "evidence";
const p = JSON.parse(readFileSync(dir + "/" + prefix + ".json"));
const rawFile = JSON.parse(readFileSync(dir + "/" + prefix + "-archive.json"));
const records = rawFile.tx;
assert.deepEqual(
  p.transactions.map((x) => x.label),
  [
    "Fixture",
    "Deploy VSTK",
    "Deploy VUSD",
    "Upload WASM",
    "Deploy Vela",
    "Write put",
    ...(consent ? ["Approve ticket"] : []),
    "Buy put",
    ...(consent
      ? []
      : [
          "Revoke buyer VSTK",
          "Restore buyer VSTK",
          "Revoke contract VSTK",
          "Restore contract VSTK",
        ]),
    "Revoke writer VSTK",
    ...(consent
      ? ["Withdraw consent", "Exercise denied", "Reapprove custody"]
      : []),
    "Reserve delivery",
    "Restore writer VSTK",
    "Deliver to writer",
  ],
);
const { writer, buyer, contract } = p;
const issuer = p.base.issuer;
const receive = (x) => S.Address.fromScAddress(x).toString();

assert.equal(p.wasm, consent ? consentHash : deliveryHash);
assert.equal(p.network, "Stellar Testnet");
assert.equal(
  digest(
    readFileSync(consent ? "evidence/consent.wasm" : "evidence/safe.wasm"),
  ),
  p.wasm,
);
if (consent && dir !== "evidence" && existsSync(dir + "/consent.wasm"))
  assert.equal(digest(readFileSync(dir + "/consent.wasm")), p.wasm);
assert.equal(p.quote.issuer, issuer);
assert.equal(new Set([issuer, writer, buyer]).size, 3);
assert.deepEqual([p.base.code, p.quote.code], ["VSTK", "VUSD"]);
assert.equal(p.id, 1);
assert.ok(Number.isSafeInteger(p.expiry));
assert.equal(p.transactions.length, 15);
assert.equal(Object.keys(records).length, p.transactions.length);
assert.equal(
  new Set(p.transactions.map((t) => t.hash)).size,
  p.transactions.length,
);

if (online) {
  assert.equal((await rpc.getNetwork()).passphrase, passphrase);
  assert.equal(digest(await rpc.getContractWasmByContractId(contract)), p.wasm);
}
const xdr = (x) => x.toXDR("base64");
const hex = (x) => Buffer.from(x.value).toString("hex");
const history = new Map();
let previousHash;
const submitted = new Set(p.transactions.map((t) => t.ledger));
for (const item of rawFile.history) {
  const { header: h, hash } = S.xdr.LedgerHeaderHistoryEntry.fromXDR(
    item.header,
    "base64",
  );
  assert.equal(hex(hash), digest(h.toXDR()));
  if (previousHash) assert.equal(hex(h.previousLedgerHash), previousHash);
  previousHash = hex(hash);
  assert.equal(h.ledgerSeq, p.transactions[0].ledger + history.size);
  const time = Number(h.scpValue.closeTime);
  if (history.size) assert.ok(history.get(h.ledgerSeq - 1).time < time);
  const entry = { time };
  if (submitted.has(h.ledgerSeq)) {
    const set = S.xdr.TransactionResultSet.fromXDR(item.results, "base64");
    assert.equal(digest(set.toXDR()), hex(h.txSetResultHash));
    entry.results = set.results;
  }
  history.set(h.ledgerSeq, entry);
}
assert.equal(p.transactions[0].ledger + history.size - 1, p.final.ledger);
if (online) {
  // The final header anchors every preceding archived header.
  const response = await rpc.getLedgers({
    startLedger: p.final.ledger,
    pagination: { limit: 1 },
  });
  assert.equal(
    xdr(response.ledgers[0].headerXdr),
    rawFile.history.at(-1).header,
  );
}
const txs = new Map();
const sequences = new Map();
let previous;
for (const row of p.transactions) {
  const { hash } = row;
  const failed = consent && row.label === "Exercise denied";
  const expected = failed ? "FAILED" : "SUCCESS";
  if (consent) assert.equal(row.outcome, expected);
  const raw = records[hash];
  assert.ok(raw, "Missing XDR for " + hash);
  const parsed = parse(raw);
  const { results, time } = history.get(row.ledger);
  assert.equal(time, row.createdAt);
  assert.ok(
    Number.isInteger(row.index) && row.index > 0 && row.index <= results.length,
    "Invalid ledger index for " + hash,
  );
  const inclusion = results[row.index - 1];
  assert.equal(hex(inclusion.transactionHash), hash);
  assert.equal(xdr(inclusion.result), raw.result);
  if (online) {
    const live = await rpc.getTransaction(hash);
    assert.equal(
      live.status,
      expected,
      hash + " missing or unexpected status. RPC history can expire.",
    );
    assert.equal(live.txHash, hash);
    assert.equal(Number(live.createdAt), row.createdAt);
    assert.equal(live.ledger, row.ledger);
    assert.equal(live.applicationOrder, row.index);
    const net = archive(live);
    assert.equal(net.envelope, raw.envelope);
    assert.equal(net.result, raw.result);
    // Compare ordered events, not incidental ordering of unrelated state entries.
    const liveParsed = parse(net);
    assert.deepEqual(liveParsed.events, row.events);
    assert.deepEqual(liveParsed.ret, parsed.ret);
    const changes = (obj) =>
      obj.meta.operations.map((op) => op.changes.map(xdr).sort());
    assert.deepEqual(changes(liveParsed), changes(parsed));
    if (consent)
      compareMeta(
        parsed.meta,
        liveParsed.meta,
        failed ? live.diagnosticEventsXdr : null,
      );
  }
  assert.ok(row.ledger > 0);
  if (previous) assert.ok(previous.ledger < row.ledger);
  previous = row;
  const { tx, result, events, transfers, meta } = parsed;
  assert.equal(Buffer.from(tx.hash()).toString("hex"), hash);
  assert.equal(tx.source, row.source);
  assert.ok(row.createdAt >= Number(tx.timeBounds.minTime));
  assert.ok(row.createdAt <= Number(tx.timeBounds.maxTime));
  assert.equal(tx.toXDR(), raw.envelope);
  const required = new Set([
    tx.source,
    ...tx.operations.map((op) => op.source).filter(Boolean),
  ]);
  if (sequences.has(tx.source))
    assert.equal(BigInt(tx.sequence), sequences.get(tx.source) + 1n);
  sequences.set(tx.source, BigInt(tx.sequence));
  assert.equal(tx.signatures.length, required.size);
  for (const key of required) {
    const signer = S.Keypair.fromPublicKey(key);
    assert.ok(
      tx.signatures.some(
        (s) =>
          Buffer.from(s.hint.value).equals(signer.signatureHint()) &&
          signer.verify(tx.hash(), s.signature.value),
      ),
      "Missing signature for " + key,
    );
  }
  assert.equal(result.result.type, failed ? "txFailed" : "txSuccess");
  assert.equal(String(result.feeCharged), row.feeStroops);
  assert.equal(result.result.results.length, tx.operations.length);
  assert.equal(meta.operations.length, failed ? 0 : tx.operations.length);
  if (failed) {
    assert.equal(
      result.result.results[0].tr.invokeHostFunctionResult.type,
      "invokeHostFunctionTrapped",
    );
    assert.equal(meta.sorobanMeta.returnValue, null);
    assert.deepEqual(meta.diagnosticEvents.map(xdr), raw.diagnostics);
  } else if (tx.operations[0].type === "invokeHostFunction") {
    assert.ok(meta.sorobanMeta);
    assert.equal(tx.operations[0].source, undefined);
    // Bind the decoded return value and ordered contract events to this result.
    assert.equal(tx.operations.length, 1);
    const success = new S.xdr.InvokeHostFunctionSuccessPreImage({
      returnValue: meta.sorobanMeta.returnValue,
      events: meta.operations[0].events,
    });
    const onRecord =
      result.result.results[0].tr.invokeHostFunctionResult.success;
    assert.equal(
      digest(success.toXDR()),
      Buffer.from(onRecord.value).toString("hex"),
    );
  }
  assert.deepEqual(events, row.events);
  assert.deepEqual(transfers, row.transfers);
  txs.set(hash, { ...parsed, row });
}

const setup = p.transactions.slice(0, 5).map((row) => txs.get(row.hash));
assert.ok(setup.every((e) => e.tx.source === issuer));
const base = new S.Asset("VSTK", issuer),
  quote = new S.Asset("VUSD", issuer);
assert.equal(base.contractId(passphrase), p.base.contract);
assert.equal(quote.contractId(passphrase), p.quote.contract);
function exactOps(tx, list) {
  assert.deepEqual(tx.toEnvelope().value.tx.operations.map(xdr), list.map(xdr));
}
const O = S.Operation;
exactOps(setup[0].tx, [
  O.setOptions({ setFlags: S.AuthRevocableFlag }),
  O.createAccount({ destination: writer, startingBalance: "100" }),
  O.changeTrust({ source: writer, asset: base }),
  O.changeTrust({ source: writer, asset: quote }),
  O.payment({ destination: writer, asset: quote, amount: "1000" }),
  O.createAccount({ destination: buyer, startingBalance: "100" }),
  O.changeTrust({ source: buyer, asset: base }),
  O.payment({ destination: buyer, asset: base, amount: "10" }),
  O.changeTrust({ source: buyer, asset: quote }),
  O.payment({ destination: buyer, asset: quote, amount: "1000" }),
]);
for (const [i, asset] of [
  [1, base],
  [2, quote],
]) {
  exactOps(setup[i].tx, [O.createStellarAssetContract({ asset })]);
  assert.equal(setup[i].tx.operations.length, 1);
  assert.equal(setup[i].ret, asset.contractId(passphrase));
  const create = setup[i].tx.operations[0].func.value;
  assert.equal(
    xdr(create.contractIdPreimage.fromAsset),
    xdr(asset.toXdrObject()),
  );
  assert.equal(create.executable.type, "contractExecutableStellarAsset");
}
assert.equal(
  setup[3].tx.operations[0].func.type,
  "hostFunctionTypeUploadContractWasm",
);
assert.deepEqual(setup[3].tx.operations[0].auth, []);
assert.equal(digest(setup[3].tx.operations[0].func.value), p.wasm);
assert.equal(Buffer.from(setup[3].ret).toString("hex"), p.wasm);
const deployment = txs.get(p.deployment);
assert.equal(deployment, setup[4]);
assert.equal(deployment.ret, contract);
const deployOp = deployment.tx.operations[0];
const create = deployOp.func.value;
assert.equal(deployOp.func.type, "hostFunctionTypeCreateContractV2");
assert.equal(deployOp.auth.length, 1);
const [deployAuth] = deployOp.auth;
assert.equal(deployAuth.credentials.type, "sorobanCredentialsSourceAccount");
assert.equal(
  deployAuth.rootInvocation.function.type,
  "sorobanAuthorizedFunctionTypeCreateContractV2HostFn",
);
assert.equal(xdr(deployAuth.rootInvocation.function.value), xdr(create));
assert.deepEqual(deployAuth.rootInvocation.subInvocations, []);
// Re-derive the deployment address from the signed salt, deployer and network.
const preimage = S.xdr.HashIdPreimage.envelopeTypeContractId(
  new S.xdr.HashIdPreimageContractId({
    networkId: S.hash(Buffer.from(passphrase)),
    contractIdPreimage: create.contractIdPreimage,
  }),
);
assert.equal(receive(create.contractIdPreimage.fromAddress.address), issuer);
assert.equal(S.Address.contract(S.hash(preimage.toXDR())).toString(), contract);
assert.equal(
  Buffer.from(create.executable.value.value).toString("hex"),
  p.wasm,
);
assert.deepEqual(
  create.constructorArgs.map(xdr),
  [addr(p.base.contract), addr(p.quote.contract)].map(xdr),
);

const strike = 120n * unit,
  premium = 4n * unit,
  id = 1n,
  expiry = BigInt(p.expiry);
const transfer = (asset, from, to, amount) => ({
  contract: asset.contract,
  topics: ["transfer", from, to, asset.code + ":" + issuer],
  data: amount,
});
function details(status) {
  const open = status === "Open";
  const delivery = status === "DeliveryPending";
  const funded = open || status === "Sold";
  return {
    writer,
    holder: open ? null : buyer,
    qty: unit,
    strike,
    premium,
    expiry,
    reserved_base: delivery ? unit : 0n,
    reserved_quote: funded ? strike : 0n,
  };
}
function call(tx, name, args, destination = contract) {
  assert.equal(tx.operations.length, 1);
  const op = tx.operations[0];
  assert.equal(op.source, undefined);
  assert.equal(op.func.type, "hostFunctionTypeInvokeContract");
  const fn = op.func.value;
  assert.equal(receive(fn.contractAddress), destination);
  assert.equal(String(fn.functionName), name);
  assert.deepEqual(fn.args.map(native), args);
  // Check XDR types too. A native bigint alone cannot distinguish u64 and i128.
  const typed = (v, i) => {
    if (typeof v === "string") return addr(v);
    if (typeof v === "boolean") return S.xdr.ScVal.scvBool(v);
    const u64 = name === "write" ? i === 1 || i === 5 : i === 0;
    return u64 ? int(v) : S.nativeToScVal(v, { type: "i128" });
  };
  assert.deepEqual(fn.args.map(xdr), args.map(typed).map(xdr));
  if (!tx.signatures.length) return;
  const auth = tx.operations[0].auth;
  if (name === "claim_writer") {
    // The buyer pays the relay fee. The fixed recipient signs nothing.
    assert.equal(auth.length, 0);
    return;
  }
  assert.equal(auth.length, 1);
  assert.equal(auth[0].credentials.type, "sorobanCredentialsSourceAccount");
  const root = auth[0].rootInvocation;
  assert.equal(root.function.type, "sorobanAuthorizedFunctionTypeContractFn");
  assert.equal(xdr(root.function.value), xdr(fn));
  const expected = {
    write: [p.quote.contract, writer, contract, strike],
    buy: [p.quote.contract, buyer, writer, premium],
    exercise_safe: [p.base.contract, buyer, contract, unit],
  }[name];
  if (!expected) {
    assert.equal(name, "set_authorized");
    assert.equal(root.subInvocations.length, 0);
    return;
  }
  assert.equal(root.subInvocations.length, 1);
  const sub = root.subInvocations[0];
  assert.equal(sub.function.type, "sorobanAuthorizedFunctionTypeContractFn");
  const move = sub.function.value;
  assert.deepEqual(
    move.args.map((v) => v.type),
    ["scvAddress", "scvAddress", "scvI128"],
  );
  assert.equal(sub.subInvocations.length, 0);
  assert.equal(String(move.functionName), "transfer");
  assert.deepEqual(
    [receive(move.contractAddress), ...move.args.map(native)],
    expected,
  );
}
let n = 5;
function check(field, method, signer, args, status, moves) {
  const hash = p[field];
  const current = p.transactions[n++];
  assert.equal(current.hash, hash);
  assert.equal(current.source, signer);
  const { tx, actions } = txs.get(hash);
  call(tx, method, args);
  assert.deepEqual(actions, [
    ...moves,
    {
      contract,
      topics: ["delivery", id, [status]],
      data: details(status),
    },
  ]);
  if (field === "claim") assert.ok(current.createdAt > p.expiry);
  else assert.ok(current.createdAt < p.expiry);
  return current;
}
check(
  "write",
  "write",
  writer,
  [writer, id, unit, strike, premium, expiry],
  "Open",
  [transfer(p.quote, writer, contract, strike)],
);
if (consent) assert.equal(p.transactions[n++].hash, p.approve);
check("buy", "buy", buyer, [id, buyer, premium], "Sold", [
  transfer(p.quote, buyer, writer, premium),
]);

const json = (x) => JSON.parse(serialize(x));
const sold = { writer: [0, 884], buyer: [10, 996], escrow: [0, 120] };
const paid = { writer: [0, 884], buyer: [9, 1116], escrow: [1, 0] };
const claimed = { writer: [1, 884], buyer: [9, 1116], escrow: [0, 0] };
const snapshots = rawFile.snapshots;
// These three balances do not move on purchase. Match them to their last
// committed images in the fixture and writer collateral transaction.
for (const [hash, op, index, kind] of [
  [setup[0].row.hash, 2, 1, "ledgerEntryCreated"],
  [setup[0].row.hash, 7, 3, "ledgerEntryUpdated"],
  [p.write, 0, 6, "ledgerEntryCreated"],
]) {
  const changes = txs.get(hash).meta.operations[op].changes;
  assert.ok(
    changes.some(
      (c) =>
        c.type === kind && xdr(c.value.data) === snapshots.before.values[index],
    ),
  );
}
let prior,
  numSnapshots = 0;
function snapshot(stage, status, balances, disabled = null, field = null) {
  const raw = snapshots[stage],
    item = p[stage];
  assert.deepEqual(json(unpackIssuer(p, raw)), item);
  assert.deepEqual(item.balances, balances);
  assert.deepEqual(item.reserves, balances.escrow);
  assert.equal(item.status, status);
  assert.deepEqual(
    item.ticket,
    json({ id, status: [status], ...details(status) }),
  );
  assert.deepEqual(item.authorized, {
    writer: disabled !== "writer",
    buyer: disabled !== "buyer",
    escrow: disabled !== "escrow",
  });
  assert.equal(
    item.escrowEntry,
    raw.ledger >=
      txs.get(consent ? p.safeExercise : p.revokeContract).row.ledger,
  );
  assert.ok(history.has(raw.ledger));
  if (prior) assert.ok(raw.ledger >= prior.ledger);
  if (field) {
    const { row, meta } = txs.get(p[field]);
    if (prior) assert.ok(row.ledger > prior.ledger);
    assert.ok(raw.ledger >= row.ledger);
    // Compare each changed trustline, ticket, custody entry and aggregate
    // reserve directly to its pre/post image in this transaction's metadata.
    // The issuer's fee and sequence number are outside the operation.
    const changes = meta.operations[0]?.changes ?? [];
    const matches = (value, kind) =>
      changes.some((c) => c.type === kind && xdr(c.value.data) === value);
    for (const [i, value] of raw.values.entries()) {
      if (i === 7) continue;
      if (!prior) {
        if ([0, 2, 4, 8].includes(i))
          assert.ok(matches(value, "ledgerEntryUpdated"));
        continue;
      }
      const before = prior.values[i];
      if (before === value) continue;
      if (before !== null) assert.ok(matches(before, "ledgerEntryState"));
      assert.ok(
        matches(
          value,
          before === null ? "ledgerEntryCreated" : "ledgerEntryUpdated",
        ),
      );
    }
  } else assert.deepEqual(raw.values, prior.values);
  prior = raw;
  numSnapshots++;
}
function authorization(field, who, allowed, stage, disabled) {
  const row = p.transactions[n++];
  assert.equal(row.hash, p[field]);
  assert.equal(row.source, issuer);
  const { tx, actions } = txs.get(row.hash);
  if (who === contract) {
    call(tx, "set_authorized", [contract, allowed], p.base.contract);
  } else {
    exactOps(tx, [
      O.setTrustLineFlags({
        trustor: who,
        asset: base,
        flags: { authorized: allowed },
      }),
    ]);
  }
  assert.deepEqual(actions, [
    {
      contract: p.base.contract,
      topics: ["set_authorized", who, "VSTK:" + issuer],
      data: allowed,
    },
  ]);
  const late = field === "restoreWriter";
  assert.ok(late ? row.createdAt > p.pendingTime : row.createdAt < p.expiry);
  snapshot(
    stage,
    late ? "DeliveryPending" : "Sold",
    late ? paid : sold,
    disabled,
    field,
  );
}
let lastSimulationDeadline = 0;
function blocked(field, stage) {
  const sim = rawFile.simulations[field];
  const unsigned = S.TransactionBuilder.fromXDR(sim.envelope, passphrase);
  const policy = field === "policy";
  const exercise = policy || field === "buyer" || field === "contract";
  const repeat = field === "second";
  const method = exercise ? "exercise_safe" : "claim_writer";
  const args = exercise ? [id, buyer] : [id];
  assert.equal(unsigned.source, buyer);
  assert.equal(unsigned.toXDR(), sim.envelope);
  assert.equal(unsigned.fee, "1000");
  assert.equal(unsigned.memo.type, "none");
  assert.equal(unsigned.toEnvelope().value.tx.ext.type, "v0");
  assert.equal(unsigned.timeBounds.minTime, "0");
  const lastBuyerTx = txs.get(
    exercise ? p.buy : repeat ? p.claim : p.safeExercise,
  ).tx;
  assert.equal(BigInt(unsigned.sequence), BigInt(lastBuyerTx.sequence) + 1n);
  // Both exercise attempts have identical arguments and sequence numbers.
  // Separate fixed-timeout requests should have increasing deadlines.
  const deadline = Number(unsigned.timeBounds.maxTime);
  assert.ok(deadline > lastSimulationDeadline);
  lastSimulationDeadline = deadline;

  assert.equal(unsigned.operations[0].source, undefined);
  assert.equal(unsigned.signatures.length, 0);
  assert.equal(unsigned.operations[0].auth.length, 0);
  call(unsigned, method, args);
  assert.deepEqual(p.simulations[field], {
    ledger: sim.ledger,
    error: sim.error,
  });
  assert.equal(
    sim.error,
    "HostError: Error(Contract, #" + (policy ? 12 : repeat ? 10 : 11) + ")",
  );
  assert.ok(sim.ledger >= prior.ledger && sim.ledger <= p[stage].ledger);
  const { time } = history.get(sim.ledger);
  assert.ok(time <= deadline);
  if (exercise || (consent && !repeat)) assert.ok(time < p.expiry);
  if (repeat) assert.ok(time > p.expiry);
  const diagnostics = sim.events.map((value) => {
    const event = S.xdr.DiagnosticEvent.fromXDR(value, "base64");
    assert.equal(event.inSuccessfulContractCall, false);
    const ev = event.event;
    assert.equal(ev.type.name, "diagnostic");
    return {
      origin:
        ev.contractId && S.Address.contract(ev.contractId.value).toString(),
      topics: ev.body.v0.topics.map(native),
      data: native(ev.body.v0.data),
    };
  });
  if (consent) {
    const code = policy ? 12 : repeat ? 10 : 11;
    const types = repeat
      ? ["fn_call", "error"]
      : policy
        ? ["fn_call", "error", "error", "log"]
        : ["fn_call", "fn_call", "error", "error", "error", "log"];
    assert.deepEqual(
      diagnostics.map((d) => d.topics[0]),
      types,
    );
    assert.equal(diagnostics[0].origin, null);
    for (const d of diagnostics.slice(1)) {
      if (d.topics[0] === "error")
        assert.deepEqual(d.topics[1], { type: "contract", code });
    }
  }
  const calls = diagnostics
    .filter((e) => e.topics[0] === "fn_call")
    .map((e) => [
      S.Address.contract(e.topics[1]).toString(),
      e.topics[2],
      e.data,
    ]);
  const expected = [[contract, method, exercise ? args : id]];
  if (!repeat && !policy)
    expected.push([
      p.base.contract,
      "transfer",
      exercise ? [buyer, contract, unit] : [contract, writer, unit],
    ]);
  assert.deepEqual(calls, expected);
  // #11 is ambiguous on its own. Check the originating SAC and message.
  assert.ok(
    diagnostics.some(
      (e) =>
        e.topics[0] === "error" &&
        e.topics[1].type === "contract" &&
        (repeat || policy
          ? e.origin === contract && e.topics[1].code === (policy ? 12 : 10)
          : e.origin === p.base.contract &&
            e.topics[1].code === 11 &&
            e.data === "balance is deauthorized"),
    ),
  );
  if (policy) snapshot(stage, "Sold", sold, "writer");
  else if (exercise)
    snapshot(stage, "Sold", sold, field === "buyer" ? "buyer" : "escrow");
  else if (repeat) snapshot(stage, "Claimed", claimed);
  else snapshot(stage, "DeliveryPending", paid, "writer");
}
snapshot("before", "Sold", sold, null, "buy");
if (!consent) {
  authorization("revokeBuyer", buyer, false, "buyerRevoked", "buyer");
  blocked("buyer", "buyerBlocked");
  authorization("restoreBuyer", buyer, true, "buyerRestored", null);
  authorization("revokeContract", contract, false, "contractRevoked", "escrow");
  blocked("contract", "contractBlocked");
  authorization("restoreContract", contract, true, "contractRestored", null);
}
authorization("revokeWriter", writer, false, "writerRevoked", "writer");
if (consent) {
  verifyConsent(p, rawFile, txs, history);
  assert.equal(p.transactions[n++].hash, p.withdraw);
  snapshot("stopped", "Sold", sold, "writer", "withdraw");
  blocked("policy", "refused");
  assert.equal(p.transactions[n++].hash, p.failed);
  call(txs.get(p.failed).tx, "exercise_safe", [id, buyer]);
  snapshot("afterFailure", "Sold", sold, "writer", "failed");
  assert.equal(p.transactions[n++].hash, p.reapprove);
  snapshot("permitted", "Sold", sold, "writer", "reapprove");
}
check("safeExercise", "exercise_safe", buyer, [id, buyer], "DeliveryPending", [
  transfer(p.base, buyer, contract, unit),
  transfer(p.quote, contract, buyer, strike),
]);
snapshot("safePaid", "DeliveryPending", paid, "writer", "safeExercise");
blocked("writer", "writerBlocked");
snapshot("pendingAfterExpiry", "DeliveryPending", paid, "writer");
assert.equal(p.pendingTime, history.get(p.pendingAfterExpiry.ledger).time);
assert.ok(p.pendingTime > p.expiry);
authorization("restoreWriter", writer, true, "restored", null);
check("claim", "claim_writer", buyer, [id], "Claimed", [
  transfer(p.base, contract, writer, unit),
]);
snapshot("after", "Claimed", claimed, null, "claim");
blocked("second", "final");
assert.equal(n, p.transactions.length);
assert.equal(Object.keys(snapshots).length, numSnapshots);
const numSimulations = consent ? 3 : 4;
assert.equal(Object.keys(rawFile.simulations).length, numSimulations);
assert.equal(Object.keys(p.simulations).length, numSimulations);
if (online) {
  const { ledger, ...current } = json(unpackIssuer(p, await collectIssuer(p)));
  const { ledger: then, ...expected } = p.final;
  assert.ok(ledger >= then);
  assert.deepEqual(current, expected);
  const c = new S.Contract(contract);
  const query = async (op) => {
    const tx = new S.TransactionBuilder(await rpc.getAccount(buyer), {
      fee: "1000",
      networkPassphrase: passphrase,
    })
      .addOperation(op)
      .setTimeout(90)
      .build();
    return rpc.simulateTransaction(tx);
  };
  if (consent) {
    for (const [name, args, expected] of [
      ["consent", [int(id)], { admin: issuer, buyer, allowed: true }],
      ["read", [int(id)], { id, status: ["Claimed"], ...details("Claimed") }],
    ]) {
      const response = await query(c.call(name, ...args));
      assert.deepEqual(native(response.result.retval), expected);
    }
    const admin = await query(new S.Contract(p.base.contract).call("admin"));
    assert.equal(native(admin.result.retval), issuer);
  }
  const reserves = await query(c.call("reserves"));
  assert.deepEqual(native(reserves.result.retval), { base: 0n, quote: 0n });
  const second = await query(c.call("claim_writer", int(id)));
  assert.equal(second.error, p.simulations.second.error);
  if (consent)
    assert.deepEqual(second.events.map(xdr), rawFile.simulations.second.events);
}
console.log(
  consent ? "Consent experiment verified." : "Issuer experiment verified.",
  n,
  online ? "Testnet transactions" : "archived transactions",
  "and",
  history.size,
  "linked ledger headers.",
  numSnapshots,
  "snapshots and",
  numSimulations,
  "unsigned preflights.",
);
if (consent) {
  console.log("Contract", contract, "ticket", p.id, "WASM", p.wasm);
  console.log(
    "14 SUCCESS, 1 FAILED. Exercise denied by Vela #12 in ledger",
    txs.get(p.failed).row.ledger,
    p.failed,
  );
  console.log(
    "The denial charged",
    txs.get(p.failed).row.feeStroops,
    "stroops. The ticket and asset balances stayed unchanged.",
  );
  console.log(
    "Exercise after reapproval",
    p.safeExercise,
    "succeeded while the writer was still blocked.",
  );
  console.log(
    "Delivery after expiry",
    p.claim,
    "and duplicate claim rejected in simulation.",
  );
} else
  console.log(
    "Buyer and contract restrictions blocked exercise in simulation. Writer restriction delayed only delivery.",
  );
console.log(
  "The holder received 120 VUSD. The writer received 1 VSTK after expiry. Final reserves are zero.",
);
