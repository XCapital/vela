// Helpers shared by the recorder and the read-only verifier.
import { createHash } from "node:crypto";
import * as S from "@stellar/stellar-sdk";

export const passphrase = S.Networks.TESTNET;
export const rpc = new S.rpc.Server("https://soroban-testnet.stellar.org");
export const unit = 10_000_000n;
export const digest = (data) => createHash("sha256").update(data).digest("hex");
export const int = (n) => S.nativeToScVal(BigInt(n), { type: "u64" });
export const amount = (n) =>
  S.nativeToScVal(BigInt(n) * unit, { type: "i128" });
export const addr = (account) => new S.Address(account).toScVal();
export const native = (val) => S.scValToNative(val);
export const serialize = (data) =>
  JSON.stringify(data, (_, v) => (typeof v === "bigint" ? String(v) : v), 2) +
  "\n";
const encode = (value) => value.toXDR("base64");

export function archive(tx) {
  return {
    envelope: encode(tx.envelopeXdr),
    result: encode(tx.resultXdr),
    meta: encode(tx.resultMetaXdr),
  };
}

export function parse(raw) {
  const tx = S.TransactionBuilder.fromXDR(raw.envelope, passphrase);
  const result = S.xdr.TransactionResult.fromXDR(raw.result, "base64");
  const meta = S.xdr.TransactionMeta.fromXDR(raw.meta, "base64").value;
  const records = meta.operations.flatMap((op) => op.events);
  const actions = records
    .filter((e) => e.contractId)
    .map((e) => ({
      contract: S.Address.contract(e.contractId.value).toString(),
      topics: e.body.v0.topics.map(native),
      data: native(e.body.v0.data),
    }));
  const transfers = actions
    .filter((e) => e.topics[0] === "transfer")
    .map((e) => ({
      asset:
        e.topics[3] === "native" ? "XLM" : String(e.topics[3]).split(":")[0],
      from: e.topics[1],
      to: e.topics[2],
      amount: Number(e.data) / Number(unit),
    }));
  const ret = meta.sorobanMeta?.returnValue;
  return {
    tx,
    meta,
    result,
    actions,
    transfers,
    events: records.map(encode),
    ret: ret ? native(ret) : null,
  };
}

// Read actual SAC balances by simulation, without submitting any transaction.
export async function readBalances(p) {
  const account = await rpc.getAccount(p.writer);
  const actors = [p.writer, p.buyer, p.contract];
  const tokens = [p.base, p.quote];
  const rows = await Promise.all(
    actors.flatMap((who) =>
      tokens.map(async (token) => {
        const source = new S.Account(
          account.accountId(),
          account.sequenceNumber(),
        );
        const tx = new S.TransactionBuilder(source, {
          fee: "1000",
          networkPassphrase: passphrase,
        })
          .addOperation(
            new S.Contract(token.contract).call("balance", addr(who)),
          )
          .setTimeout(120)
          .build();
        const res = await rpc.simulateTransaction(tx);
        if (!res.result?.retval)
          throw Error(
            "Balance simulation failed: " + (res.error || token.code),
          );
        return Number(native(res.result.retval)) / Number(unit);
      }),
    ),
  );
  return {
    writer: rows.slice(0, 2),
    buyer: rows.slice(2, 4),
    escrow: rows.slice(4, 6),
  };
}

export async function ticket(contract, id) {
  const entry = await rpc.getContractData(contract, int(id));
  return native(entry.val.value.val);
}
