// Exercise the read-only verifier against altered copies in a temporary directory.
import { xdr } from "@stellar/stellar-sdk";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const dir = mkdtempSync(join(tmpdir(), "vela-issuer-"));
after(() => rmSync(dir, { recursive: true, force: true }));
function verify(edit, name = "issuer") {
  const proof = JSON.parse(readFileSync("evidence/" + name + ".json"));
  const raw = JSON.parse(readFileSync("evidence/" + name + "-archive.json"));
  edit(proof, raw);
  writeFileSync(join(dir, name + ".json"), JSON.stringify(proof));
  writeFileSync(join(dir, name + "-archive.json"), JSON.stringify(raw));
  return spawnSync(
    process.execPath,
    [
      "network/check-issuer.mjs",
      ...(name === "consent" ? ["--consent"] : []),
      "--dir=" + dir,
    ],
    { encoding: "utf8" },
  );
}
test("accepts the unmodified issuer archive", () => {
  const result = verify(() => {});
  assert.equal(result.status, 0, result.stderr);
});
const mutations = {
  "altered ledger index": (p) => {
    p.transactions[11].index++;
  },
  "missing header": (_, r) => {
    r.history.splice(10, 1);
  },
  "premature issuer restoration": (p) => {
    p.transactions[13].createdAt = p.expiry - 1;
  },
  "changed writer authorization in snapshot and summary": (p, r) => {
    r.snapshots.writerRevoked.values[1] = r.snapshots.before.values[1];
    p.writerRevoked.authorized.writer = true;
  },
  "wrong issuer signature": (p, r) => {
    const row = r.tx[p.restoreWriter];
    const envelope = Buffer.from(row.envelope, "base64");
    envelope[envelope.length - 1] ^= 1;
    row.envelope = envelope.toString("base64");
  },
  "short strike payment": (p) => {
    p.safePaid.balances.buyer[1]--;
  },
  "lost reserve after expiry": (p) => {
    p.pendingAfterExpiry.reserves = [0, 0];
  },
  "buyer restoration used for writer": (p) => {
    p.restoreWriter = p.restoreBuyer;
  },
  "wrong failed transfer": (_, r) => {
    r.simulations.writer.events = r.simulations.contract.events;
  },
  "signed claim as a preflight": (p, r) => {
    r.simulations.second.envelope = r.tx[p.claim].envelope;
  },
  "duplicated exercise simulation": (_, r) => {
    r.simulations.contract.envelope = r.simulations.buyer.envelope;
  },
};
for (const [description, edit] of Object.entries(mutations)) {
  test("rejects " + description, () => {
    const result = verify(edit);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /AssertionError/);
  });
}

test("consent reports the one committed denial separately from three simulations", () => {
  const result = verify(() => {}, "consent");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /14 SUCCESS, 1 FAILED/);
  assert.match(result.stdout, /12 snapshots and 3 unsigned preflights/);
  const proof = JSON.parse(readFileSync("evidence/consent.json"));
  for (const id of [
    proof.contract,
    proof.failed,
    proof.safeExercise,
    proof.claim,
  ])
    assert.ok(result.stdout.includes(id));
});
function editMeta(record, edit) {
  const meta = xdr.TransactionMeta.fromXDR(record.meta, "base64");
  edit(meta.value);
  record.meta = meta.toXDR("base64");
}
const consentMutations = {
  "a different deployment build": (p) => {
    p.wasm = JSON.parse(readFileSync("evidence/issuer.json")).wasm;
  },
  "wrong hash of the prepared exercise": (p) => {
    p.preparedHash = p.safeExercise;
  },
  "reusing the first approval as a new decision": (p) => {
    p.reapprove = p.approve;
  },
  "removing the actual failed transaction": (p, r) => {
    delete r.tx[p.failed];
  },
  "counting the trapped invocation as a success": (p) => {
    p.transactions.find((t) => t.hash === p.failed).outcome = "SUCCESS";
  },
  "substituting a failed receipt at the wrong index": (p) => {
    p.transactions.find((t) => t.hash === p.failed).index--;
  },
  "a damaged consent withdrawal signature": (p, r) => {
    const row = r.tx[p.withdraw];
    const envelope = Buffer.from(row.envelope, "base64");
    envelope[envelope.length - 1] ^= 1;
    row.envelope = envelope.toString("base64");
  },
  "a changed approval expiry in the authorization tree": (p, r) => {
    const row = r.tx[p.approve];
    const env = xdr.TransactionEnvelope.fromXDR(row.envelope, "base64");
    const auth = env.value.tx.operations[0].body.value.auth[0];
    auth.rootInvocation.function.value.args[7] = xdr.ScVal.scvU64(
      BigInt(p.expiry) + 1n,
    );
    row.envelope = env.toXDR("base64");
  },
  "overwriting the withdrawal with the approval state": (p, r) => {
    editMeta(r.tx[p.withdraw], (meta) => {
      const [old, updated] = meta.operations[0].changes;
      updated.value.data = old.value.data;
    });
  },
  "a different writer balance before the purchase": (p, r) => {
    editMeta(r.tx[p.buy], (meta) => {
      const before = meta.operations[0].changes.find(
        (c) =>
          c.type === "ledgerEntryState" &&
          c.value.data.type === "trustline" &&
          c.value.data.value.balance === 8800000000n,
      );
      before.value.data.value.balance++;
    });
  },
  "a change in the buyer account flags during the denial": (p, r) => {
    editMeta(r.tx[p.failed], (meta) => {
      meta.txChangesBefore.at(-1).value.data.account.flags = 1;
    });
  },
  "an absent committed diagnostic": (p, r) => {
    delete r.tx[p.failed].diagnostics;
  },
  "substituting writer SAC #11 for Vela #12 in all three diagnostic copies": (
    p,
    r,
  ) => {
    const record = r.tx[p.failed];
    const fake = r.simulations.writer.events[2];
    r.simulations.policy.events[1] = fake;
    record.diagnostics[1] = fake;
    editMeta(record, (meta) => {
      meta.diagnosticEvents[1] = xdr.DiagnosticEvent.fromXDR(fake, "base64");
    });
  },
  "an operation effect on the trapped exercise": (p, r) => {
    const paid = xdr.TransactionMeta.fromXDR(
      r.tx[p.safeExercise].meta,
      "base64",
    );
    editMeta(r.tx[p.failed], (meta) => {
      meta.operations = paid.value.operations;
    });
  },
  "removing the failed transaction's sequence increment": (p, r) => {
    editMeta(r.tx[p.failed], (meta) => {
      meta.txChangesBefore[1].value.data.account.seqNum--;
    });
  },
  "a different fee refund after rejection": (p, r) => {
    editMeta(r.tx[p.failed], (meta) => {
      meta.events.pop();
    });
  },
  "an unsigned denial before consent withdrawal": (p, r) => {
    r.simulations.policy.ledger = p.simulations.policy.ledger =
      p.writerRevoked.ledger;
  },
  "a signed exercise substituted for the simulation": (p, r) => {
    r.simulations.policy.envelope = r.tx[p.failed].envelope;
  },
  "an early writer restoration in raw and decoded state": (p, r) => {
    r.snapshots.permitted.values[1] = r.snapshots.before.values[1];
    p.permitted.authorized.writer = true;
  },
  "a change of balances on denial": (p, r) => {
    r.snapshots.afterFailure.values[3] = r.snapshots.safePaid.values[3];
    p.afterFailure.balances.buyer[0] = 9;
  },
  "a changed reserve through expiry": (p) => {
    p.pendingAfterExpiry.reserves = [0, 0];
  },
  "a pending time from before expiry": (p) => {
    p.pendingTime = p.expiry - 1;
  },
  "a successful exercise with a short payment summary": (p) => {
    p.transactions.find((t) => t.hash === p.safeExercise).transfers[1].amount--;
  },
  "a repeated claim simulation using writer deauthorization": (_p, r) => {
    r.simulations.second.events = r.simulations.writer.events;
  },
};
for (const [description, edit] of Object.entries(consentMutations)) {
  test("consent rejects " + description, () => {
    const result = verify(edit, "consent");
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /AssertionError/);
  });
}
