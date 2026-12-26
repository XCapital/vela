// Dedicated Stellar Testnet experiment. Fresh random keys never leave memory.
// With --consent one signed exercise intentionally fails. All other refusals are unsigned simulations.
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

import {
  collectHeaders,
  collectIssuer,
  unpackIssuer,
  deliveryHash,
} from "./issuer-state.mjs";
const gated = process.argv[2] === "--consent";
if (
  process.argv.length !== (gated ? 4 : 3) ||
  process.argv.at(-1) !== "--testnet"
)
  throw Error(
    "Run with --testnet only. This submits public Testnet transactions.",
  );
const prefix = gated ? "consent" : "issuer";
const wasm = readFileSync(
  gated ? "evidence/consent.wasm" : "evidence/safe.wasm",
);
assert.equal(
  digest(wasm),
  gated
    ? "fcdbd494c987ecf0b32422b5e5ec7d0a43d455d8291bc0d2d766fe27f15106ef"
    : deliveryHash,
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
  simulations: {},
  id: 1,
};
const dir = "runs/" + prefix + "-" + key(issuer);
const records = { tx: {}, snapshots: {}, simulations: {} };
const save = () => {
  writeFileSync(dir + "/" + prefix + "-archive.json", serialize(records));
  writeFileSync(dir + "/" + prefix + ".json", serialize(proof));
};

async function prepare(signer, ops, others = []) {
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
  return tx;
}
async function submit(label, signer, ops, others = []) {
  return commit(label, signer, await prepare(signer, ops, others));
}
async function commit(label, signer, tx, outcome = "SUCCESS") {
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
    assert.equal(res.status, outcome, label + " unexpected result: " + hash);
    records.tx[hash] = archive(res);
    if (outcome === "FAILED") {
      records.tx[hash].diagnostics = (res.diagnosticEventsXdr ?? []).map((ev) =>
        ev.toXDR("base64"),
      );
    }
    const { events, transfers, result, ret } = parse(records.tx[hash]);
    proof.transactions.push({
      label,
      ...(gated ? { outcome } : {}),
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
  mkdirSync("runs", { recursive: true });
  mkdirSync(dir);
  console.log("Public evidence:", dir);

  await rpc.fundAddress(key(issuer), "https://friendbot.stellar.org/");
  const ops = [S.Operation.setOptions({ setFlags: S.AuthRevocableFlag })];
  for (const role of [writer, buyer]) {
    const destination = key(role);
    ops.push(
      S.Operation.createAccount({ destination, startingBalance: "100" }),
    );
    for (const asset of [base, quote]) {
      ops.push(S.Operation.changeTrust({ source: destination, asset }));
      if (role === writer && asset === base) continue;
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
  const raw = await collectIssuer(proof);
  records.snapshots[stage] = raw;
  proof[stage] = unpackIssuer(proof, raw);
  save();
  const { ledger, status, authorized, balances } = proof[stage];
  console.log(stage, ledger, status, authorized, balances);
}
async function send(field, label, signer, op) {
  proof[field] = (await submit(label, signer, [op])).hash;
  save();
}
async function authorize(role, allowed) {
  const field = (allowed ? "restore" : "revoke") + role;
  const label =
    (allowed ? "Restore " : "Revoke ") + role.toLowerCase() + " VSTK";
  const op =
    role === "Contract"
      ? new S.Contract(proof.base.contract).call(
          "set_authorized",
          addr(proof.contract),
          S.xdr.ScVal.scvBool(allowed),
        )
      : S.Operation.setTrustLineFlags({
          trustor: proof[role.toLowerCase()],
          asset: base,
          flags: { authorized: allowed },
        });
  await send(field, label, issuer, op);
}
async function simulate(field, op, before, after) {
  const tx = new S.TransactionBuilder(await rpc.getAccount(proof.buyer), {
    fee: "1000",
    networkPassphrase: passphrase,
  })
    .addOperation(op)
    .setTimeout(90)
    .build();
  const response = await rpc.simulateTransaction(tx);
  const summary = {
    ledger: response.latestLedger,
    error: response.error ?? null,
  };
  records.simulations[field] = {
    ...summary,
    envelope: tx.toXDR(),
    events: (response.events ?? []).map((ev) => ev.toXDR("base64")),
  };
  proof.simulations[field] = summary;
  save();
  console.log("Unsigned preflight", field, summary);
  assert.ok(summary.error, "Expected a blocked " + field + " simulation");
  await inspect(after);
  assert.deepEqual(
    records.snapshots[before].values,
    records.snapshots[after].values,
  );
}
async function main() {
  await initialize();
  const c = new S.Contract(proof.contract);
  const id = int(proof.id);
  const expiry =
    Number((await rpc.getLatestLedger()).closeTime) + (gated ? 120 : 90);
  proof.expiry = expiry;
  const exercise = () => c.call("exercise_safe", id, addr(proof.buyer));
  const claim = () => c.call("claim_writer", id);
  await send(
    "write",
    "Write put",
    writer,
    c.call(
      "write",
      addr(proof.writer),
      id,
      amount(1),
      amount(120),
      amount(4),
      int(expiry),
    ),
  );
  const decide = async (field, label, allowed) =>
    send(
      field,
      label,
      issuer,
      c.call("decide", id, addr(proof.buyer), S.xdr.ScVal.scvBool(allowed)),
    );
  if (gated) await decide("approve", "Approve ticket", true);
  await send(
    "buy",
    "Buy put",
    buyer,
    c.call("buy", id, addr(proof.buyer), amount(4)),
  );
  await inspect("before");
  if (!gated) {
    await authorize("Buyer", false);
    await inspect("buyerRevoked");
    await simulate("buyer", exercise(), "buyerRevoked", "buyerBlocked");
    await authorize("Buyer", true);
    await inspect("buyerRestored");
    await authorize("Contract", false);
    await inspect("contractRevoked");
    await simulate(
      "contract",
      exercise(),
      "contractRevoked",
      "contractBlocked",
    );
    await authorize("Contract", true);
    await inspect("contractRestored");
  }
  await authorize("Writer", false);
  await inspect("writerRevoked");
  if (gated) {
    // Establish a real approval race. Sign a valid exercise while consent
    // is active. The admin changes only the decision before submission.
    const queued = await prepare(buyer, [exercise()]);
    proof.preparedHash = Buffer.from(queued.hash()).toString("hex");
    console.log("Prepared", proof.preparedHash);
    await decide("withdraw", "Withdraw consent", false);
    await inspect("stopped");
    await simulate("policy", exercise(), "stopped", "refused");
    assert.equal(
      proof.simulations.policy.error,
      "HostError: Error(Contract, #12)",
    );
    proof.failed = (
      await commit("Exercise denied", buyer, queued, "FAILED")
    ).hash;
    await inspect("afterFailure");
    assert.deepEqual(proof.afterFailure.balances, proof.before.balances);
    assert.deepEqual(proof.afterFailure.ticket, proof.before.ticket);
    assert.deepEqual(proof.afterFailure.reserves, [0, 120]);
    await decide("reapprove", "Reapprove custody", true);
    await inspect("permitted");
    assert.equal(proof.permitted.authorized.writer, false);
  }
  await send("safeExercise", "Reserve delivery", buyer, exercise());
  await inspect("safePaid");
  assert.deepEqual(proof.safePaid.balances, {
    writer: [0, 884],
    buyer: [9, 1116],
    escrow: [1, 0],
  });
  await simulate("writer", claim(), "safePaid", "writerBlocked");

  // Wait before constructing or signing the writer restoration operation.
  while (Number((await rpc.getLatestLedger()).closeTime) <= expiry)
    await delay(1500);
  await inspect("pendingAfterExpiry");
  const observed = await rpc.getLedgers({
    startLedger: proof.pendingAfterExpiry.ledger,
    pagination: { limit: 1 },
  });
  const ledger = observed.ledgers[0];
  assert.equal(ledger.sequence, proof.pendingAfterExpiry.ledger);
  proof.pendingTime = Number(ledger.ledgerCloseTime);
  assert.ok(proof.pendingTime > expiry);
  assert.deepEqual(
    records.snapshots.pendingAfterExpiry.values,
    records.snapshots.safePaid.values,
  );
  await authorize("Writer", true);
  await inspect("restored");
  await send("claim", "Deliver to writer", buyer, claim());
  await inspect("after");
  assert.deepEqual(proof.after.balances, {
    writer: [1, 884],
    buyer: [9, 1116],
    escrow: [0, 0],
  });
  await simulate("second", claim(), "after", "final");
  records.history = await collectHeaders(proof);
  save();
  console.log(
    "Complete. Verify with node network/check-issuer.mjs " +
      (gated ? "--consent " : "") +
      "--online --dir=" +
      dir,
  );
}
main().catch((e) => {
  console.error(String(e.message).slice(0, 1200));
  process.exitCode = 1;
});
