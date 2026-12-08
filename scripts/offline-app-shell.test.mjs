import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { createServiceWorkerSource } from "./offline-app-shell.mjs";

const ORIGIN = "https://gm.example.test";
const BASE = "/guarda-municipal-front-end-novo/";
const CACHE = "gm-offline-shell-test-v1";
const ASSETS = [
  `${BASE}assets/index-abc123.js`,
  `${BASE}assets/index-def456.css`,
  `${BASE}assets/brasao-123.png`,
  `${BASE}manifest.webmanifest`,
  `${BASE}favicon.png`,
  `${BASE}brasao-guarda-pitangueiras.png`,
];

function createWorker({ failInstall = false, networkFails = false } = {}) {
  const listeners = new Map();
  const deleted = [];
  const networkRequests = [];
  const stores = new Map();
  const cache = {
    async addAll(requests) {
      if (failInstall) throw new Error("synthetic install failure");
      for (const request of requests) {
        assert.equal(request.credentials, "omit");
        stores.get(CACHE).set(request.url, new Response(`precached:${request.url}`));
      }
    },
    async match(request) {
      const url = typeof request === "string" ? request : request.url;
      return stores.get(CACHE).get(url)?.clone() ?? null;
    },
  };
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      return cache;
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name) {
      deleted.push(name);
      return stores.delete(name);
    },
  };
  const self = {
    location: { origin: ORIGIN },
    registration: { scope: `${ORIGIN}${BASE}` },
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
  };
  const fetchMock = async (request) => {
    const url = typeof request === "string" ? request : request.url;
    networkRequests.push(url);
    if (networkFails) throw new TypeError("synthetic offline");
    return new Response(`network:${url}`, { status: 200 });
  };

  const source = createServiceWorkerSource({ basePath: BASE, cacheName: CACHE, assetPaths: ASSETS });
  vm.runInNewContext(source, {
    self,
    caches,
    fetch: fetchMock,
    URL,
    Request,
    Response,
    Headers,
    Promise,
    Set,
    JSON,
  });

  async function runLifecycle(type) {
    let pending;
    listeners.get(type)({ waitUntil(value) { pending = value; } });
    await pending;
  }

  async function runFetch({ url, method = "GET", mode = "cors", headers = {} }) {
    let responsePromise;
    listeners.get("fetch")({
      request: { url, method, mode, headers: new Headers(headers) },
      respondWith(value) { responsePromise = value; },
    });
    return responsePromise === undefined
      ? { intercepted: false, response: null }
      : { intercepted: true, response: await responsePromise };
  }

  return { source, stores, deleted, networkRequests, runLifecycle, runFetch };
}

test("service worker precache inclui somente paths estáticos allowlisted, usando credentials omit", async () => {
  const worker = createWorker();
  await worker.runLifecycle("install");
  const precached = [...worker.stores.get(CACHE).keys()];

  assert.ok(precached.includes(`${ORIGIN}${BASE}`));
  for (const asset of ASSETS) assert.ok(precached.includes(`${ORIGIN}${asset}`));
  assert.equal(precached.some((url) => /supabase\.co|\/auth\/v1|\/rest\/v1|\/storage\/v1|\/functions\/v1/.test(url)), false);
  assert.equal(precached.some((url) => url.endsWith("manus-routes.json")), false);
});

test("navegação offline retorna apenas o shell precacheado e não armazena HTML de navegação", async () => {
  const worker = createWorker();
  await worker.runLifecycle("install");
  worker.networkRequests.length = 0;

  const online = await worker.runFetch({ url: `${ORIGIN}${BASE}`, mode: "navigate" });
  assert.equal(online.intercepted, true);
  assert.match(await online.response.text(), /^network:/);
  assert.equal(worker.networkRequests.length, 1);

  const offlineWorker = createWorker({ networkFails: true });
  await offlineWorker.runLifecycle("install");
  const offline = await offlineWorker.runFetch({ url: `${ORIGIN}${BASE}`, mode: "navigate" });
  assert.equal(offline.intercepted, true);
  assert.equal(await offline.response.text(), `precached:${ORIGIN}${BASE}`);
  assert.equal(offlineWorker.stores.get(CACHE).size, ASSETS.length + 1);
});

test("endpoints, origins externos, requests autorizados, query strings e métodos mutáveis não são interceptados", async () => {
  const worker = createWorker();
  await worker.runLifecycle("install");

  const denied = [
    { url: `${ORIGIN}${BASE}rest/v1/ocorrencias` },
    { url: `${ORIGIN}${BASE}auth/v1/token` },
    { url: "https://wswezvcxfljzcttpqkch.supabase.co/rest/v1/ocorrencias" },
    { url: `${ORIGIN}${BASE}assets/index-abc123.js`, headers: { authorization: "Bearer synthetic" } },
    { url: `${ORIGIN}${BASE}assets/index-abc123.js?token=synthetic` },
    { url: `${ORIGIN}${BASE}assets/index-abc123.js`, method: "POST" },
    { url: `${ORIGIN}${BASE}assets/not-in-build.js` },
  ];

  for (const request of denied) {
    const result = await worker.runFetch(request);
    assert.equal(result.intercepted, false, request.url);
  }
  assert.equal(worker.networkRequests.length, 0);

  const asset = await worker.runFetch({ url: `${ORIGIN}${ASSETS[0]}` });
  assert.equal(asset.intercepted, true);
  assert.equal(await asset.response.text(), `precached:${ORIGIN}${ASSETS[0]}`);
  assert.equal(worker.networkRequests.length, 0);
});

test("falha de instalação remove somente o cache incompleto do app, preservando caches alheios", async () => {
  const worker = createWorker({ failInstall: true });
  worker.stores.set("gm-offline-shell-previous", new Map([["preserved", new Response("old")]]));
  worker.stores.set("unrelated-cache", new Map([["preserved", new Response("other app")]]));

  await assert.rejects(worker.runLifecycle("install"));
  assert.deepEqual(worker.deleted, [CACHE]);
  assert.ok(worker.stores.has("gm-offline-shell-previous"));
  assert.ok(worker.stores.has("unrelated-cache"));
});

test("ativação limpa somente versões antigas do cache deste app", async () => {
  const worker = createWorker();
  await worker.runLifecycle("install");
  worker.stores.set("gm-offline-shell-previous", new Map());
  worker.stores.set("unrelated-cache", new Map());

  await worker.runLifecycle("activate");
  assert.deepEqual(worker.deleted, ["gm-offline-shell-previous"]);
  assert.ok(worker.stores.has(CACHE));
  assert.ok(worker.stores.has("unrelated-cache"));
});

test("o gerador rejeita endpoints, origins externos e consultas como candidatos a precache", () => {
  assert.throws(() => createServiceWorkerSource({
    basePath: BASE,
    cacheName: CACHE,
    assetPaths: [`${BASE}rest/v1/ocorrencias`],
  }));
  assert.throws(() => createServiceWorkerSource({
    basePath: BASE,
    cacheName: CACHE,
    assetPaths: ["https://wswezvcxfljzcttpqkch.supabase.co/assets/app.js"],
  }));
  assert.throws(() => createServiceWorkerSource({
    basePath: BASE,
    cacheName: CACHE,
    assetPaths: [`${BASE}assets/app.js?token=synthetic`],
  }));
});
