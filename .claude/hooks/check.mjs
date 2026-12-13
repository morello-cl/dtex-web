// Stop: si hay cambios en src/, corre tests y lint antes de cerrar el turno.
// Si fallan, sale con 2 y Claude recibe el error para arreglarlo (una sola vez por turno).
import { execSync } from "node:child_process";

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const { stop_hook_active } = JSON.parse(raw || "{}");
if (stop_hook_active) process.exit(0);

const dir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const run = (cmd) => execSync(cmd, { cwd: dir, stdio: "pipe", encoding: "utf8" });
if (!run("git status --porcelain -- src").trim()) process.exit(0);

for (const cmd of ["npm test --silent", "npm run lint --silent"]) {
  try {
    run(cmd);
  } catch (e) {
    const out = `${e.stdout ?? ""}${e.stderr ?? ""}`.split("\n").filter(Boolean).slice(-25).join("\n");
    process.stderr.write(`«${cmd}» falló:\n${out}\n`);
    process.exit(2);
  }
}
