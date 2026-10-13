/**
 * Проверка сценария: компиляция, статическая проверка и обходчик.
 *
 *   npm run ink:check                                   — ink/main.ink
 *   npm run ink:check -- tests/fixtures/contract/main.ink --catalog tests/fixtures/catalog.ts
 *   npm run ink:check -- --runs 500 --seed 7
 *
 * Код выхода 1, если есть ошибки (предупреждения проверку не валят).
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { DEFAULT_CATALOG, type Catalog } from '../../src/data/catalog';
import { hotspotKnots, type HotspotKnotRef } from '../../src/data/rooms';
import { compileInk, formatInkMessage, formatLocation, type CompileResult } from './compile.ts';
import { DEFAULT_ENTRY, projectPath } from './paths.ts';
import { staticCheck, type CheckFinding, type StaticCheckResult } from './staticCheck.ts';
import { DEFAULT_WALK_OPTIONS, walkStory, type WalkReport } from './walker.ts';

export interface CheckOptions {
  readonly catalog: Catalog;
  readonly hotspotKnots: readonly HotspotKnotRef[];
  readonly runs: number;
  readonly seed: number;
}

export type CheckOutcome =
  | { readonly stage: 'compile'; readonly compile: CompileResult }
  | {
      readonly stage: 'complete';
      readonly compile: CompileResult;
      readonly static: StaticCheckResult;
      readonly walk: WalkReport;
    };

/** Полная проверка сценария; используется CLI и тестами. */
export function checkStory(entry: string, options: CheckOptions): CheckOutcome {
  const compile = compileInk(entry);
  if (!compile.ok) return { stage: 'compile', compile };
  const result = staticCheck(compile.parsed, {
    catalog: options.catalog,
    hotspotKnots: options.hotspotKnots,
    resolveFile: compile.resolveFile,
  });
  const walked = walkStory(compile.json, result.facts.entryKnots, {
    ...DEFAULT_WALK_OPTIONS,
    runs: options.runs,
    seed: options.seed,
    catalog: options.catalog,
    flags: result.facts.flags,
    givenEvidence: result.facts.givenEvidence,
  });
  // Ошибку тега, уже найденную статически (с файлом и строкой), обходчик не повторяет.
  const staticMessages = new Set(result.findings.map((finding) => finding.message));
  const walk: WalkReport = {
    ...walked,
    findings: walked.findings.filter(
      (finding) => !(finding.code === 'invalid_tag' && staticMessages.has(finding.message)),
    ),
  };
  return { stage: 'complete', compile, static: result, walk };
}

export function countErrors(outcome: CheckOutcome): number {
  const compileErrors = outcome.compile.messages.filter((message) => message.severity === 'error').length;
  if (outcome.stage === 'compile') return Math.max(compileErrors, 1);
  return (
    compileErrors +
    outcome.static.findings.filter((finding) => finding.severity === 'error').length +
    outcome.walk.findings.filter((finding) => finding.severity === 'error').length
  );
}

const LABEL = { error: 'ошибка', warning: 'предупреждение' } as const;

function formatFinding(finding: CheckFinding): string {
  const where = formatLocation(finding.location);
  return `  ${LABEL[finding.severity]}${where === '' ? '' : ` ${where}`}: ${finding.message}`;
}

export function formatReport(entry: string, outcome: CheckOutcome, options: CheckOptions): string {
  const lines: string[] = [`Проверка сценария ${entry}`];
  const compileMessages = outcome.compile.messages;
  lines.push(`\nКомпиляция: ${outcome.compile.ok ? 'успешно' : 'ОШИБКА'}`);
  for (const message of compileMessages) lines.push(`  ${formatInkMessage(message)}`);
  if (outcome.stage === 'compile') return lines.join('\n');

  const staticFindings = outcome.static.findings;
  lines.push(
    `\nСтатическая проверка: ошибок ${staticFindings.filter((f) => f.severity === 'error').length}, ` +
      `предупреждений ${staticFindings.filter((f) => f.severity === 'warning').length}`,
  );
  for (const finding of staticFindings) lines.push(formatFinding(finding));

  const { walk } = outcome;
  lines.push(
    `\nОбходчик: ${walk.stats.length} узлов-входов × ${options.runs} проходов, seed ${options.seed}` +
      (walk.stats.length === 0 ? ' — узлов-входов нет' : ''),
  );
  for (const stat of walk.stats) {
    const endings = stat.endings > 0 ? `, концовкой игры закончилось ${stat.endings}` : '';
    const disputes = stat.wins + stat.losses > 0 ? `, победы ${stat.wins}, поражения ${stat.losses}${endings}` : '';
    lines.push(`  ${stat.entry}: самый длинный проход ${stat.maxSteps} шагов${disputes}`);
  }
  for (const finding of walk.findings) {
    lines.push(
      `  ${LABEL[finding.severity]} [${finding.entry}] ${finding.message}` +
        ` (${finding.occurrences} раз; пример — проход #${finding.example.run})`,
    );
    for (const step of finding.example.trail) lines.push(`      ${step}`);
  }

  const errors = countErrors(outcome);
  const warnings =
    compileMessages.filter((m) => m.severity === 'warning').length +
    staticFindings.filter((f) => f.severity === 'warning').length +
    walk.findings.filter((f) => f.severity === 'warning').length;
  lines.push(`\nИтог: ошибок ${errors}, предупреждений ${warnings}`);
  return lines.join('\n');
}

async function loadCatalog(modulePath: string | undefined): Promise<Catalog> {
  if (modulePath === undefined) return DEFAULT_CATALOG;
  const loaded: unknown = await import(pathToFileURL(path.resolve(modulePath)).href);
  const catalog = (loaded as { catalog?: unknown }).catalog;
  if (typeof catalog !== 'object' || catalog === null) {
    throw new Error(`Модуль ${modulePath} должен экспортировать const catalog: Catalog`);
  }
  return catalog as Catalog;
}

function parseInteger(value: string, name: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(`--${name}: ожидалось неотрицательное целое число`);
  return parsed;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      runs: { type: 'string', default: String(DEFAULT_WALK_OPTIONS.runs) },
      seed: { type: 'string', default: String(DEFAULT_WALK_OPTIONS.seed) },
      catalog: { type: 'string' },
    },
  });
  const entry = projectPath(positionals[0], DEFAULT_ENTRY);
  const options: CheckOptions = {
    catalog: await loadCatalog(values.catalog),
    hotspotKnots: hotspotKnots(),
    runs: parseInteger(values.runs, 'runs'),
    seed: parseInteger(values.seed, 'seed'),
  };
  const outcome = checkStory(entry, options);
  console.log(formatReport(entry, outcome, options));
  process.exitCode = countErrors(outcome) > 0 ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
