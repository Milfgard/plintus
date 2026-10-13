/**
 * Заглушки арта с финальными именами и размерами (состав — src/data/art.ts).
 *
 *   npm run art:placeholders
 *   npm run art:placeholders -- --force                 перезаписать существующие
 *   npm run art:placeholders -- --only chars/seneca     только файлы с этим префиксом
 *
 * Существующий файл не перезаписывается без --force, чтобы не затереть финальный арт.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ART_DIR, ART_MANIFEST, type ArtEntry } from '../../src/data/art';
import { PROJECT_ROOT } from '../ink/paths.ts';
import { renderPlaceholder } from './render.ts';

export interface PlaceholderOptions {
  /** Корень проекта: файлы пишутся в `<root>/assets`. */
  readonly root?: string;
  readonly force?: boolean;
  /** Префиксы путей внутри `assets/`; пусто — весь манифест. */
  readonly only?: readonly string[];
}

export interface PlaceholderResult {
  readonly path: string;
  readonly status: 'written' | 'skipped';
}

export function selectEntries(only: readonly string[] = []): ArtEntry[] {
  if (only.length === 0) return [...ART_MANIFEST];
  return ART_MANIFEST.filter((entry) => only.some((prefix) => entry.path.startsWith(prefix)));
}

export async function writePlaceholders(options: PlaceholderOptions = {}): Promise<PlaceholderResult[]> {
  const root = options.root ?? PROJECT_ROOT;
  const results: PlaceholderResult[] = [];
  for (const entry of selectEntries(options.only)) {
    const file = path.join(root, ART_DIR, entry.path);
    if (existsSync(file) && options.force !== true) {
      results.push({ path: entry.path, status: 'skipped' });
      continue;
    }
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, await renderPlaceholder(entry));
    results.push({ path: entry.path, status: 'written' });
  }
  return results;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      force: { type: 'boolean', default: false },
      only: { type: 'string', multiple: true, default: [] },
    },
  });
  const results = await writePlaceholders({ force: values.force, only: values.only });
  if (results.length === 0) throw new Error('Под фильтр --only не попал ни один файл манифеста');
  const written = results.filter((result) => result.status === 'written');
  const skipped = results.length - written.length;
  for (const result of written) console.log(`  + ${ART_DIR}/${result.path}`);
  console.log(
    `Заглушки: создано ${written.length}, пропущено ${skipped}` +
      (skipped > 0 && !values.force ? ' (файлы уже есть; перезапись — --force)' : ''),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
