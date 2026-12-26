// Explicit public Testnet demo only. All three signing identities live in memory.
// A new run writes an isolated directory and never changes the reference proof.
import * as S from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import {
  rpc,
  passphrase,
  amount,
  addr,
  int,
  digest,
  parse,
  archive,
  readBalances,
  ticket,
  serialize,
} from "./stellar.integration.mjs";

if (!process.argv.includes("--testnet"))
  throw Error("Explicit --testnet required");
const wasm = readFileSync("target/wasm32v1-none/release/vela.wasm");
const [issuer, writer, buyer] = Array.from({ length: 3 }, () =>
  S.Keypair.random(),
);
const key = (k) => k.publicKey();
const base = new S.Asset("VSTK", key(issuer));
const quote = new S.Asset("VUSD", key(issuer));
const assetInfo = (asset) => ({
  code: asset.code,
  issuer: key(issuer),
  contract: asset.contractId(passphrase),
});
const proof = {
  network: "Stellar Testnet",
  wasm: digest(wasm),
  writer: key(writer),
  buyer: key(buyer),
  base: assetInfo(base),
  quote: assetInfo(quote),
  transactions: [],
  positions: [],
};
const dir = "runs/" + key(issuer);
const records = {};
const save = () => {
  writeFileSync(dir + "/transactions.json", serialize(records));
  writeFileSync(dir + "/proof.json", serialize(proof));
};

async function submit(label, signer, ops, others = []) {
  const account = await rpc.getAccount(key(signer));
  let builder = new S.TransactionBuilder(account, {
    fee: "1000",
    networkPassphrase: passphrase,
  });
  for (const op of ops) builder.addOperation(op);
  let tx = builder.setTimeout(180).build();
  if (tx.operations[0].type === "invokeHostFunction")
    tx = await rpc.prepareTransaction(tx);
  tx.sign(signer, ...others);
  const hash = Buffer.from(tx.hash()).toString("hex");
  let sent;
  for (let tries = 0; tries < 4; tries++) {
    // All resubmissions have the same envelope and hash, even after a timeout.
    try {
      sent = await rpc.sendTransaction(tx);
    } catch (e) {
      if (tries === 3) throw e;
      await delay(1200);
      continue;
    }
    if (sent.status !== "TRY_AGAIN_LATER") break;
    await delay(1400);
  }
  if (!["PENDING", "DUPLICATE"].includes(sent?.status)) {
    throw Error(
      label +
        " rejected: " +
        sent?.status +
        " / " +
        sent?.errorResult?.result.type,
    );
  }
  assert.equal(hash, sent.hash);
  for (let i = 0; i < 60; i++) {
    await delay(i === 0 ? 1350 : 1000);
    const res = await rpc.getTransaction(hash).catch(() => null);
    if (!res || res.status === "NOT_FOUND") continue;
    assert.equal(res.status, "SUCCESS", label + " unsuccessful: " + hash);
    records[hash] = archive(res);
    const { events, transfers, result, ret } = parse(records[hash]);
    proof.transactions.push({
      label,
      hash,
      ledger: res.ledger,
      index: res.applicationOrder,
      source: key(signer),
      createdAt: Number(res.createdAt),
      feeStroops: String(result.feeCharged),
      events,
      transfers,
    });
    save();
    console.log("Ledger", res.ledger, label, hash);
    return { hash, ret };
  }
  throw Error("Timed out waiting for finality: " + hash);
}
async function initialize() {
  assert.equal((await rpc.getNetwork()).passphrase, passphrase);
  mkdirSync(dir, { recursive: true });
  console.log("Public evidence:", dir);
  writeFileSync(dir + "/vela.wasm", wasm);
  await rpc.fundAddress(key(issuer), "https://friendbot.stellar.org/");
  const ops = [];
  for (const role of [writer, buyer]) {
    const destination = key(role);
    ops.push(
      S.Operation.createAccount({ destination, startingBalance: "100" }),
    );
    for (const asset of [base, quote]) {
      ops.push(S.Operation.changeTrust({ source: destination, asset }));
      ops.push(
        S.Operation.payment({
          destination,
          asset,
          amount: asset === base ? "10" : "1000",
        }),
      );
    }
  }
  await submit("Fixture", issuer, ops, [writer, buyer]);
  for (const asset of [base, quote]) {
    const { ret } = await submit("Deploy " + asset.code, issuer, [
      S.Operation.createStellarAssetContract({ asset }),
    ]);
    assert.equal(ret, asset.contractId(passphrase));
  }
  await submit("Upload WASM", issuer, [
    S.Operation.uploadContractWasm({ wasm }),
  ]);
  const deployment = await submit("Deploy Vela", issuer, [
    S.Operation.createCustomContract({
      address: new S.Address(key(issuer)),
      wasmHash: Buffer.from(proof.wasm, "hex"),
      constructorArgs: [addr(proof.base.contract), addr(proof.quote.contract)],
    }),
  ]);
  proof.deployment = deployment.hash;
  proof.contract = deployment.ret;
  save();
  assert.equal(
    digest(await rpc.getContractWasmByContractId(proof.contract)),
    proof.wasm,
  );
  console.log("Contract", proof.contract);
  proof.before = await readBalances(proof);
  assert.deepEqual(proof.before, {
    writer: [10, 1000],
    buyer: [10, 1000],
    escrow: [0, 0],
  });
}
const invoke = (method, ...args) =>
  new S.Contract(proof.contract).call(method, ...args);
const closeTime = async () => Number((await rpc.getLatestLedger()).closeTime);
async function open(id, side, lifetime) {
  const expiry = (await closeTime()) + lifetime;
  const p = { id, side, quantity: 1, strike: 120, premium: 4, expiry };
  const action = async (label, actor, fn, ...args) =>
    (
      await submit(side + " " + id + " · " + label, actor, [
        invoke(fn, ...args),
      ])
    ).hash;
  p.write = await action(
    "write",
    writer,
    "write",
    addr(key(writer)),
    int(id),
    S.xdr.ScVal.scvBool(side === "put"),
    amount(p.quantity),
    amount(p.strike),
    amount(p.premium),
    int(expiry),
  );
  p.buy = await action(
    "buy",
    buyer,
    "buy",
    int(id),
    addr(key(buyer)),
    amount(p.premium),
  );
  proof.positions.push(p);
  save();
  return p;
}
async function finish(p, exercised) {
  if (exercised) {
    p.exercise = (
      await submit(p.side + " " + p.id + " · exercise", buyer, [
        invoke("exercise", int(p.id), addr(key(buyer))),
      ])
    ).hash;
  } else {
    while ((await closeTime()) < p.expiry) await delay(1000);
    p.reclaim = (
      await submit(p.side + " " + p.id + " · reclaim", writer, [
        invoke("reclaim", int(p.id)),
      ])
    ).hash;
  }
  p.status = exercised ? "exercised" : "expired";
  p.state = await ticket(proof.contract, p.id);
  p.balances = await readBalances(proof);
  save();
  console.log("Recovered", p.id, p.state.status, p.balances);
}
async function main() {
  await initialize();
  await finish(await open(1, "call", 7 * 86400), true);
  await finish(await open(2, "put", 7 * 86400), true);
  await finish(await open(3, "call", 25), false);
  proof.after = await readBalances(proof);
  assert.deepEqual(proof.after, {
    writer: [10, 1012],
    buyer: [10, 988],
    escrow: [0, 0],
  });
  save();
  console.log(
    "Complete. Verify with node network/verify.mjs --online --dir=" + dir,
  );
}
main().catch((e) => {
  console.error(String(e.message).slice(0, 1000));
  process.exitCode = 1;
});
