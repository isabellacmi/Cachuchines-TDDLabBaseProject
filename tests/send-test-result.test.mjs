import { test } from "node:test";
import assert from "node:assert/strict";
import { conclusionFromJest, repositoryFromRemote, sendTestResult } from "../script/send-test-result.js";

test("interpreta resultados de Jest sin confundir fallos de suites con ausencia de pruebas", () => {
  assert.equal(conclusionFromJest({ success: true, numTotalTests: 2, numFailedTests: 0 }), "success");
  assert.equal(conclusionFromJest({ success: false, numTotalTests: 0, numFailedTests: 0 }), "failure");
  assert.equal(conclusionFromJest({ success: true, numTotalTests: 0, numFailedTests: 0 }), "skipped");
  assert.equal(conclusionFromJest({}), null);
});

test("identifica owner y repositorio de remotos GitHub HTTPS y SSH", () => {
  assert.deepEqual(repositoryFromRemote("https://github.com/demo/tests.git"), { owner: "demo", reponame: "tests" });
  assert.deepEqual(repositoryFromRemote("git@github.com:demo/tests.git"), { owner: "demo", reponame: "tests" });
  assert.equal(repositoryFromRemote("https://other.example/demo/tests"), null);
});

test("envía únicamente el contrato de HU-03 y conserva el SHA recibido", async () => {
  let sent;
  const result = await sendTestResult({ endpoint: "http://localhost:3000/api/TDDCycles/jobs", sha: "final-sha", remote: "git@github.com:demo/tests.git", conclusion: "success", fetchImpl: async (url, options) => { sent = { url, options }; return { status: 201 }; } });
  assert.equal(result.status, "created");
  assert.equal(sent.options.method, "POST");
  assert.equal(sent.options.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(sent.options.body), { sha: "final-sha", owner: "demo", reponame: "tests", conclusion: "success" });
});

test("acepta duplicados y comunica conflictos y errores del servidor", async () => {
  const options = { endpoint: "http://localhost:3000/api/TDDCycles/jobs", sha: "sha", remote: "git@github.com:demo/tests.git", conclusion: "failure" };
  assert.equal((await sendTestResult({ ...options, fetchImpl: async () => ({ status: 200 }) })).status, "duplicate");
  assert.equal((await sendTestResult({ ...options, fetchImpl: async () => ({ status: 409 }) })).status, "conflict");
  assert.equal((await sendTestResult({ ...options, fetchImpl: async () => ({ status: 503 }) })).status, "unavailable");
  assert.deepEqual(await sendTestResult({ ...options, fetchImpl: async () => ({ status: 500 }) }), { status: "http-error", httpStatus: 500 });
});

test("sin configuración o datos confiables no realiza solicitudes", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return { status: 201 }; };
  for (const options of [{ endpoint: "", sha: "sha", remote: "git@github.com:demo/tests.git", conclusion: "success" }, { endpoint: "http://localhost", sha: "HEAD", remote: "git@github.com:demo/tests.git", conclusion: "success" }, { endpoint: "http://localhost", sha: "sha", remote: "unknown", conclusion: "success" }, { endpoint: "http://localhost", sha: "sha", remote: "git@github.com:demo/tests.git", conclusion: null }]) {
    assert.equal((await sendTestResult({ ...options, fetchImpl })).status, "skipped");
  }
  assert.equal(calls, 0);
});

test("un fallo de red se informa sin lanzar una excepción", async () => {
  const result = await sendTestResult({ endpoint: "http://localhost", sha: "sha", remote: "git@github.com:demo/tests.git", conclusion: "success", fetchImpl: async () => { throw new Error("offline"); } });
  assert.equal(result.status, "network-error");
});
