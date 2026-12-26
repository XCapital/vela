// Exercise the read-only verifier against altered copies in a temporary directory.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const dir = mkdtempSync(join(tmpdir(), "vela-issuer-"));
after(() => rmSync(dir, { recursive: true, force: true }));
function verify(edit) {
  const proof = JSON.parse(readFileSync("evidence/issuer.json"));
  const raw = JSON.parse(readFileSync("evidence/issuer-archive.json"));
  edit(proof, raw);
  writeFileSync(join(dir, "issuer.json"), JSON.stringify(proof));
  writeFileSync(join(dir, "issuer-archive.json"), JSON.stringify(raw));
  return spawnSync(
    process.execPath,
    ["network/check-issuer.mjs", "--dir=" + dir],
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
