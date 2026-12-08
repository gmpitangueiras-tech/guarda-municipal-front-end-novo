import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
async function source(relativePath) { return readFile(new URL(relativePath, root), "utf8"); }

test("rota de Governança permanece restrita ao perfil Administrador", async () => {
  const app = await source("client/src/App.tsx");
  const governance = await source("client/src/pages/AdminGovernance.tsx");
  assert.match(app, /AdminGovernance/);
  assert.match(governance, /if \(!isAdministrator\(profile\)\)/);
  assert.match(governance, /Somente Administradores ativos/);
});

test("ações sensíveis exigem confirmação e bloqueiam operação concorrente", async () => {
  const governance = await source("client/src/components/admin/AdminLifecycleSection.tsx");
  assert.match(governance, /window\.confirm/);
  assert.match(governance, /disabled=\{Boolean\(busy\)\}/);
  assert.match(governance, /requestLifecycleExport/);
  assert.match(governance, /registerPermissionReview/);
});

test("a seção de ciclo de vida não executa expurgo automático nem baixa exportação", async () => {
  const governance = await source("client/src/components/admin/AdminLifecycleSection.tsx");
  assert.match(governance, /prévia.*não exclui|não exclui.*prévia/i);
  assert.match(governance, /não baixa conteúdo/i);
  assert.doesNotMatch(governance, /executeLifecyclePurge|deleteLifecycle|downloadLifecycleExport/);
});

test("campos sensíveis não são persistidos pela tela de Governança", async () => {
  const files = [
    "client/src/components/admin/AdminLifecycleSection.tsx",
    "client/src/components/admin/AdminAccessLogsSection.tsx",
    "client/src/components/admin/AdminAuditSection.tsx",
    "client/src/pages/AdminGovernance.tsx",
  ];
  const contents = await Promise.all(files.map(source));
  const combined = contents.join("\n");
  assert.doesNotMatch(combined, /localStorage|sessionStorage/);
  assert.doesNotMatch(combined, /console\.(log|debug|info|warn|error)/);
  assert.doesNotMatch(combined, /senha temporária|temporary password/i);
});

test("ações e estados relevantes possuem semântica de acessibilidade", async () => {
  const governance = await source("client/src/components/admin/AdminLifecycleSection.tsx");
  assert.match(governance, /aria-labelledby/);
  assert.match(governance, /role="status"/);
  assert.match(governance, /role="alert"/);
  assert.match(governance, /<label>/);
});

test("limites de paginação, exportação e timeout permanecem definidos no adaptador", async () => {
  const adapter = await source("client/src/lib/adminGovernance.ts");
  assert.match(adapter, /ADMIN_PAGE_LIMIT_MAX = 100/);
  assert.match(adapter, /ADMIN_OFFSET_MAX = 10_000/);
  assert.match(adapter, /ADMIN_MAX_EXPORT_ROWS = 5_000/);
  assert.match(adapter, /ADMIN_REQUEST_TIMEOUT_MS = 15_000/);
  assert.match(adapter, /status === 401/);
  assert.match(adapter, /status === 403/);
  assert.match(adapter, /status === 404/);
  assert.match(adapter, /status === 409/);
  assert.match(adapter, /status === 429/);
});
