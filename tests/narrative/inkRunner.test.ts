import { describe, expect, it } from 'vitest';
import { InkRunner } from '../../src/narrative/InkRunner';
import type { SceneDriver, SceneStep } from '../../src/narrative/SceneDriver';
import { createStoryQueries } from '../../src/narrative/storyQueries';
import { GameStore } from '../../src/core/state';
import { advanceToChoices, choiceIndex, compileFixture, createHarness, lineText } from '../helpers';

const CONTRACT = 'tests/fixtures/contract/main.ink';
const ENGINE = 'tests/fixtures/engine.ink';
const NO_PRESENTED = 'tests/fixtures/no_presented.ink';

/** Сенека из фикстуры контракта: вход и проматывание до первой точки выбора. */
function senecaAtThesis1() {
  const harness = createHarness(compileFixture(CONTRACT));
  const step = advanceToChoices(harness.driver, harness.driver.start('seneca'));
  if (step.kind !== 'choices') throw new Error('Ожидалась точка выбора');
  return { ...harness, step };
}

/** Тексты строк до точки выбора или конца сцены и шаг, на котором они кончились. */
function linesUntilStop(driver: SceneDriver, step: SceneStep): { lines: string[]; stop: SceneStep } {
  const lines: string[] = [];
  let current = step;
  while (current.kind === 'line') {
    lines.push(current.line.text);
    current = driver.advance();
  }
  return { lines, stop: current };
}

describe('InkRunner: строки и теги', () => {
  it('выдаёт текст, говорящего и разобранные команды', () => {
    const { runner } = createHarness(compileFixture(CONTRACT));
    runner.enter('seneca');
    const first = runner.nextLine();
    expect(first).toMatchObject({
      text: 'Под раковиной сидит таракан в простыне.',
      speaker: 'narrator',
      commands: [{ kind: 'disputeStart', opponent: 'seneca' }],
      issues: [],
    });
    const second = runner.nextLine();
    expect(second?.speaker).toBe('seneca');
    expect(second?.commands).toEqual([
      { kind: 'speaker', speaker: 'seneca' },
      { kind: 'emotion', emotion: 'smug' },
    ]);
  });

  it('неизвестный тег пропускается с проблемой, остальные теги строки работают', () => {
    const { runner, issues } = createHarness(compileFixture(ENGINE));
    runner.enter('bad_tags');
    const line = runner.nextLine();
    expect(line?.speaker).toBe('seneca');
    expect(line?.issues).toMatchObject([{ severity: 'error', code: 'invalid_tag' }]);
    expect(line?.issues[0]?.message).toContain('«mood»');
    expect(runner.nextLine()?.text).toBe('Без магии.');
    expect(issues).toMatchObject([{ code: 'invalid_external_call' }]);
    expect(issues[0]?.message).toContain('skill()');
  });

  it('несуществующий узел — понятная ошибка', () => {
    const { runner } = createHarness(compileFixture(CONTRACT));
    expect(runner.hasKnot('seneca')).toBe(true);
    expect(() => runner.enter('nowhere')).toThrow('Узел «nowhere» не найден');
  });

  it('условие выбора сразу после # give видит выданную улику (внешние функции не lookahead-safe)', () => {
    const { driver } = createHarness(compileFixture(ENGINE));
    expect(lineText(driver.start('give_then_choice'))).toBe('Вы находите тапок.');
    const step = driver.advance();
    expect(step.kind === 'choices' && step.choices.map((choice) => choice.text)).toEqual(['Швырнуть тапок', 'Уйти']);
  });
});

describe('InkRunner: req', () => {
  it('реплика с req видна всегда; серая, пока значение параметра ниже порога', () => {
    const { runner, store } = senecaAtThesis1();
    const contradiction = () => runner.choices.find((choice) => choice.text === 'Указать на противоречие');
    expect(contradiction()).toMatchObject({ requirements: [{ skill: 'logic', value: 25 }], locked: true, present: null });
    store.changeSkill('logic', 5);
    expect(contradiction()?.locked).toBe(true);
    store.changeSkill('logic', 5);
    expect(store.skillValue('logic')).toBe(25);
    expect(contradiction()?.locked).toBe(false);
  });

  it('несколько req — нужны все', () => {
    const { driver, store, runner } = senecaAtThesis1();
    advanceToChoices(driver, driver.choose(choiceIndex(driver.step, 'Если безразлично, почему не уйти?')));
    const schopenhauer = () => runner.choices.find((choice) => choice.text === 'Сослаться на Шопенгауэра');
    store.changeSkill('rhetoric', 50);
    expect(schopenhauer()?.locked).toBe(true);
    store.changeSkill('logic', 10);
    expect(schopenhauer()?.locked).toBe(false);
  });

  it('серую реплику и реплику предъявления нельзя выбрать обычным выбором', () => {
    const { runner, step } = senecaAtThesis1();
    expect(() => runner.choose(choiceIndex(step, 'Указать на противоречие'))).toThrow(/недоступна/);
    const present = runner.choices.find((choice) => choice.present !== null);
    expect(() => runner.choose(present?.index ?? -1)).toThrow(/presentEvidence/);
  });

  it('порог req не кратный 5 — ошибка тега реплики; неверное требование реплику не запирает', () => {
    const { driver } = createHarness(compileFixture(ENGINE));
    const step = advanceToChoices(driver, driver.start('skill_tags'));
    if (step.kind !== 'choices') throw new Error('Ожидалась точка выбора');
    const clever = step.choices.find((choice) => choice.text === 'Сказать умное');
    expect(clever).toMatchObject({ requirements: [], locked: false });
    expect(clever?.issues).toMatchObject([{ severity: 'error', code: 'invalid_tag' }]);
    expect(clever?.issues[0]?.message).toContain('кратно 5');
  });
});

describe('InkRunner: present', () => {
  it('реплики предъявления скрыты из списка, кнопка доступна', () => {
    const { runner, step } = senecaAtThesis1();
    expect(step.canPresent).toBe(true);
    const presents = runner.choices.filter((choice) => choice.present !== null).map((choice) => choice.present);
    expect(presents).toEqual([{ kind: 'evidence', evidence: 'slipper' }, { kind: 'any' }]);
  });

  it('точное совпадение: present:<улика>', () => {
    const { runner, store } = senecaAtThesis1();
    store.giveEvidence('slipper');
    expect(runner.presentEvidence('slipper').match).toBe('exact');
    expect(runner.nextLine()?.text).toBe('Тапок — предпочитаемое безразличное.');
  });

  it('нет своей реплики — срабатывает present:*, туннель узнаёт улику по presented', () => {
    const { runner } = senecaAtThesis1();
    expect(runner.presentEvidence('house_register').match).toBe('fallback');
    expect(runner.nextLine()?.text).toBe('Вещь как вещь.');
  });

  it('улики нет в инвентаре — ошибка', () => {
    const { runner } = senecaAtThesis1();
    expect(() => runner.presentEvidence('hegel')).toThrow(/нет в инвентаре/);
  });
});

describe('InkRunner: переменная presented', () => {
  function atTable() {
    const harness = createHarness(compileFixture(ENGINE));
    advanceToChoices(harness.driver, harness.driver.start('presented_check'));
    return harness;
  }

  /** Что сейчас в presented — спросить у сюжета обычной репликой, вне ветки предъявления. */
  function askPresented(driver: SceneDriver): string {
    const { lines } = linesUntilStop(driver, driver.choose(choiceIndex(driver.step, 'Спросить, что предъявлено')));
    return lines.join(' | ');
  }

  it('до предъявления переменная пуста', () => {
    const { driver } = atTable();
    expect(askPresented(driver)).toBe('Предъявлено: «».');
  });

  it('present:* через туннель: ветка { presented == "slipper" } отработала, после выбора presented снова пуст', () => {
    const { driver, store, issues } = atTable();
    store.giveEvidence('slipper');
    const { lines, stop } = linesUntilStop(driver, driver.present('slipper'));
    expect(lines).toEqual(['Тапок узнан.']);
    expect(stop.kind).toBe('choices');
    expect(askPresented(driver)).toBe('Предъявлено: «».');
    expect(issues).toEqual([]);
  });

  it('улика без своей ветки уходит в else туннеля и видна в нём по id', () => {
    const { driver, store } = atTable();
    store.giveEvidence('crumbs');
    expect(linesUntilStop(driver, driver.present('crumbs')).lines).toEqual(['Неизвестная вещь: «crumbs».']);
    expect(askPresented(driver)).toBe('Предъявлено: «».');
  });

  it('точное совпадение present:<улика> тоже видит presented', () => {
    const { driver } = atTable();
    expect(linesUntilStop(driver, driver.present('house_register')).lines).toEqual([
      'Выписка, presented = «house_register».',
    ]);
    expect(askPresented(driver)).toBe('Предъявлено: «».');
  });

  it('шкала обнулилась в туннеле: движок уходит в узел исхода, там presented уже пуст', () => {
    const { driver, store } = createHarness(compileFixture(ENGINE));
    advanceToChoices(driver, driver.start('seneca'));
    store.giveEvidence('alarm_clock');
    const { lines, stop } = linesUntilStop(driver, driver.present('alarm_clock'));
    expect(lines).toEqual(['Будильник звонит.', 'Сенека уходит, presented = «».']);
    expect(stop.kind).toBe('done');
    expect(store.state.dispute).toBeNull();
  });

  it('сохранение посреди ветки предъявления: после восстановления ветка доигрывается с той же уликой', () => {
    const json = compileFixture(CONTRACT);
    const game = createHarness(json);
    const first = advanceToChoices(game.driver, game.driver.start('seneca'));
    advanceToChoices(game.driver, game.driver.choose(choiceIndex(first, 'Если безразлично, почему не уйти?')));
    game.store.giveEvidence('slipper');
    // На втором тезисе у тапка нет своей реплики: строка из туннеля, контрольная точка — до неё.
    expect(lineText(game.driver.present('slipper'))).toBe('У вас сорок третий. Я представлял сорок пятый.');
    const restored = createHarness(json);
    const step = restored.driver.restore(JSON.parse(JSON.stringify(game.driver.checkpoint)));
    expect(lineText(step)).toBe('У вас сорок третий. Я представлял сорок пятый.');
    expect(restored.store.state.dispute?.composure).toBe(2);
    expect(restored.driver.advance().kind).toBe('choices');
  });

  it('presented не объявлена: точное совпадение работает, present:* — понятная ошибка, выбор не сделан', () => {
    const { runner, store } = createHarness(compileFixture(NO_PRESENTED));
    runner.enter('intro');
    expect(runner.nextLine()?.text).toBe('Вы раскладываете улики на столе.');
    expect(runner.presentEvidence('house_register').match).toBe('exact');
    expect(runner.nextLine()?.text).toBe('Выписка как выписка.');
    expect(runner.nextLine()).toBeNull();
    store.giveEvidence('slipper');
    expect(() => runner.presentEvidence('slipper')).toThrow('не объявлена переменная «presented»');
    expect(runner.choices.map((choice) => choice.text)).toEqual([
      'Предъявить выписку',
      'Предъявить что-то другое',
      'Закончить',
    ]);
  });
});

describe('InkRunner: defeats()', () => {
  it('возвращает число поражений из хранилища', () => {
    const json = compileFixture(ENGINE);
    const fresh = createHarness(json);
    expect(linesUntilStop(fresh.driver, fresh.driver.start('defeats_check')).lines).toEqual([
      'Чашек выпито: 0.',
      'Чашки ещё есть.',
    ]);

    const { driver, store } = createHarness(json);
    for (const opponent of ['seneca', 'ryzhiy', 'diogen'] as const) {
      store.startDispute(opponent);
      store.resolveDispute('lose');
      store.endDispute();
    }
    expect(store.state.defeats).toBe(3);
    expect(linesUntilStop(driver, driver.start('defeats_check')).lines).toEqual([
      'Чашек выпито: 3.',
      'Чашек больше нет.',
    ]);
  });
});

describe('InkRunner: состояние Ink', () => {
  it('сохранение и восстановление позиции и счётчиков', () => {
    const json = compileFixture(CONTRACT);
    const { runner, driver, step } = senecaAtThesis1();
    const saved = runner.saveState();
    driver.choose(choiceIndex(step, 'Если безразлично, почему не уйти?'));

    const restored = new InkRunner(json, createStoryQueries(new GameStore()));
    restored.loadState(saved);
    expect(restored.choices.map((choice) => choice.text)).toEqual([
      'Если безразлично, почему не уйти?',
      'Указать на противоречие',
      'Нагрубить',
      'Предъявить тапок',
      'Предъявить что-то другое',
    ]);
    expect(restored.visitCount('seneca')).toBe(1);
    // Исходный сюжет ушёл дальше, восстановленный стоит в сохранённой точке.
    expect(runner.choices).toEqual([]);
  });

  it('счётчики посещений растут с каждым enter и переживают сохранение', () => {
    const json = compileFixture(ENGINE);
    const { runner } = createHarness(json);
    runner.enter('look_kitchen_fridge');
    expect(runner.nextLine()?.text).toBe('Холодильник гудит.');
    runner.enter('look_kitchen_fridge');
    expect(runner.nextLine()?.text).toBe('Холодильник всё тот же.');
    expect(runner.visitCount('look_kitchen_fridge')).toBe(2);

    const restored = new InkRunner(json, createStoryQueries(new GameStore()));
    restored.loadState(runner.saveState());
    restored.enter('look_kitchen_fridge');
    expect(restored.nextLine()?.text).toBe('Холодильник всё тот же.');
    expect(restored.visitCount('look_kitchen_fridge')).toBe(3);
  });

  it('повторный вход в диспут обыгрывается счётчиком {seneca > 1: …}; reset счётчики обнуляет', () => {
    const { runner } = createHarness(compileFixture(CONTRACT));
    runner.enter('seneca');
    expect(runner.nextLine()?.text).toBe('Под раковиной сидит таракан в простыне.');
    runner.enter('seneca');
    expect(runner.nextLine()?.text).toBe('Опять вы.');
    runner.reset();
    expect(runner.visitCount('seneca')).toBe(0);
    runner.enter('seneca');
    expect(runner.nextLine()?.text).toBe('Под раковиной сидит таракан в простыне.');
  });
});

describe('ink/main.ink', () => {
  it('объявляет внешние функции так, что движок их привязывает, и проигрывает intro', () => {
    // seneca.ink подменяется пустым, чтобы тест не зависел от сценария в работе.
    const json = compileFixture('ink/main.ink', { overrides: { 'ink/seneca.ink': '' } });
    const { driver, issues } = createHarness(json);
    let step = driver.start('intro');
    const lines: string[] = [];
    while (step.kind === 'line') {
      lines.push(step.line.text);
      step = driver.advance();
    }
    expect(step.kind).toBe('done');
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(issues).toEqual([]);
  });
});
