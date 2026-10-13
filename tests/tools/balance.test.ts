import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PHILOSOPHER_IDS, type PhilosopherId } from '../../src/data/characters';
import {
  checkTargets,
  focusedRuns,
  judgeBalance,
  NATURAL_ORDER,
  simulateCampaign,
  simulateNaive,
  type BalanceReport,
  type CampaignStep,
  type DisputeRecord,
  type NaiveReport,
} from '../../tools/ink/balance';
import { compileInk } from '../../tools/ink/compile';
import { DEFAULT_ENTRY, PROJECT_ROOT } from '../../tools/ink/paths';
import { compileFixture } from '../helpers';

// Механика модели проверяется на заглушках: реальный сюжет переписывается, а его ориентиры
// сверяет `npm run ink:balance` (и пропущенный тест в конце файла).
const EASY = 'tests/fixtures/tools/balance/easy.ink';
const TRAPS = 'tests/fixtures/tools/balance/traps.ink';

/** В заглушках только диспуты: комнат нет, осматривать опустевшие места негде. */
const ORDER: readonly CampaignStep[] = [
  { kind: 'dispute', opponent: 'seneca' },
  { kind: 'dispute', opponent: 'ryzhiy' },
];
const OPTIONS = { order: ORDER, revisit: false } as const;

describe('модель баланса: «средний игрок» (заглушка easy.ink)', () => {
  const json = compileFixture(EASY);
  const report = simulateCampaign(json, OPTIONS);

  it('проходит обе заглушки с первой попытки, без поражений и ошибок сценария', () => {
    expect(report.disputes.map((record) => [record.opponent, record.outcome, record.attempts, record.defeats])).toEqual([
      ['seneca', 'win', 1, 0],
      ['ryzhiy', 'win', 1, 0],
    ]);
    expect(report.defeats).toBe(0);
    expect(report.ending).toBeNull();
    expect(report.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(report.violations).toEqual([]);
  });

  it('каждая улика инвентаря — отдельный ход: тапок через туннель побеждает Сенеку за один ход', () => {
    // Если бы все улики шли одним ходом через present:*, пробовалась бы только выписка,
    // и игрок дожимал бы Сенеку свободной репликой за четыре хода.
    expect(report.disputes[0]?.moves).toBe(1);
  });

  it('значения параметров перед диспутами и после кампании', () => {
    expect(report.disputes.map((record) => record.skillsBefore)).toEqual([
      { logic: 15, rhetoric: 15 },
      { logic: 25, rhetoric: 25 },
    ]);
    expect(report.final.skills).toEqual({ logic: 30, rhetoric: 25 });
  });

  it('реплики с req: перед Сенекой закрыта, перед Рыжим открыта', () => {
    expect(report.disputes.map((record) => record.req)).toEqual([
      [{ text: 'Указать на противоречие', requirements: [{ skill: 'logic', value: 25 }], open: false }],
      [{ text: 'Процитировать устав', requirements: [{ skill: 'logic', value: 25 }], open: true }],
    ]);
  });

  it('ориентир перед Рыжим (≥ 25 по каждому параметру) достигнут', () => {
    expect(checkTargets(report).map((check) => [check.opponent, check.reached, check.overshoot])).toEqual([
      ['ryzhiy', true, false],
    ]);
  });

  it('упор на параметр — два прогона: Логика и Риторика', () => {
    const focused = focusedRuns(json, OPTIONS);
    expect(focused.map((result) => [result.skill, result.final])).toEqual([
      ['logic', { logic: 30, rhetoric: 25 }],
      ['rhetoric', { logic: 25, rhetoric: 35 }],
    ]);
    // Босса в заглушке нет.
    expect(focused.every((result) => result.beforeBoss === null)).toBe(true);
  });
});

describe('модель баланса: «наивный игрок» (заглушка traps.ink)', () => {
  const json = compileFixture(TRAPS);
  const naive = simulateNaive(json, { ...OPTIONS, runs: 20, seed: 1 });

  it('проиграть можно и выиграть можно: доля трёх поражений строго между 0 и 1', () => {
    expect(naive.runs).toHaveLength(20);
    expect(naive.defeated).toBeGreaterThan(0);
    expect(naive.defeated).toBeLessThan(20);
    expect(naive.violations).toEqual([]);
  });

  it('третье поражение — концовка hero_leaves, на нём кампания кончается', () => {
    for (const run of naive.runs) {
      if (run.defeats >= 3) expect(run.ending).toBe('hero_leaves');
      else expect(run).toEqual({ defeats: run.defeats, ending: null, disputes: 2 });
    }
  });

  it('один seed — один результат', () => {
    expect(simulateNaive(json, { ...OPTIONS, runs: 20, seed: 1 })).toEqual(naive);
  });

  it('«средний игрок» на той же заглушке не проигрывает', () => {
    expect(simulateCampaign(json, OPTIONS).defeats).toBe(0);
  });

  it('третье поражение без концовки — нарушение контракта: прогон обрывается, узел и переход названы', () => {
    const source = readFileSync(path.join(PROJECT_ROOT, TRAPS), 'utf8').replaceAll(
      '{defeats() >= 3: -> ending_hero_leaves | -> DONE}',
      '-> DONE',
    );
    const broken = simulateNaive(compileFixture(TRAPS, { overrides: { [TRAPS]: source } }), { ...OPTIONS, runs: 20, seed: 1 });
    expect(broken.violations.length).toBeGreaterThan(0);
    for (const violation of broken.violations) {
      expect(violation).toMatch(/^(Сенека Прусакович|товарищ Рыжий): 3-е поражение за игру не привело к концовке/);
      expect(violation).toMatch(/_lose нужен переход \{defeats\(\) >= 3: -> ending_hero_leaves \| -> DONE\}$/);
    }
    // Те же случайные ходы: проигравшие прогоны обрываются на третьем поражении, но без концовки.
    expect(broken.runs.map((run) => run.defeats)).toEqual(naive.runs.map((run) => run.defeats));
    expect(broken.runs.every((run) => run.ending === null)).toBe(true);
    const verdict = judgeBalance(simulateCampaign(json, OPTIONS), [], broken, ORDER);
    expect(verdict.problems).toEqual(expect.arrayContaining([...broken.violations]));
  });
});

describe('модель баланса: порядок кампании', () => {
  it('«средний игрок» спорит с каждым по разу: слабые полемисты — за соседом по комнате, Сократ — последним', () => {
    const disputes = NATURAL_ORDER.flatMap((step) => (step.kind === 'dispute' ? [step.opponent] : []));
    expect([...disputes].sort()).toEqual([...PHILOSOPHER_IDS].sort());
    expect(disputes).toEqual([
      'seneca',
      'epikur',
      'ryzhiy',
      'diogen',
      'wittgenstein',
      'berkeley',
      'sartrakan',
      'nietzsche',
      'sokrat',
    ]);
  });
});

describe('модель баланса: вложенные точки выбора (заглушка nested.ink)', () => {
  it('во вложенной точке кнопки предъявления нет: ходы — реплики, игрок не застревает', () => {
    const order: readonly CampaignStep[] = [
      { kind: 'dispute', opponent: 'seneca' },
      { kind: 'dispute', opponent: 'ryzhiy' },
    ];
    const json = compileFixture('tests/fixtures/tools/nested.ink');
    const report = simulateCampaign(json, { order, revisit: false });
    // Тезис, затем продолжение во вложенной точке — два хода до победы.
    expect(report.disputes.map((record) => [record.opponent, record.outcome, record.defeats, record.moves])).toEqual([
      ['seneca', 'win', 0, 2],
      ['ryzhiy', 'win', 0, 2],
    ]);
    expect(report.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(simulateNaive(json, { order, revisit: false, runs: 5 }).violations).toEqual([]);
  });
});

describe('модель баланса: ориентиры', () => {
  const record = (opponent: PhilosopherId, logic: number, rhetoric: number): DisputeRecord => ({
    opponent,
    skillsBefore: { logic, rhetoric },
    req: [],
    attempts: 1,
    defeats: 0,
    moves: 1,
    outcome: 'win',
  });
  const report = (disputes: readonly DisputeRecord[], defeats = 0): BalanceReport => ({
    disputes,
    final: { skills: { logic: 60, rhetoric: 60 } },
    defeats,
    ending: null,
    issues: [],
    violations: [],
    farmable: [],
  });
  const naive = (defeated: readonly number[]): NaiveReport => ({
    seed: 1,
    runs: defeated.map((defeats) => ({ defeats, ending: defeats >= 3 ? 'hero_leaves' : null, disputes: 2 })),
    defeated: defeated.filter((defeats) => defeats >= 3).length,
    violations: [],
  });

  it('перед Рыжим ≥ 25, перед Диогеном и Беркли ≥ 35, перед Сартраканом ≥ 50, перед Сократом 60–90', () => {
    const checks = checkTargets(
      report([
        record('seneca', 15, 15),
        record('epikur', 20, 20),
        record('ryzhiy', 25, 20),
        record('diogen', 35, 35),
        record('wittgenstein', 10, 10),
        record('berkeley', 40, 30),
        record('sartrakan', 50, 55),
        record('nietzsche', 55, 55),
        record('sokrat', 95, 90),
      ]),
    );
    expect(checks.map((check) => [check.opponent, check.short, check.over])).toEqual([
      ['ryzhiy', ['rhetoric'], []],
      ['diogen', [], []],
      ['berkeley', ['rhetoric'], []],
      ['sartrakan', [], []],
      ['sokrat', [], ['logic']],
    ]);
  });

  it('в ориентире — ни одного нарушения', () => {
    const fine = report([record('seneca', 15, 15), record('ryzhiy', 25, 30)]);
    expect(judgeBalance(fine, checkTargets(fine), naive([3, 0, 1]), ORDER)).toEqual({ ok: true, problems: [] });
  });

  it('нарушения: параметр ниже ориентира, поражение «среднего игрока», «наивные» не проигрывают', () => {
    const bad = report([record('seneca', 15, 15), record('ryzhiy', 20, 25)], 1);
    const verdict = judgeBalance(bad, checkTargets(bad), naive([0, 1, 2]), ORDER);
    expect(verdict.ok).toBe(false);
    expect(verdict.problems).toEqual([
      expect.stringContaining('ниже 25 — Логика 20'),
      expect.stringContaining('проиграл 1 раз'),
      expect.stringContaining('проиграть невозможно'),
    ]);
  });

  it('все «наивные» проигрывают — допустимо; до диспута с ориентиром «средний игрок» не дошёл — нарушение', () => {
    const short = report([record('seneca', 15, 15)]);
    const verdict = judgeBalance(short, checkTargets(short), naive([3, 3]), ORDER);
    expect(verdict.problems).toEqual([expect.stringContaining('до этого диспута не дошёл')]);
  });
});

describe('баланс реальной кампании (npm run ink:balance)', () => {
  it('«средний игрок» проходит кампанию без поражений, параметры в ориентире, проиграть возможно', () => {
    const compiled = compileInk(DEFAULT_ENTRY);
    if (!compiled.ok) throw new Error(compiled.messages.map((message) => message.text).join('\n'));
    const report = simulateCampaign(compiled.json);
    const verdict = judgeBalance(report, checkTargets(report), simulateNaive(compiled.json));
    expect(verdict.problems).toEqual([]);
    expect(report.ending).toBe('all_gone');
  });
});
