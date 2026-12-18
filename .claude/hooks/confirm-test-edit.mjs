// Hook PreToolUse: pede confirmação antes de alterar ou apagar um teste que já está no Git.
// Teste novo, ainda fora do Git, passa direto. Regra: "Princípios inegociáveis", item 1, do AGENTS.md.
// Comandos de shell são analisados por padrões comuns (sed -i, rm, mv, >, git restore...): é uma rede de segurança,
// não uma garantia.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";

const TEST_PATH = /(^|\/)tests(\/|$)|\.(test|spec)\.[cm]?[jt]sx?$/i;
const COPY = /^\s*(cp|copy|copy-item)\s/i;
const WRITERS =
  /(^|[\s(])(rm|mv|tee|truncate|unlink|del|move|ren|set-content|add-content|clear-content|out-file|remove-item|move-item|rename-item)\s|\b(sed|perl)\s(.*\s)?-\w*i|\bgit\s(.*\s)?(checkout|restore|rm|mv|apply)\s|--(write|fix|update)\b/i;
const SCRIPT_WRITES = /writeFile|appendFile|unlinkSync|rmSync|renameSync|write_text|open\([^)]*["'][wa]\+?["']|WriteAllText|\.Replace\(/;

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
// No Git Bash os caminhos podem vir como /c/Users/...
const native = (path) => (process.platform === "win32" ? path.replace(/^\/([a-z])\//i, "$1:/") : path);

/** Caminho relativo ao projeto se for um teste versionado (ou uma pasta/glob que contém algum); senão, null. */
function existingTest(path, cwd) {
  const file = resolve(cwd, native(path));
  const rel = relative(root, file).replaceAll("\\", "/");
  if (rel.startsWith("..") || isAbsolute(rel) || rel.includes("node_modules/") || !TEST_PATH.test(rel)) return null;
  try {
    return execFileSync("git", ["-C", root, "ls-files", "--", `:(icase)${rel}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() ? rel : null;
  } catch {
    return existsSync(file) ? rel : null; // Sem Git não dá para saber se é novo: na dúvida, pergunta.
  }
}

function testsChangedByShell(command, cwd) {
  const paths = (text) => text.split(/[\s"'`=,;()<>|&]+/).filter((token) => TEST_PATH.test(token.replaceAll("\\", "/")));
  const candidates = [...command.matchAll(/>>?\s*["']?([^\s"';|&<>]+)/g)].map((match) => match[1]);
  if (SCRIPT_WRITES.test(command)) candidates.push(...paths(command));
  for (const part of command.split(/&&|\|\||[;|\n]/)) {
    if (COPY.test(part)) candidates.push(...paths(part.trim().split(/\s+/).at(-1))); // Copiar só altera o destino.
    else if (WRITERS.test(part)) candidates.push(...paths(part));
  }
  return candidates.map((path) => existingTest(path, cwd)).filter(Boolean);
}

const { tool_name: tool, tool_input: input = {}, cwd = root } = JSON.parse(readFileSync(0, "utf8"));
const path = input.file_path ?? input.notebook_path;
const found = tool === "Bash" || tool === "PowerShell" ? testsChangedByShell(input.command ?? "", cwd) : path ? [existingTest(path, cwd)].filter(Boolean) : [];

if (found.length > 0) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: `Altera teste existente: ${[...new Set(found)].join(", ")}. Aprove só se o comportamento testado mudou de propósito; se o teste está falhando, o certo é corrigir o código.`,
      },
    }),
  );
}
