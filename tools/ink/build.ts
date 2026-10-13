/**
 * Сборка сюжета: ink/main.ink (с INCLUDE) → src/generated/story.json.
 *
 *   npm run ink:build
 *   npm run ink:build -- <корневой.ink> [--out <файл.json>]
 *
 * Код выхода 1 при ошибке компиляции; ошибки печатаются с файлом и строкой.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { compileInk, formatInkMessage, writeIfChanged } from './compile.ts';
import { DEFAULT_ENTRY, PROJECT_ROOT, projectPath, STORY_OUTPUT } from './paths.ts';

export interface BuildResult {
  readonly ok: boolean;
  readonly report: string;
}

export function buildStory(entry: string, output: string): BuildResult {
  const result = compileInk(entry);
  const lines = result.messages.map(formatInkMessage);
  if (!result.ok) {
    lines.push(`Сборка сюжета не удалась: ${entry}`);
    return { ok: false, report: lines.join('\n') };
  }
  const target = path.resolve(PROJECT_ROOT, output);
  const changed = writeIfChanged(target, result.json);
  const size = (Buffer.byteLength(result.json, 'utf8') / 1024).toFixed(1);
  lines.push(`Сюжет собран: ${entry} → ${output} (${size} КБ${changed ? '' : ', без изменений'})`);
  return { ok: true, report: lines.join('\n') };
}

function main(): void {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string' } },
  });
  const result = buildStory(projectPath(positionals[0], DEFAULT_ENTRY), projectPath(values.out, STORY_OUTPUT));
  if (result.ok) console.log(result.report);
  else console.error(result.report);
  process.exitCode = result.ok ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
