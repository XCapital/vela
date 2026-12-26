// Offline validates the internal consistency of signed records. Only --online
// checks their existence with Stellar Testnet and checks the current state.
import * as S from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  rpc,
  passphrase,
  int,
  unit,
  native,
  digest,
  parse,
  archive,
  serialize,
} from "./stellar.integration.mjs";
import { collect, unpack } from "./trustline-state.mjs";
const safe = process.argv.includes("--safe");
const prefix = safe ? "safe" : "trustline";
const online = process.argv.includes("--online");
const dir =
  process.argv.find((s) => s.startsWith("--dir="))?.slice(6) || "evidence";
const p = JSON.parse(readFileSync(dir + "/" + prefix + ".json"));
const rawFile = JSON.parse(readFileSync(dir + "/" + prefix + "-archive.json"));
const records = rawFile.tx;
const { writer, buyer, contract } = p;
const issuer = p.base.issuer;
const receive = (x) => S.Address.fromScAddress(x).toString();

assert.equal(p.network, "Stellar Testnet");
assert.equal(
  digest(readFileSync(safe ? dir + "/safe.wasm" : "evidence/vela.wasm")),
  p.wasm,
);
assert.equal(p.quote.issuer, issuer);
assert.equal(new Set([issuer, writer, buyer]).size, 3);
assert.deepEqual([p.base.code, p.quote.code], ["VSTK", "VUSD"]);
assert.equal(p.id, 1);
assert.equal(p.transactions.length, safe ? 10 : 9);
assert.equal(Object.keys(records).length, p.transactions.length);
assert.equal(
  new Set(p.transactions.map((t) => t.hash)).size,
  p.transactions.length,
);

if (online) {
  assert.equal((await rpc.getNetwork()).passphrase, passphrase);
  assert.equal(digest(await rpc.getContractWasmByContractId(contract)), p.wasm);
}
const txs = new Map();
let previous;
for (const row of p.transactions) {
  const { hash } = row;
  const raw = records[hash];
  assert.ok(raw, "Missing XDR for " + hash);
  const parsed = parse(raw);
  if (online) {
    const live = await rpc.getTransaction(hash);
    assert.equal(
      live.status,
      "SUCCESS",
      hash + " missing or unsuccessful. RPC history can expire.",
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
  }
  assert.ok(row.ledger > 0 && Number.isInteger(row.index));
  if (previous)
    assert.ok(
      previous.ledger < row.ledger ||
        (previous.ledger === row.ledger && previous.index < row.index),
    );
  previous = row;
  const { tx, result, events, transfers, meta } = parsed;
  assert.equal(Buffer.from(tx.hash()).toString("hex"), hash);
  assert.equal(tx.source, row.source);
  const required = new Set([
    tx.source,
    ...tx.operations.map((op) => op.source).filter(Boolean),
  ]);
  for (const key of required) {
    const signer = S.Keypair.fromPublicKey(key);
    assert.ok(
      tx.signatures.some((s) => signer.verify(tx.hash(), s.signature.value)),
      "Missing signature for " + key,
    );
  }
  assert.equal(result.result.type, "txSuccess");
  assert.equal(String(result.feeCharged), row.feeStroops);
  assert.equal(result.result.results.length, tx.operations.length);
  assert.equal(meta.operations.length, tx.operations.length);
  if (meta.sorobanMeta) {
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
const ops = setup[0].tx.operations;
assert.equal(ops.length, 8);
const base = new S.Asset("VSTK", issuer),
  quote = new S.Asset("VUSD", issuer);
assert.equal(base.contractId(passphrase), p.base.contract);
assert.equal(quote.contractId(passphrase), p.quote.contract);
assert.equal(setup[1].ret, p.base.contract);
assert.equal(setup[2].ret, p.quote.contract);
// Writer initially trusts only the settlement currency.
for (const [index, who] of [
  [0, writer],
  [3, buyer],
]) {
  assert.equal(ops[index].type, "createAccount");
  assert.equal(ops[index].destination, who);
}
for (const [index, who, asset, quantity] of [
  [1, writer, quote, 1000],
  [4, buyer, base, 10],
  [6, buyer, quote, 1000],
]) {
  const trust = ops[index],
    pay = ops[index + 1];
  assert.equal(trust.type, "changeTrust");
  assert.equal(trust.source, who);
  assert.ok(trust.line.equals(asset));
  assert.equal(pay.type, "payment");
  assert.equal(pay.destination, who);
  assert.ok(pay.asset.equals(asset));
  assert.equal(Number(pay.amount), quantity);
}
assert.equal(digest(setup[3].tx.operations[0].func.value), p.wasm);
assert.equal(Buffer.from(setup[3].ret).toString("hex"), p.wasm);
const deployment = txs.get(p.deployment);
assert.equal(deployment, setup[4]);
assert.equal(deployment.ret, contract);
const create = deployment.tx.operations[0].func.value;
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
assert.deepEqual(create.constructorArgs.map(native), [
  p.base.contract,
  p.quote.contract,
]);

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
  const extra = safe
    ? {
        reserved_base: delivery ? unit : 0n,
        reserved_quote: funded ? strike : 0n,
      }
    : { put: true };
  return {
    writer,
    holder: open ? null : buyer,
    qty: unit,
    strike,
    premium,
    expiry,
    ...extra,
  };
}
function call(tx, name, args) {
  assert.equal(tx.operations.length, 1);
  const fn = tx.operations[0].func.value;
  assert.equal(receive(fn.contractAddress), contract);
  assert.equal(String(fn.functionName), name);
  assert.deepEqual(fn.args.map(native), args);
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
      topics: [safe ? "delivery" : "ticket", id, [status]],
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
  [writer, id, ...(safe ? [] : [true]), unit, strike, premium, expiry],
  "Open",
  [transfer(p.quote, writer, contract, strike)],
);
const buy = check("buy", "buy", buyer, [id, buyer, premium], "Sold", [
  transfer(p.quote, buyer, writer, premium),
]);

// Historical snapshots come from a single getLedgerEntries per stage. The
// archived RPC responses are observations, not signed history proofs.
const json = (x) => JSON.parse(serialize(x));
function snapshot(stage, status, balances, after) {
  const item = p[stage];
  assert.deepEqual(json(unpack(p, rawFile.snapshots[stage])), item);
  assert.deepEqual(item.balances, balances);
  assert.equal(item.status, status);
  assert.deepEqual(
    item.ticket,
    json({ id, status: [status], ...details(status) }),
  );
  assert.equal(item.writerTrustline, balances.writer[0] !== null);
  assert.ok(item.ledger >= after);
  console.log(stage, item.ledger, item.status, balances);
}
const sold = { writer: [null, 884], buyer: [10, 996], escrow: [0, 120] };
const paid = { writer: [null, 884], buyer: [9, 1116], escrow: [1, 0] };
const final = { writer: [1, 884], buyer: [9, 1116], escrow: [0, 0] };
snapshot("before", "Sold", sold, buy.ledger);
if (safe) {
  const locked = check(
    "safeExercise",
    "exercise_safe",
    buyer,
    [id, buyer],
    "DeliveryPending",
    [
      transfer(p.base, buyer, contract, unit),
      transfer(p.quote, contract, buyer, strike),
    ],
  );
  assert.ok(locked.ledger > p.before.ledger);
  snapshot("safePaid", "DeliveryPending", paid, locked.ledger);
}
const checkpoint = safe ? p.safePaid : p.before;
const sim = rawFile.simulation;
const unsigned = S.TransactionBuilder.fromXDR(sim.envelope, passphrase);
assert.equal(unsigned.source, buyer);
assert.equal(unsigned.signatures.length, 0);
call(unsigned, safe ? "claim_writer" : "exercise", safe ? [id] : [id, buyer]);
assert.deepEqual(p.simulation, { ledger: sim.ledger, error: sim.error });
assert.match(sim.error, /Error\(Contract, #13\)/);
assert.ok(sim.ledger >= checkpoint.ledger);
const diagnostics = sim.events.map((value) => {
  const event = S.xdr.DiagnosticEvent.fromXDR(value, "base64").event.body.v0;
  return { topics: event.topics.map(native), data: native(event.data) };
});
assert.ok(
  diagnostics.some(
    (e) =>
      e.topics[0] === "error" &&
      e.topics[1]?.code === 13 &&
      e.data?.[0] === "trustline entry is missing for account" &&
      e.data?.[1] === writer,
  ),
);
assert.ok(
  diagnostics.some(
    (e) =>
      e.topics[0] === "fn_call" &&
      e.topics[2] === "transfer" &&
      S.Address.contract(e.topics[1]).toString() === p.base.contract &&
      e.data[0] === (safe ? contract : buyer) &&
      e.data[1] === writer &&
      e.data[2] === unit,
  ),
);
snapshot("blocked", checkpoint.status, checkpoint.balances, sim.ledger);
const repair = p.transactions[n++];
assert.equal(repair.hash, p.repair);
assert.equal(repair.source, writer);
assert.ok(repair.ledger > p.blocked.ledger);
const change = txs.get(p.repair).tx.operations;
assert.equal(change.length, 1);
assert.equal(change[0].type, "changeTrust");
assert.ok(change[0].line.equals(base));
assert.ok(Number(change[0].limit) >= 1);
const restored = { ...checkpoint.balances, writer: [0, 884] };
snapshot("restored", checkpoint.status, restored, repair.ledger);
const last = safe
  ? check("claim", "claim_writer", buyer, [id], "Claimed", [
      transfer(p.base, contract, writer, unit),
    ])
  : check("exercise", "exercise", buyer, [id, buyer], "Exercised", [
      transfer(p.base, buyer, writer, unit),
      transfer(p.quote, contract, buyer, strike),
    ]);
assert.ok(last.ledger > p.restored.ledger);
if (safe) {
  snapshot(
    "pendingAfterExpiry",
    "DeliveryPending",
    restored,
    p.restored.ledger,
  );
  assert.ok(p.pendingTime > p.expiry && p.pendingTime < last.createdAt);
  assert.ok(p.pendingAfterExpiry.ledger < last.ledger);
  if (online) {
    const observed = await rpc.getLedgers({
      startLedger: p.pendingAfterExpiry.ledger,
      pagination: { limit: 1 },
    });
    assert.equal(observed.ledgers[0].sequence, p.pendingAfterExpiry.ledger);
    assert.equal(Number(observed.ledgers[0].ledgerCloseTime), p.pendingTime);
  }
}
snapshot("after", safe ? "Claimed" : "Exercised", final, last.ledger);
assert.equal(n, p.transactions.length);
if (online) {
  const { ledger, ...current } = json(unpack(p, await collect(p)));
  const { ledger: then, ...expected } = p.after;
  assert.ok(ledger >= then);
  assert.deepEqual(current, expected);
  if (safe) {
    const c = new S.Contract(contract);
    async function readOnly(op) {
      const account = await rpc.getAccount(buyer);
      const query = new S.TransactionBuilder(account, {
        fee: "1000",
        networkPassphrase: passphrase,
      })
        .addOperation(op)
        .setTimeout(90)
        .build();
      return rpc.simulateTransaction(query);
    }
    const reserves = await readOnly(c.call("reserves"));
    assert.deepEqual(native(reserves.result.retval), { base: 0n, quote: 0n });
    const second = await readOnly(c.call("claim_writer", int(id)));
    assert.match(second.error || "", /Error\(Contract, #10\)/);
    console.log(
      "Testnet simulation rejects a second claim. Aggregate reserves are zero.",
    );
  }
}
console.log(
  "Verified",
  prefix,
  n,
  online ? "Testnet transactions" : "archived transactions",
  "and one unsigned preflight record. Preflight cannot be replayed against changed state.",
);
