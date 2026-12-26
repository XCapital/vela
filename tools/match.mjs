import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
for (const [built, archived] of [
  ["vela", "vela"],
  ["vela_delivery", "safe"],
  ["consent", "consent"],
]) {
  const fresh = readFileSync(
    built === "consent"
      ? "target/consent/vela_delivery.wasm"
      : "target/wasm32v1-none/release/" + built + ".wasm",
  );
  assert.ok(
    fresh.equals(readFileSync("evidence/" + archived + ".wasm")),
    built + " differs from archived deployment",
  );
  console.log(
    built,
    "identical",
    createHash("sha256").update(fresh).digest("hex"),
  );
}
