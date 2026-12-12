import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const config = existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {};
const env = { ...config, ...process.env };
// Paths in the root .env are relative to the repository, not the API child process.
if (env.LOCAL_RAG_DB_PATH) env.LOCAL_RAG_DB_PATH = resolve(env.LOCAL_RAG_DB_PATH);
const python = process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python";
if (!existsSync("apps/api/" + python)) throw Error("apps/api에서 uv sync를 실행하세요.");
if (!env.GEMINI_API_KEY?.trim() || env.GEMINI_PROJECT_CONFIRMED !== "true") {
  console.warn("Gemini 비활성 · .env의 서버 키와 프로젝트 확인 설정을 확인하세요.");
} else console.log("Gemini 설정 확인 · 외부 요청은 자료 전송 동의 후 시작합니다.");
execFileSync(process.execPath, ["scripts/copy-cmaps.mjs"], { cwd: "apps/web", stdio: "inherit" });
async function freePort(start) {
  const { createServer } = await import("node:net");
  for (let port = start; port < start + 20; port++) {
    const free = await new Promise(resolve => {
      const server = createServer();
      server.once("error", () => resolve(false));
      server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
    });
    if (free) return port;
  }
  throw Error("사용 가능한 로컬 포트가 없습니다.");
}
const apiPort = await freePort(8000);
const webPort = await freePort(5173);
const target = "http://127.0.0.1:" + apiPort;
const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) if (child.exitCode === null) child.kill();
}
function launch(command, args, cwd, env) {
  const child = spawn(command, args, { cwd, env, stdio: "inherit" });
  children.push(child);
  child.once("error", () => stop(1));
  child.once("exit", code => stop(code ?? 1));
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
launch(python, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(apiPort)], "apps/api", env);
for (let i = 0; i < 60 && !stopping; i++) {
  await delay(500);
  const response = await fetch(target + "/health/live", { signal: AbortSignal.timeout(900) }).catch(() => null);
  if (response?.ok && !stopping) {
    console.log("API " + target + " · http://127.0.0.1:" + webPort);
    launch(process.execPath, ["../../node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"], "apps/web",
      { ...process.env, API_PROXY_TARGET: target });
    break;
  }
  if (i === 59) { console.error("API 시작 실패"); stop(1); }
}
