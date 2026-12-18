import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HOOK = resolve(".claude/hooks/confirm-test-edit.mjs");
let root: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "hook-"));
  for (const dir of ["e2e", "lib", "tests/unit"]) mkdirSync(join(root, dir), { recursive: true });
  for (const file of ["e2e/a.spec.ts", "e2e/env.ts", "lib/a.ts", "tests/unit/b.test.ts"]) writeFileSync(join(root, file), "");
  execFileSync("git", ["init", "-q"], { cwd: root });
  execFileSync("git", ["add", "."], { cwd: root });
  writeFileSync(join(root, "e2e/novo.spec.ts"), "");
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (tool_name: string, tool_input: object) =>
  execFileSync(process.execPath, [HOOK], { input: JSON.stringify({ tool_name, tool_input, cwd: root }), env: { ...process.env, CLAUDE_PROJECT_DIR: root }, encoding: "utf8" });
const asks = (command: string) => run("Bash", { command }).includes('"ask"');

describe("hook que confirma alteração de teste", () => {
  it.each(["rm -rf e2e", "rm -rf ./e2e/", "git checkout -- .", "git restore .", "rm -rf tests", "rm e2e/*.ts", "rm E2E/a.spec.ts", "sed -i s/a/b/ tests/unit/b.test.ts", "echo x > e2e/a.spec.ts"])(
    "pergunta: %s",
    (command) => expect(asks(command)).toBe(true),
  );

  it.each(["rm -rf lib", "rm lib/a.ts", "rm e2e/env.ts", "rm e2e/novo.spec.ts", "rm -rf node_modules", "rm -rf ..", "git checkout main", "cat e2e/a.spec.ts", "ls e2e > lista.txt", "npm run lint -- --fix"])(
    "não pergunta: %s",
    (command) => expect(asks(command)).toBe(false),
  );

  it("edição de arquivo: pergunta no teste versionado, não no novo", () => {
    expect(run("Edit", { file_path: join(root, "e2e/a.spec.ts") })).toContain("e2e/a.spec.ts");
    expect(run("Write", { file_path: join(root, "e2e/novo.spec.ts") })).toBe("");
  });
});
