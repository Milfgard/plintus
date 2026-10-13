import { describe, expect, it } from 'vitest';
import { DEFAULT_CATALOG } from '../../src/data/catalog';
import { hotspotKnots } from '../../src/data/rooms';
import { checkStory, countErrors, type CheckOptions, type CheckOutcome } from '../../tools/ink/check';
import { compileInk } from '../../tools/ink/compile';
import { DEFAULT_ENTRY } from '../../tools/ink/paths';
import { staticCheck } from '../../tools/ink/staticCheck';
import { DEFAULT_WALK_OPTIONS, walkStory } from '../../tools/ink/walker';
import { catalog } from '../fixtures/catalog';
import { lineOf } from '../helpers';

const RUNS = 60;

function check(entry: string, overrides: Partial<CheckOptions> = {}): Extract<CheckOutcome, { stage: 'complete' }> {
  const outcome = checkStory(entry, { catalog, hotspotKnots: [], runs: RUNS, seed: 1, ...overrides });
  if (outcome.stage !== 'complete') {
    throw new Error(outcome.compile.messages.map((message) => message.text).join('\n'));
  }
  return outcome;
}

function staticErrors(outcome: Extract<CheckOutcome, { stage: 'complete' }>) {
  return outcome.static.findings
    .filter((finding) => finding.severity === 'error')
    .map((finding) => ({ line: finding.location?.line ?? null, message: finding.message }));
}

describe('компиляция', () => {
  it('ошибка во включённом файле — с файлом и строкой', () => {
    const result = compileInk('tests/fixtures/contract/main.ink', {
      overrides: { 'tests/fixtures/contract/rooms.ink': '=== look_kitchen_x ===\n{ oops\n-> DONE\n' },
    });
    expect(result.ok).toBe(false);
    expect(result.messages).toContainEqual(
      expect.objectContaining({ severity: 'error', file: 'tests/fixtures/contract/rooms.ink', line: 2 }),
    );
  });

  it('отсутствующий INCLUDE — ошибка с именем файла', () => {
    const result = compileInk('tests/fixtures/contract/main.ink', {
      overrides: { 'tests/fixtures/contract/main.ink': 'INCLUDE nope.ink\n=== intro ===\nТекст.\n-> DONE\n' },
    });
    expect(result.ok).toBe(false);
    expect(result.messages[0]).toMatchObject({ file: 'tests/fixtures/contract/main.ink', line: 1 });
    expect(result.messages[0]?.text).toContain('tests/fixtures/contract/nope.ink');
  });
});

describe('проверка сценария: фикстура контракта', () => {
  it('корректный сюжет проходит без ошибок и предупреждений', () => {
    const outcome = check('tests/fixtures/contract/main.ink');
    expect(countErrors(outcome)).toBe(0);
    expect(outcome.static.findings).toEqual([]);
    expect(outcome.walk.findings).toEqual([]);
    expect(outcome.static.facts.entryKnots).toEqual([
      'ending_all_gone',
      'ending_coexist',
      'ending_hero_leaves',
      'intro',
      'look_bathroom_sink',
      'look_kitchen_fridge',
      'look_kitchen_table',
      'seneca',
    ]);
    const seneca = outcome.walk.stats.find((stat) => stat.entry === 'seneca');
    expect(seneca?.wins).toBeGreaterThan(0);
  });

  it('обходчик детерминирован: один seed — один отчёт', () => {
    const a = check('tests/fixtures/contract/main.ink');
    const b = check('tests/fixtures/contract/main.ink');
    expect(a.walk).toEqual(b.walk);
  });

  it('без записи блокнота в справочнике note — ошибка', () => {
    const outcome = check('tests/fixtures/contract/main.ink', { catalog: DEFAULT_CATALOG });
    expect(staticErrors(outcome)).toEqual([
      expect.objectContaining({ message: expect.stringContaining('«fixture_note»') }),
    ]);
  });

  it('хотспот на несуществующий узел — ошибка', () => {
    const outcome = check('tests/fixtures/contract/main.ink', {
      hotspotKnots: [
        { hotspot: 'kitchen.sink', knot: 'look_kitchen_sink' },
        { hotspot: 'kitchen.sink', knot: 'seneca' },
      ],
    });
    expect(staticErrors(outcome)).toEqual([
      { line: null, message: 'Хотспот kitchen.sink ссылается на узел look_kitchen_sink, которого нет в сюжете' },
    ]);
  });

  it('улики, которые выдаёт узел, известны по узлам', () => {
    const { givenEvidence } = check('tests/fixtures/contract/main.ink').static.facts;
    expect(givenEvidence.get('look_kitchen_table')).toEqual(['slipper']);
    expect(givenEvidence.get('look_kitchen_fridge')).toEqual(['crumbs']);
    expect(givenEvidence.get('seneca_win')).toEqual(['seneca_letters']);
    expect(givenEvidence.has('intro')).toBe(false);
  });
});

describe('обходчик: согласованное случайное состояние', () => {
  const entry = 'tests/fixtures/contract/main.ink';

  it('улики узла осмотра при его первом посещении у игрока нет — ложного «уже в инвентаре» не бывает', () => {
    const outcome = check(entry);
    expect(outcome.walk.findings.filter((finding) => finding.code === 'evidence_duplicate')).toEqual([]);
  });

  it('без согласования случайный инвентарь даёт ложное предупреждение', () => {
    const compiled = compileInk(entry);
    if (!compiled.ok) throw new Error('Фикстура не скомпилировалась');
    const report = walkStory(compiled.json, ['look_kitchen_table'], {
      ...DEFAULT_WALK_OPTIONS,
      runs: RUNS,
      catalog,
      flags: [],
      givenEvidence: new Map(),
    });
    expect(report.findings).toContainEqual(expect.objectContaining({ code: 'evidence_duplicate', entry: 'look_kitchen_table' }));
  });
});

describe('проверка сценария: сюжет игры', () => {
  // Сюжет проверяется лениво: пока тесты пропущены, он не компилируется и не обходится.
  let cached: CheckOutcome | null = null;
  const outcome = (): CheckOutcome =>
    (cached ??= checkStory(DEFAULT_ENTRY, { catalog: DEFAULT_CATALOG, hotspotKnots: hotspotKnots(), runs: RUNS, seed: 1 }));

  it('компилируется, у каждого хотспота из rooms.ts есть его узлы, ошибок и предупреждений нет', () => {
    const result = outcome();
    if (result.stage !== 'complete') throw new Error(result.compile.messages.map((message) => message.text).join('\n'));
    expect(result.static.findings).toEqual([]);
    expect(result.walk.findings).toEqual([]);
    expect(countErrors(result)).toBe(0);
  });

  it('узлы осмотра всех хотспотов проходит обходчик', () => {
    const result = outcome();
    if (result.stage !== 'complete') throw new Error('Сюжет не скомпилировался');
    const walked = new Set(result.walk.stats.map((stat) => stat.entry));
    for (const { knot } of hotspotKnots()) expect(walked.has(knot), knot).toBe(true);
  });
});

describe('проверка сценария: сломанные теги', () => {
  const file = 'tests/fixtures/broken/tags.ink';
  const outcome = check(file);
  const errors = staticErrors(outcome);
  const at = (marker: string) => lineOf(file, marker);

  it.each([
    ['Неизвестный ключ.', 'Неизвестный тег «mood»'],
    ['Неверное число аргументов.', 'Тег «xp» ожидает 2 аргумента'],
    ['Неизвестная улика.', 'Неизвестная улика «sock»'],
    ['Тег реплики на строке.', 'пишется внутри квадратных скобок'],
    ['Тег строки в скобках', 'внутри квадратных скобок выбора не применится'],
    ['Тег реплики до скобок', 'стоит до квадратных скобок'],
    ['Сочетание present и req', 'present нельзя сочетать с req'],
    ['Одноразовый запасной вариант', 'present:* должна быть через «+»'],
    ['Реплика {has', 'Внешняя функция has() в тексте реплики'],
    ['Неизвестный навык в условии', 'skill("magic"): неизвестный параметр'],
    ['-> END', '-> END не используется'],
  ])('строка «%s»: %s', (marker, message) => {
    expect(errors).toContainEqual({ line: at(marker), message: expect.stringContaining(message) });
  });

  it('других ошибок нет', () => {
    expect(errors).toHaveLength(11);
  });

  it('исключение inkjs при исполнении попадает в отчёт обходчика', () => {
    expect(outcome.walk.findings).toContainEqual(
      expect.objectContaining({ code: 'exception', message: expect.stringContaining('External function has') }),
    );
  });
});

describe('проверка сценария: сломанные диспуты', () => {
  const file = 'tests/fixtures/broken/disputes.ink';
  const outcome = check(file);
  const walkCodes = (entry: string) =>
    outcome.walk.findings.filter((finding) => finding.entry === entry).map((finding) => finding.code);

  it('статически: нет узла исхода, нет явного -> _win, нет present:* в точке выбора, «*» у present:*', () => {
    expect(staticErrors(outcome)).toEqual([
      { line: lineOf(file, '=== diogen ==='), message: 'Для диспута «diogen» нет узла diogen_lose' },
      {
        line: lineOf(file, '=== diogen ==='),
        message: 'Диспут «diogen»: последний тезис должен заканчиваться явным -> diogen_win',
      },
      {
        line: lineOf(file, 'Возразить по-научному'),
        message: expect.stringContaining('Диспут «berkeley», berkeley: в точке выбора нет реплики # present:* (present_missing)'),
      },
      {
        line: lineOf(file, '* [Предъявить что-то # present:*]'),
        message: expect.stringContaining('present:* должна быть через «+»'),
      },
    ]);
    expect(outcome.static.findings).toContainEqual(
      expect.objectContaining({
        severity: 'warning',
        location: expect.objectContaining({ line: lineOf(file, 'Сослаться на Маркса') }),
        message: expect.stringContaining('Продвигающая реплика «Сослаться на Маркса»'),
      }),
    );
  });

  it('(а) точка выбора без свободной реплики и (б) present:<улика> без present:*', () => {
    expect(walkCodes('berkeley')).toEqual(expect.arrayContaining(['no_free_choice', 'present_without_fallback', 'stuck']));
  });

  it('(в) -> DONE внутри диспута без dispute:end', () => {
    expect(walkCodes('sartrakan')).toEqual(['dispute_not_ended']);
  });

  it('(г) зацикливание без изменения шкал', () => {
    expect(walkCodes('diogen')).toEqual(['stall']);
  });

  it('первая строка узла диспута должна начинать диспут', () => {
    expect(walkCodes('sokrat')).toEqual(['dispute_start_missing']);
  });

  it('одноразовый present:* исчезает к возврату в точку выбора: остаётся present:<улика> без запасного', () => {
    expect(walkCodes('ryzhiy')).toContain('present_without_fallback');
  });
});

describe('проверка сценария: вложенные точки выбора', () => {
  const file = 'tests/fixtures/tools/nested.ink';
  const outcome = check(file);

  it('present:* обязателен только в точке выбора тезиса: реплики-продолжения (+ + / * *) освобождены', () => {
    expect(staticErrors(outcome)).toEqual([
      {
        line: lineOf(file, '+ [Спросить про взносы]'),
        message: expect.stringContaining('Диспут «ryzhiy», ryzhiy: в точке выбора нет реплики # present:* (present_missing)'),
      },
    ]);
  });

  it('во вложенной точке кнопки предъявления нет: обходчик ходит репликами, тупиков и ошибок нет', () => {
    expect(outcome.walk.findings).toEqual([]);
    for (const entry of ['seneca', 'ryzhiy']) {
      expect(outcome.walk.stats.find((stat) => stat.entry === entry)?.wins, entry).toBeGreaterThan(0);
    }
  });
});

describe('проверка сценария: повторная попытка диспута', () => {
  it('одноразовая свободная реплика пропадает к повторной попытке после поражения', () => {
    const outcome = check('tests/fixtures/broken/retry.ink');
    const finding = outcome.walk.findings.find((candidate) => candidate.code === 'no_free_choice');
    expect(finding?.entry).toBe('seneca');
    expect(finding?.example.trail.some((step) => step.includes('повторный вход в seneca'))).toBe(true);
    expect(outcome.static.findings.filter((candidate) => candidate.severity === 'error')).toEqual([]);
  });
});

describe('проверка сценария: переменная presented', () => {
  it('литералы в сравнениях с presented сверяются со справочником улик, присваивать presented нельзя', () => {
    const file = 'tests/fixtures/tools/presented.ink';
    expect(staticErrors(check(file))).toEqual([
      { line: lineOf(file, '~ presented = "slipper"'), message: expect.stringContaining('заполняет движок') },
      {
        line: lineOf(file, 'presented == "sock"'),
        message: expect.stringContaining('Неизвестная улика в сравнении с presented: «sock»'),
      },
      { line: lineOf(file, '"boot" != presented'), message: expect.stringContaining('presented: «boot»') },
      { line: lineOf(file, '"lamp"'), message: expect.stringContaining('presented: «lamp»') },
    ]);
  });

  it('present:* без VAR presented — ошибка: ветке не по чему узнать улику', () => {
    const entry = 'tests/fixtures/tools/inline.ink';
    const source = [
      'INCLUDE ../externals.ink',
      '=== intro ===',
      'Улики на столе.',
      '- (top)',
      '+ [Закончить]',
      '    -> DONE',
      '+ [Предъявить что-то # present:*]',
      '    -> top',
      '',
    ].join('\n');
    const compiled = compileInk(entry, { overrides: { [entry]: source } });
    if (!compiled.ok) throw new Error(compiled.messages.map((message) => message.text).join('\n'));
    const { findings } = staticCheck(compiled.parsed, { catalog, hotspotKnots: [], resolveFile: compiled.resolveFile });
    expect(findings.filter((finding) => finding.severity === 'error')).toEqual([
      { severity: 'error', location: { file: entry, line: 7 }, message: expect.stringContaining('VAR presented = ""') },
    ]);
  });
});

describe('обходчик: пробы улик', () => {
  it('каждая улика инвентаря пробуется отдельно: ветки туннеля различаются по presented', () => {
    // Один проход: случайный игрок почти наверняка сразу побеждает, ошибки веток находят пробы.
    const outcome = check('tests/fixtures/tools/probes.ink', { runs: 1 });
    const duplicates = outcome.walk.findings.filter(
      (finding) => finding.entry === 'seneca' && finding.code === 'evidence_duplicate',
    );
    expect(duplicates.map((finding) => finding.message)).toEqual(
      expect.arrayContaining([expect.stringContaining('give:house_register'), expect.stringContaining('give:slipper')]),
    );
    for (const finding of duplicates) {
      expect(finding.example.trail).toContainEqual(expect.stringContaining('проба: предъявлена улика'));
    }
  });

  it('пробы не попадают в статистику побед и поражений', () => {
    const outcome = check('tests/fixtures/tools/probes.ink', { runs: 5 });
    const seneca = outcome.walk.stats.find((stat) => stat.entry === 'seneca');
    expect(seneca).toMatchObject({ runs: 5, wins: 5, losses: 0 });
  });
});

describe('обходчик: поражения и «чашки чая»', () => {
  const outcome = check('tests/fixtures/tools/defeats.ink');
  const walkCodes = (entry: string) =>
    outcome.walk.findings.filter((finding) => finding.entry === entry).map((finding) => finding.code);

  it('третье поражение уводит в концовку hero_leaves — это не ошибка и не тупик', () => {
    expect(outcome.static.findings).toEqual([]);
    expect(walkCodes('seneca')).toEqual([]);
    const seneca = outcome.walk.stats.find((stat) => stat.entry === 'seneca');
    expect(seneca?.losses).toBeGreaterThan(0);
    expect(seneca?.endings).toBeGreaterThan(0);
  });

  it('третье поражение без перехода в концовку — ошибка', () => {
    expect(walkCodes('ryzhiy')).toEqual(['defeat_without_ending']);
  });
});
