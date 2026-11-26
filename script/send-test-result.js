import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export function conclusionFromJest(report) {
  if (!report || typeof report.success !== "boolean" || !Number.isInteger(report.numTotalTests) || report.numTotalTests < 0 || !Number.isInteger(report.numFailedTests) || report.numFailedTests < 0) return null;
  if (!report.success || report.numFailedTests > 0) return "failure";
  return report.numTotalTests === 0 ? "skipped" : "success";
}

export function repositoryFromRemote(remote) {
  if (typeof remote !== "string") return null;
  const match = remote.trim().match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/i);
  return match ? { owner: match[1], reponame: match[2] } : null;
}

export async function sendTestResult({ endpoint, sha, remote, conclusion, fetchImpl = globalThis.fetch }) {
  const repo = repositoryFromRemote(remote);
  if (!endpoint || !repo || typeof sha !== "string" || !sha.trim() || sha === "HEAD" || !["success", "failure", "skipped"].includes(conclusion)) return { status: "skipped" };
  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sha, ...repo, conclusion }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 201) return { status: "created" };
    if (response.status === 200) return { status: "duplicate" };
    if (response.status === 409) return { status: "conflict" };
    if (response.status === 503) return { status: "unavailable" };
    return { status: "http-error", httpStatus: response.status };
  } catch {
    return { status: "network-error" };
  }
}

async function main() {
  if (!process.env.TDDLAB_RESULTS_URL) return;
  try {
    const report = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
    const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    const remote = execFileSync("git", ["config", "--get", "remote.origin.url"], { encoding: "utf8" }).trim();
    const result = await sendTestResult({ endpoint: process.env.TDDLAB_RESULTS_URL, sha, remote, conclusion: conclusionFromJest(report) });
    if (result.status === "created" || result.status === "duplicate") console.log(`TDDLab: resultado ${result.status}.`);
    else console.warn(`TDDLab: resultado no registrado (${result.status}).`);
  } catch {
    console.warn("TDDLab: no se pudo obtener un resultado o identificar el repositorio; envío omitido.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
