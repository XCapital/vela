// One consistent RPC read per snapshot. Extend the seven delivery keys with
// issuer settings and contract storage, including aggregate liabilities.
import * as S from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
import { rpc, native, unit, int, addr } from "./stellar.integration.mjs";
import { unpack } from "./trustline-state.mjs";

const X = S.xdr;
const encode = (item) => item.toXDR("base64");
export const deliveryHash =
  "e6dadd2aeb6b61631306cd78f42ca71f87b952b62dcc362e15ef16e4b99c5e63";
function keys(p) {
  const accountId = (id) => new S.Address(id).toScAddress().accountId;
  const data = (id, key) =>
    X.LedgerKey.contractData(
      new X.LedgerKeyContractData({
        contract: new S.Address(id).toScAddress(),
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
    ...[p.writer, p.buyer].flatMap((who) =>
      [p.base, p.quote].map((t) =>
        X.LedgerKey.trustline(
          new X.LedgerKeyTrustLine({
            accountId: accountId(who),
            asset: new S.Asset(t.code, t.issuer).toTrustLineXdrObject(),
          }),
        ),
      ),
    ),
    data(p.base.contract, custody),
    data(p.quote.contract, custody),
    X.LedgerKey.account(
      new X.LedgerKeyAccount({ accountId: accountId(p.base.issuer) }),
    ),
    data(p.contract, X.ScVal.scvLedgerKeyContractInstance()),
  ];
}
export async function collectIssuer(p) {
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
export function unpackIssuer(p, raw) {
  const req = keys(p);
  assert.deepEqual(raw.keys, req.map(encode));
  assert.equal(raw.values.length, req.length);
  const state = unpack(p, {
    ledger: raw.ledger,
    keys: raw.keys.slice(0, 7),
    values: raw.values.slice(0, 7),
  });
  const values = raw.values.map((x, i) => {
    if (x === null) {
      // Only a never-used contract balance can be absent.
      assert.equal(i, 5);
      return null;
    }
    const entry = X.LedgerEntryData.fromXDR(x, "base64");
    assert.equal(entry.type, req[i].type);
    const v = entry.value;
    if (entry.type === "contractData") {
      assert.equal(encode(v.contract), encode(req[i].value.contract));
      assert.equal(encode(v.key), encode(req[i].value.key));
      assert.equal(v.durability.value, req[i].value.durability.value);
    } else assert.equal(encode(v.accountId), encode(req[i].value.accountId));
    return v;
  });
  const issuerFlags = values[7].flags;
  assert.equal(issuerFlags, S.AuthRevocableFlag);
  const instance = values[8].val.value;
  assert.equal(
    Buffer.from(instance.executable.wasmHash.value).toString("hex"),
    p.wasm,
  );
  const data = Object.fromEntries(
    instance.storage.map(({ key, val }) => [native(key), native(val)]),
  );
  assert.deepEqual(data.assets, {
    base: p.base.contract,
    quote: p.quote.contract,
  });
  const trust = (i) => {
    assert.ok([0, 1].includes(values[i].flags));
    return values[i].flags === 1;
  };
  assert.ok(trust(2) && trust(4));
  const balance = (i) => {
    const b = native(values[i].val);
    assert.equal(b.clawback, false);
    assert.equal(typeof b.authorized, "boolean");
    return b;
  };
  assert.ok(balance(6).authorized);
  // Before the first SAC balance entry, AUTH_REQUIRED determines the default.
  return {
    ...state,
    issuerFlags,
    authorized: {
      writer: trust(1),
      buyer: trust(3),
      escrow: values[5]
        ? balance(5).authorized
        : !(issuerFlags & S.AuthRequiredFlag),
    },
    escrowEntry: values[5] !== null,
    reserves: [data.totals.base, data.totals.quote].map(
      (n) => Number(n) / Number(unit),
    ),
  };
}

// Keep just the contiguous header chain and the result sets needed to check
// inclusion, application order and time. No unrelated envelopes are saved.
export async function collectHeaders(p) {
  const submitted = new Set(p.transactions.map((t) => t.ledger));
  const history = [];
  let startLedger = p.transactions[0].ledger;
  while (startLedger <= p.final.ledger) {
    const { ledgers } = await rpc.getLedgers({
      startLedger,
      pagination: { limit: Math.min(5, p.final.ledger - startLedger + 1) },
    });
    assert.ok(ledgers.length);
    for (const l of ledgers) {
      assert.equal(l.sequence, startLedger++);
      const item = { header: encode(l.headerXdr) };
      if (submitted.has(l.sequence)) {
        const results = l.metadataXdr.value.txProcessing.map((x) => x.result);
        item.results = encode(new X.TransactionResultSet({ results }));
      }
      history.push(item);
    }
  }
  return history;
}
