/* ============================================================================
   WWN — проверка Svelte-компонентов компилятором Svelte.
   `tsc` не разбирает разметку `.svelte`, поэтому устаревший синтаксис и
   предупреждения компилятора ловятся отдельно. Любое предупреждение — ошибка.
   ============================================================================ */

import { globSync, readFileSync } from "node:fs";
import path from "node:path";

import { compile } from "svelte/compiler";

const ROOT = path.resolve(import.meta.dirname, "..");
const files = ["src/**/*.svelte", "admin/src/**/*.svelte"]
  .flatMap((pattern) => globSync(pattern, { cwd: ROOT }))
  .map((file) => path.join(ROOT, file))
  .sort();

let failures = 0;

for (const filename of files) {
  const source = readFileSync(filename, "utf8");
  const relative = path.relative(ROOT, filename);
  try {
    const { warnings } = compile(source, { filename, generate: "client", dev: true });
    for (const warning of warnings) {
      const line = warning.start?.line ?? 0;
      const column = warning.start?.column ?? 0;
      console.error(`${relative}:${line}:${column} ${warning.code}: ${warning.message}`);
      failures += 1;
    }
  } catch (error) {
    console.error(`${relative}: ${error instanceof Error ? error.message : String(error)}`);
    failures += 1;
  }
}

if (failures > 0) {
  console.error(`svelte-check: найдено ошибок/предупреждений — ${failures}`);
  process.exit(1);
}

console.log(`svelte-check: OK (${files.length} файлов, 0 предупреждений)`);
