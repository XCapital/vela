// Offline validates the internal consistency of signed records. Only --online
// checks their existence with Stellar Testnet and checks the current state.
import * as S from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  readBalances,
  ticket,
  serialize,
} from "./stellar.integration.mjs";
const online = process.argv.includes("--online");
const dir =
  process.argv.find((s) => s.startsWith("--dir="))?.slice(6) || "evidence";
const p = JSON.parse(readFileSync(dir + "/proof.json"));
const records = JSON.parse(readFileSync(dir + "/transactions.json"));
const { writer, buyer, contract } = p;
const issuer = p.base.issuer;
const receive = (x) => S.Address.fromScAddress(x).toString();

assert.equal(p.network, "Stellar Testnet");
assert.equal(digest(readFileSync(dir + "/vela.wasm")), p.wasm);
assert.equal(p.quote.issuer, issuer);
assert.equal(new Set([issuer, writer, buyer]).size, 3);
assert.deepEqual([p.base.code, p.quote.code], ["VSTK", "VUSD"]);
assert.deepEqual(
  p.positions.map((t) => [t.id, t.side, t.status]),
  [
    [1, "call", "exercised"],
    [2, "put", "exercised"],
    [3, "call", "expired"],
  ],
);
assert.equal(p.transactions.length, 5 + 3 * p.positions.length);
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
assert.equal(ops.length, 10);
for (const [i, actor] of [writer, buyer].entries()) {
  const offset = i * 5;
  assert.equal(ops[offset].type, "createAccount");
  assert.equal(ops[offset].destination, actor);
  for (const [j, asset] of [p.base, p.quote].entries()) {
    const token = new S.Asset(asset.code, issuer);
    assert.equal(token.contractId(passphrase), asset.contract);
    const trust = ops[offset + 1 + 2 * j],
      pay = ops[offset + 2 + 2 * j];
    assert.equal(trust.type, "changeTrust");
    assert.equal(trust.source, actor);
    assert.ok(trust.line.equals(token));
    assert.equal(pay.type, "payment");
    assert.equal(pay.destination, actor);
    assert.ok(pay.asset.equals(token));
    assert.equal(Number(pay.amount), j === 0 ? 10 : 1000);
    assert.equal(setup[1 + j].ret, asset.contract);
  }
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

const totals = { writer: [10, 1000], buyer: [10, 1000], escrow: [0, 0] };
assert.deepEqual(totals, p.before);
const accounts = new Map([
  [writer, "writer"],
  [buyer, "buyer"],
  [contract, "escrow"],
]);
const transfer = (asset, from, to, amount) => ({
  contract: asset.contract,
  topics: ["transfer", from, to, asset.code + ":" + issuer],
  data: amount,
});
let cursor = 5;
for (const pos of p.positions) {
  const { id, side, expiry } = pos;
  const exercised = pos.status === "exercised";
  assert.deepEqual([pos.quantity, pos.strike, pos.premium], [1, 120, 4]);
  const put = side === "put";
  const terms = {
    writer,
    put,
    qty: unit,
    strike: 120n * unit,
    premium: 4n * unit,
    expiry: BigInt(expiry),
  };
  const n = BigInt(id);
  const reserve = (from, to) =>
    put
      ? transfer(p.quote, from, to, terms.strike)
      : transfer(p.base, from, to, terms.qty);
  function check(name, source, args, state, moves) {
    const hash = pos[name];
    assert.equal(hash, p.transactions[cursor++].hash);
    const { tx, row, actions } = txs.get(hash);
    assert.equal(row.label, side + " " + id + " · " + name);
    assert.equal(tx.source, source);
    assert.equal(tx.operations.length, 1);
    const fn = tx.operations[0].func.value;
    assert.equal(receive(fn.contractAddress), contract);
    assert.equal(String(fn.functionName), name);
    assert.deepEqual(fn.args.map(native), args);
    assert.equal(row.createdAt >= expiry, name === "reclaim");
    const details = { ...terms, holder: state === "Open" ? null : buyer };
    assert.deepEqual(actions, [
      ...moves,
      { contract, topics: ["ticket", n, [state]], data: details },
    ]);
    for (const move of moves) {
      const [, from, to] = move.topics;
      const i = move.contract === p.base.contract ? 0 : 1;
      const units = Number(move.data / unit);
      totals[accounts.get(from)][i] -= units;
      totals[accounts.get(to)][i] += units;
      assert.ok(totals[accounts.get(from)][i] >= 0);
    }
    return { id: n, status: [state], ...details };
  }
  check(
    "write",
    writer,
    [writer, n, put, terms.qty, terms.strike, terms.premium, terms.expiry],
    "Open",
    [reserve(writer, contract)],
  );
  check("buy", buyer, [n, buyer, terms.premium], "Sold", [
    transfer(p.quote, buyer, writer, terms.premium),
  ]);
  const expected = exercised
    ? check("exercise", buyer, [n, buyer], "Exercised", [
        put
          ? transfer(p.base, buyer, writer, terms.qty)
          : transfer(p.quote, buyer, writer, terms.strike),
        reserve(contract, buyer),
      ])
    : check("reclaim", writer, [n], "Expired", [reserve(contract, writer)]);
  assert.deepEqual(JSON.parse(serialize(expected)), pos.state);
  assert.deepEqual(totals, pos.balances);
  if (online) assert.deepEqual(await ticket(contract, id), expected);
  console.log(
    "Verified",
    side,
    id,
    pos.status,
    "· balances [VSTK, VUSD]",
    totals,
  );
}
assert.deepEqual(totals, p.after);
if (online) {
  assert.deepEqual(await readBalances(p), p.after);
  // A read-only second exercise must be denied by the deployed contract.
  // This is a simulation, never a new signed transaction or a network fee.
  const call = new S.Contract(contract).call("exercise", int(1), addr(buyer));
  const tx = new S.TransactionBuilder(await rpc.getAccount(buyer), {
    networkPassphrase: passphrase,
    fee: "1000",
  })
    .addOperation(call)
    .setTimeout(90)
    .build();
  const simulation = await rpc.simulateTransaction(tx);
  assert.match(simulation.error || "", /Error\(Contract, #5\)/);
  console.log("Second exercise rejected by Testnet simulation · NotSold");
}
console.log(
  "Verified",
  txs.size,
  online ? "Testnet transactions" : "archived transactions",
  "·",
  contract,
);
