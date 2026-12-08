import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_MAX_VAULT_BYTES,
  MAX_MAX_VAULT_BYTES,
  MIN_MAX_VAULT_BYTES,
  parseMaxVaultBytes,
  parsePilotProfileIds,
  sanitizeTelemetry,
} from "./offlineRollout.ts";

const PROFILE_A = "10000000-0000-4000-8000-000000000001";
const PROFILE_B = "20000000-0000-4000-8000-000000000002";

test("lista do piloto aceita somente UUIDs e remove duplicatas", () => {
  assert.deepEqual(parsePilotProfileIds(` ${PROFILE_B}, inválido;${PROFILE_A},${PROFILE_A.toUpperCase()}`), [PROFILE_A, PROFILE_B]);
});

test("limite do vault é padrão, inteiro e nunca ultrapassa o teto", () => {
  assert.equal(parseMaxVaultBytes(""), DEFAULT_MAX_VAULT_BYTES);
  assert.equal(parseMaxVaultBytes(String(MIN_MAX_VAULT_BYTES - 1)), MIN_MAX_VAULT_BYTES);
  assert.equal(parseMaxVaultBytes(String(MAX_MAX_VAULT_BYTES * 2)), MAX_MAX_VAULT_BYTES);
  assert.equal(parseMaxVaultBytes("não-numérico"), DEFAULT_MAX_VAULT_BYTES);
});

test("telemetria aceita somente dimensões técnicas e remove conteúdo sensível", () => {
  assert.deepEqual(sanitizeTelemetry({
    name: "sync_result",
    outcome: "synced",
    durationMs: 12.6,
    attempt: 2.9,
  }), { name: "sync_result", outcome: "synced", durationMs: 13, attempt: 2 });
  assert.equal(sanitizeTelemetry({ name: "sync_error", errorCode: "mensagem SQL com CPF 123" }), null);
  assert.deepEqual(sanitizeTelemetry({ name: "sync_result", errorCode: "invalid_payload", payload: "PII" }), {
    name: "sync_result",
    errorCode: "invalid_payload",
  });
});
