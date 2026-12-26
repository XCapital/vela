import * as S from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
import { rpc, native, unit, int, addr } from "./stellar.integration.mjs";
const X = S.xdr;
const encode = (item) => item.toXDR("base64");

// Request the option, both parties' trustlines and both SAC balances together.
// Missing classic trustlines are distinct from an existing zero balance.
function keys(p) {
  const trust = (who, t) =>
    X.LedgerKey.trustline(
      new X.LedgerKeyTrustLine({
        accountId: new S.Address(who).toScAddress().accountId,
        asset: new S.Asset(t.code, t.issuer).toTrustLineXdrObject(),
      }),
    );
  const data = (contract, key) =>
    X.LedgerKey.contractData(
      new X.LedgerKeyContractData({
        contract: new S.Address(contract).toScAddress(),
        key,
        durability: X.ContractDataDurability.persistent,
      }),
    );
  const custody = X.ScVal.scvVec([
    S.nativeToScVal("Balance", { type: "symbol" }),
    addr(p.contract),
  ]);
  return [
    data(p.contract, int(p.id)),
    trust(p.writer, p.base),
    trust(p.writer, p.quote),
    trust(p.buyer, p.base),
    trust(p.buyer, p.quote),
    data(p.base.contract, custody),
    data(p.quote.contract, custody),
  ];
}
export async function collect(p) {
  const req = keys(p);
  const result = await rpc.getLedgerEntries(...req);
  const byKey = new Map(
    result.entries.map((e) => [encode(e.key), encode(e.val)]),
  );
  return {
    ledger: result.latestLedger,
    keys: req.map(encode),
    values: req.map((k) => byKey.get(encode(k)) ?? null),
  };
}
export function unpack(p, raw) {
  assert.deepEqual(raw.keys, keys(p).map(encode));
  assert.equal(raw.values.length, 7);
  const values = raw.values.map((x) =>
    x === null ? null : X.LedgerEntryData.fromXDR(x, "base64").value,
  );
  for (const [i, v] of values.entries()) {
    if (v === null) continue;
    const key = X.LedgerKey.fromXDR(raw.keys[i], "base64").value;
    if (i >= 1 && i <= 4) {
      assert.equal(encode(v.accountId), encode(key.accountId));
      assert.equal(encode(v.asset), encode(key.asset));
    } else {
      assert.equal(encode(v.contract), encode(key.contract));
      assert.equal(encode(v.key), encode(key.key));
    }
  }
  const t = native(values[0].val);
  const qty = (cost) => Number(cost) / Number(unit);
  const trust = (i) => (values[i] ? qty(values[i].balance.toString()) : null);
  const escrow = (i) => (values[i] ? qty(native(values[i].val).amount) : 0);
  return {
    ledger: raw.ledger,
    status: t.status[0],
    writerTrustline: values[1] !== null,
    balances: {
      writer: [trust(1), trust(2)],
      buyer: [trust(3), trust(4)],
      escrow: [escrow(5), escrow(6)],
    },
    ticket: t,
  };
}
