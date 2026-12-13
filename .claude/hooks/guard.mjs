// PreToolUse: bloquea editar secretos (.env*, .mcp.json), correr Prettier y empujar a main (producción).
// Salir con 2 bloquea la herramienta y le muestra el motivo a Claude.
import { basename } from "node:path";

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const { tool_name: tool, tool_input: input = {} } = JSON.parse(raw || "{}");

const block = (why) => {
  process.stderr.write(`Bloqueado por .claude/hooks/guard.mjs: ${why}\n`);
  process.exit(2);
};

if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) {
  const name = basename(String(input.file_path ?? input.notebook_path ?? ""));
  if (name === ".mcp.json") block(".mcp.json no se edita desde Claude (tiene credenciales y no va al repo).");
  if (/^\.env(\..+)?$/.test(name) && name !== ".env.example") block(`${name} tiene secretos: pídele a Marco que lo edite.`);
}

if (tool === "Bash") {
  const cmd = String(input.command ?? "");
  if (/\bprettier\b/.test(cmd)) block("en este proyecto nunca se corre Prettier.");
  // main es producción: solo se actualiza cuando Marco lo pide, y lo hace él o /publicar-dtex.
  if (/\bgit\s+push\b[^\n;&|]*\bmain\b/.test(cmd) && !/\bDTEX_PUBLICAR_MAIN=1\b/.test(cmd)) block("main es producción: usa /publicar-dtex con el OK de Marco.");
  if (/\bgit\s+add\b[^\n;&|]*(\.mcp\.json|\.env(?!\.example)\b)/.test(cmd)) block("no se agregan .env ni .mcp.json al repo.");
}
