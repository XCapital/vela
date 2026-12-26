// Two isolated public Testnet experiments. The blocked calls are never signed.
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
  serialize,
} from "./stellar.integration.mjs";

import { collect, unpack } from "./trustline-state.mjs";
if (!process.argv.includes("--testnet"))
  throw Error("Explicit --testnet required");
const safe = process.argv.includes("--safe");
const prefix = safe ? "safe" : "trustline";
const wasm = readFileSync(
  safe
    ? "target/wasm32v1-none/release/vela_delivery.wasm"
    : "evidence/vela.wasm",
);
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
  id: 1,
};
const dir = "runs/" + prefix + "-" + key(issuer);
const records = { tx: {}, snapshots: {} };
const save = () => {
  writeFileSync(dir + "/" + prefix + "-archive.json", serialize(records));
  writeFileSync(dir + "/" + prefix + ".json", serialize(proof));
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
    records.tx[hash] = archive(res);
    const { events, transfers, result, ret } = parse(records.tx[hash]);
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
  if (safe) writeFileSync(dir + "/safe.wasm", wasm);

  await rpc.fundAddress(key(issuer), "https://friendbot.stellar.org/");
  const ops = [];
  for (const role of [writer, buyer]) {
    const destination = key(role);
    ops.push(
      S.Operation.createAccount({ destination, startingBalance: "100" }),
    );
    for (const asset of role === writer ? [quote] : [base, quote]) {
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
}
async function inspect(stage) {
  const raw = await collect(proof);
  records.snapshots[stage] = raw;
  proof[stage] = unpack(proof, raw);
  save();
  const { ledger, status, writerTrustline, balances } = proof[stage];
  console.log(stage, ledger, status, writerTrustline, balances);
}
async function main() {
  if (!safe)
    assert.equal(
      proof.wasm,
      JSON.parse(readFileSync("evidence/proof.json")).wasm,
    );
  await initialize();
  const c = new S.Contract(proof.contract);
  const id = int(proof.id);
  const expiry =
    Number((await rpc.getLatestLedger()).closeTime) + (safe ? 45 : 7 * 86400);
  proof.expiry = expiry;
  proof.write = (
    await submit("Write put", writer, [
      c.call(
        "write",
        addr(proof.writer),
        id,
        ...(safe ? [] : [S.xdr.ScVal.scvBool(true)]),
        amount(1),
        amount(120),
        amount(4),
        int(expiry),
      ),
    ])
  ).hash;
  proof.buy = (
    await submit("Buy put", buyer, [
      c.call("buy", id, addr(proof.buyer), amount(4)),
    ])
  ).hash;
  await inspect("before");
  assert.equal(proof.before.writerTrustline, false);
  assert.equal(proof.before.status, "Sold");
  const exercise = () => c.call("exercise", id, addr(proof.buyer));
  const claim = () => c.call("claim_writer", id);
  if (safe) {
    proof.safeExercise = (
      await submit("Reserve delivery", buyer, [
        c.call("exercise_safe", id, addr(proof.buyer)),
      ])
    ).hash;
    await inspect("safePaid");
    assert.equal(proof.safePaid.status, "DeliveryPending");
    assert.deepEqual(proof.safePaid.balances, {
      writer: [null, 884],
      buyer: [9, 1116],
      escrow: [1, 0],
    });
  }
  const checkpoint = safe ? proof.safePaid : proof.before;
  const tx = new S.TransactionBuilder(await rpc.getAccount(proof.buyer), {
    fee: "1000",
    networkPassphrase: passphrase,
  })
    .addOperation(safe ? claim() : exercise())
    .setTimeout(90)
    .build();
  // No signatures and no sendTransaction call for this preflight.
  const response = await rpc.simulateTransaction(tx);
  records.simulation = {
    envelope: tx.toXDR(),
    events: (response.events ?? []).map((ev) => ev.toXDR("base64")),
    error: response.error ?? null,
    ledger: response.latestLedger,
  };
  proof.simulation = {
    ledger: response.latestLedger,
    error: response.error ?? null,
  };
  save();
  console.log("Preflight", proof.simulation);
  await inspect("blocked");
  assert.ok(
    proof.simulation.error,
    "Expected a rejected preflight for missing trustline",
  );
  assert.deepEqual(proof.blocked.balances, checkpoint.balances);
  assert.deepEqual(proof.blocked.ticket, checkpoint.ticket);
  proof.repair = (
    await submit("Enable VSTK", writer, [
      S.Operation.changeTrust({ asset: base }),
    ])
  ).hash;
  await inspect("restored");
  assert.ok(proof.restored.writerTrustline);
  assert.deepEqual(proof.restored.ticket, checkpoint.ticket);
  if (safe) {
    // Let the exercise window close. Existing delivery obligations must survive.
    while (Number((await rpc.getLatestLedger()).closeTime) <= expiry)
      await delay(1100);
    await inspect("pendingAfterExpiry");
    const observed = await rpc.getLedgers({
      startLedger: proof.pendingAfterExpiry.ledger,
      pagination: { limit: 1 },
    });
    assert.equal(observed.ledgers[0].sequence, proof.pendingAfterExpiry.ledger);
    proof.pendingTime = Number(observed.ledgers[0].ledgerCloseTime);
    assert.ok(proof.pendingTime > expiry);
    assert.deepEqual(proof.pendingAfterExpiry.ticket, proof.safePaid.ticket);
    proof.claim = (await submit("Deliver to writer", buyer, [claim()])).hash;
  } else {
    proof.exercise = (await submit("Exercise put", buyer, [exercise()])).hash;
  }
  await inspect("after");
  assert.equal(proof.after.status, safe ? "Claimed" : "Exercised");
  assert.deepEqual(proof.after.balances, {
    writer: [1, 884],
    buyer: [9, 1116],
    escrow: [0, 0],
  });
  console.log(
    "Complete. Verify with node network/check-trustline.mjs " +
      (safe ? "--safe " : "") +
      "--online --dir=" +
      dir,
  );
}
main().catch((e) => {
  console.error(String(e.message).slice(0, 1200));
  process.exitCode = 1;
});
