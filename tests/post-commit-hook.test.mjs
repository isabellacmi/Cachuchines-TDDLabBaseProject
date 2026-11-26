import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const bash = process.platform === "win32" ? "C:\\Program Files\\Git\\bin\\bash.exe" : "/bin/bash";
const hook = fileURLToPath(new URL("../.husky/post-commit", import.meta.url));

function runHook({ enabled, amendFails = false }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tddlab-hook-test-"));
  const log = path.join(dir, "calls.txt");
  const functions = 'git() { printf "git %s\\n" "$*" >> "$HOOK_LOG"; if [ "$1" = rev-parse ]; then printf "%s\\n" "$FAKE_REPO"; fi; if [ "$1" = commit ] && [ "$AMEND_FAILS" = 1 ]; then return 1; fi; return 0; }\nnode() { printf "node %s\\n" "$*" >> "$HOOK_LOG"; }\n';
  const bashEnv = path.join(dir, "functions.sh");
  fs.writeFileSync(bashEnv, functions);
  const env = { ...process.env, BASH_ENV: bashEnv.replaceAll("\\", "/"), HOOK_LOG: log, FAKE_REPO: dir.replaceAll("\\", "/"), AMEND_FAILS: amendFails ? "1" : "0", TDDLAB_RESULTS_URL: enabled ? "http://localhost:3000/api/TDDCycles/jobs" : "", HUSKY_SKIP_TRACK: "0" };
  const result = spawnSync(bash, [hook], { env, encoding: "utf8" });
  const lines = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split(/\r?\n/) : [];
  fs.rmSync(dir, { recursive: true, force: true });
  return { result, lines };
}

test("el hook solo intenta enviar después de un amend exitoso", { skip: !fs.existsSync(bash) }, () => {
  const { result, lines } = runHook({ enabled: true });
  assert.equal(result.status, 0, result.stderr);
  const amend = lines.findIndex((line) => line.startsWith("git commit --amend"));
  const send = lines.findIndex((line) => line.includes("send-test-result.js"));
  assert.ok(amend >= 0 && send > amend, JSON.stringify({ lines, stderr: result.stderr }));
});

test("el hook no envía si no hay configuración o si falla el amend", { skip: !fs.existsSync(bash) }, () => {
  for (const options of [{ enabled: false }, { enabled: true, amendFails: true }]) {
    const { lines } = runHook(options);
    assert.equal(lines.some((line) => line.includes("send-test-result.js")), false);
  }
});
