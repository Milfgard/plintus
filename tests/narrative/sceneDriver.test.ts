import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../src/core/state';
import type { SceneStep } from '../../src/narrative/SceneDriver';
import { advanceToChoices, choiceIndex, compileFixture, createHarness, lineText } from '../helpers';

const ENGINE = 'tests/fixtures/engine.ink';
const CONTRACT = 'tests/fixtures/contract/main.ink';

function ryzhiyChoice(text: string) {
  const harness = createHarness(compileFixture(ENGINE));
  const { driver } = harness;
  const choices = advanceToChoices(driver, driver.start('ryzhiy'));
  return { ...harness, step: driver.choose(choiceIndex(choices, text)) };
}

function playToEnd(advance: () => SceneStep, step: SceneStep): string[] {
  const lines: string[] = [];
  let current = step;
  while (current.kind === 'line') {
    lines.push(current.line.text);
    current = advance();
  }
  expect(current.kind).toBe('done');
  return lines;
}

describe('SceneDriver: событие выбора', () => {
  it('реплика и предъявление улики рассылают choice:made до ответа сюжета', () => {
    const { driver, emitted } = createHarness(compileFixture(CONTRACT));
    advanceToChoices(driver, driver.start('seneca'));
    emitted.length = 0;
    driver.present('house_register');
    expect(emitted[0]).toEqual({ type: 'choice:made', payload: { evidence: 'house_register' } });

    const step = advanceToChoices(driver);
    if (step.kind !== 'choices') throw new Error('Ожидалась точка выбора');
    const free = step.choices.find((choice) => choice.present === null && !choice.locked);
    if (free === undefined) throw new Error('Нет свободной реплики');
    emitted.length = 0;
    driver.choose(free.index);
    expect(emitted[0]).toEqual({ type: 'choice:made', payload: { evidence: null } });
  });
});

describe('SceneDriver: переходы диспута', () => {
  it('Убеждённость ≤ 0 → после «дальше» движок уходит в <id>_win, остаток тезиса не показывается', () => {
    const { driver, store, emitted, step } = ryzhiyChoice('Сокрушить');
    expect(lineText(step)).toBe('Удар.');
    expect(store.state.dispute).toMatchObject({ conviction: 0, outcome: null });
    const next = driver.advance();
    expect(lineText(next)).toBe('Рыжий уходит.');
    expect(store.state.dispute?.outcome).toBe('win');
    expect(playToEnd(() => driver.advance(), next)).toEqual(['Рыжий уходит.', 'Партбилет остаётся на плите.']);
    expect(store.state.dispute).toBeNull();
    expect(store.state.inventory).toContain('party_card');
    expect(store.state.flags).toContain('ryzhiy_gone');
    expect(emitted.filter((event) => event.type.startsWith('dispute:'))).toEqual([
      { type: 'dispute:started', payload: { opponent: 'ryzhiy' } },
      { type: 'dispute:resolved', payload: { opponent: 'ryzhiy', outcome: 'win' } },
      { type: 'dispute:ended', payload: { opponent: 'ryzhiy', outcome: 'win' } },
    ]);
  });

  it('Самообладание ≤ 0 → <id>_lose', () => {
    const { driver, store, emitted, step } = ryzhiyChoice('Промахнуться');
    expect(lineText(step)).toBe('Промах.');
    expect(lineText(driver.advance())).toBe('Рыжий торжествует.');
    // Единственная строка узла поражения закрывает диспут сразу.
    expect(store.state.dispute).toBeNull();
    expect(emitted.filter((event) => event.type === 'dispute:resolved' || event.type === 'dispute:ended')).toEqual([
      { type: 'dispute:resolved', payload: { opponent: 'ryzhiy', outcome: 'lose' } },
      { type: 'dispute:ended', payload: { opponent: 'ryzhiy', outcome: 'lose' } },
    ]);
  });

  it('обе шкалы обнулились одновременно — побеждает игрок', () => {
    const { driver, store } = ryzhiyChoice('Обоюдный нокаут');
    expect(lineText(driver.advance())).toBe('Рыжий уходит.');
    expect(store.state.dispute?.outcome).toBe('win');
  });

  it('Ink сам переходит в <id>_win: исход фиксируется один раз, без повторного перехода', () => {
    const { driver, store, emitted, step } = ryzhiyChoice('Довести тезисы до конца');
    expect(lineText(step)).toBe('Тезисы кончились.');
    const lines = playToEnd(() => driver.advance(), driver.advance());
    expect(lines).toEqual(['Рыжий уходит.', 'Партбилет остаётся на плите.']);
    expect(emitted.filter((event) => event.type === 'dispute:resolved')).toEqual([
      { type: 'dispute:resolved', payload: { opponent: 'ryzhiy', outcome: 'win' } },
    ]);
    expect(store.state.dispute).toBeNull();
  });

  it('поражение засчитывается до входа в <id>_lose: узел исхода видит новое число в defeats()', () => {
    const json = compileFixture(CONTRACT);
    // Первое поражение: «Нагрубить» (−2) и предъявление не той улики (−1) обнуляют Самообладание.
    const lose = (harness: ReturnType<typeof createHarness>): string[] => {
      const { driver } = harness;
      const start = advanceToChoices(driver, driver.start('seneca'));
      const rude = advanceToChoices(driver, driver.choose(choiceIndex(start, 'Нагрубить')));
      if (rude.kind !== 'choices') throw new Error('Ожидалась точка выбора');
      return playToEnd(() => driver.advance(), driver.present('house_register'));
    };

    const first = createHarness(json);
    expect(lose(first)).toEqual(['Вещь как вещь.', 'Вы теряете нить.', 'Запишем, на чём вы споткнулись.']);
    expect(first.store.state).toMatchObject({ defeats: 1, ending: null, dispute: null });
    expect(first.store.state.skills.logic).toBe(10);

    // Третье поражение: _lose уходит в концовку hero_leaves.
    const third = createHarness(json, { ...createInitialState(), defeats: 2 });
    expect(lose(third)).toEqual([
      'Вещь как вещь.',
      'Вы теряете нить.',
      'Запишем, на чём вы споткнулись.',
      'Вы собираете чемодан.',
    ]);
    expect(third.store.state).toMatchObject({ defeats: 3, ending: 'hero_leaves' });
  });

  it('-> DONE внутри диспута без dispute:end — ошибка сценария, диспут закрывается', () => {
    const { driver, store, issues, step } = ryzhiyChoice('Уйти не попрощавшись');
    expect(step.kind).toBe('done');
    expect(issues).toMatchObject([{ severity: 'error', code: 'dispute_not_ended' }]);
    expect(store.state.dispute).toBeNull();
    expect(driver.step.kind).toBe('done');
  });
});

describe('SceneDriver: ход сцены', () => {
  it('строка только из тегов применяется без показа', () => {
    const { driver, store } = createHarness(compileFixture(ENGINE));
    expect(lineText(driver.start('tag_only'))).toBe('Строка с текстом.');
    expect(store.state.flags).toEqual([]);
    expect(driver.advance().kind).toBe('done');
    expect(store.state.flags).toEqual(['tail_flag']);
  });

  it('действие не по шагу — ошибка; новая сцена только после окончания текущей', () => {
    const { driver } = createHarness(compileFixture(CONTRACT));
    driver.start('seneca');
    expect(() => driver.choose(0)).toThrow(/ожидался шаг «choices»/);
    expect(() => driver.start('intro')).toThrow(/ещё не закончена/);
  });

  it('точка выбора проверяется по правилам контракта', () => {
    const { driver, issues } = createHarness(compileFixture(CONTRACT));
    advanceToChoices(driver, driver.start('seneca'));
    expect(issues).toEqual([]);
  });
});

describe('SceneDriver: кнопка «Предъявить улику»', () => {
  it('в диспуте — только в точке выбора с репликами предъявления; без них кнопки нет, ошибки рантайма тоже', () => {
    const { driver, issues } = createHarness(compileFixture(ENGINE));
    const step = advanceToChoices(driver, driver.start('dispute_no_fallback'));
    expect(step).toMatchObject({ kind: 'choices', canPresent: false });
    expect(issues).toEqual([]);

    const seneca = createHarness(compileFixture(ENGINE));
    expect(advanceToChoices(seneca.driver, seneca.driver.start('seneca'))).toMatchObject({ kind: 'choices', canPresent: true });
  });

  it('вне диспута — только если есть реплики предъявления, и тогда без ошибок', () => {
    const plain = createHarness(compileFixture(ENGINE));
    expect(advanceToChoices(plain.driver, plain.driver.start('give_then_choice'))).toMatchObject({ canPresent: false });
    const table = createHarness(compileFixture(ENGINE));
    expect(advanceToChoices(table.driver, table.driver.start('presented_check'))).toMatchObject({ canPresent: true });
    expect([...plain.issues, ...table.issues]).toEqual([]);
  });
});

describe('SceneDriver: параметры', () => {
  it('отрицательный xp снижает параметр; на нуле параметр не меняется и события нет', () => {
    const { driver, store, emitted } = createHarness(compileFixture(ENGINE));
    playToEnd(() => driver.advance(), driver.start('skill_floor'));
    expect(store.state.skills.logic).toBe(0);
    expect(emitted.filter((event) => event.type === 'skill:changed')).toEqual([
      { type: 'skill:changed', payload: { skill: 'logic', delta: -15, value: 0 } },
    ]);
  });
});

describe('SceneDriver: выбор реплики — сразу ответ сюжета', () => {
  function atChoices() {
    const harness = createHarness(compileFixture(ENGINE));
    const step = advanceToChoices(harness.driver, harness.driver.start('choice_answer'));
    return { ...harness, step };
  }

  it('первая строка ответа показана сразу, её теги применены; контрольная точка — до них', () => {
    const { driver, store, step } = atChoices();
    const answer = driver.choose(choiceIndex(step, 'Спросить про взносы'));
    expect(answer).toMatchObject({ kind: 'line', line: { speaker: 'ryzhiy', text: 'Взносы — дело добровольное.' } });
    expect(store.state.dispute?.conviction).toBe(90);
    // Сохранение на этой строке вернёт к ней же: состояние до её тегов.
    expect(driver.checkpoint.dispute?.conviction).toBe(100);
    expect(driver.advance().kind).toBe('choices');
  });

  it('слова жильца, написанные сценарием, — обычная строка ответа', () => {
    const { driver, store, step } = atChoices();
    const shown = driver.choose(choiceIndex(step, 'Договорить самому'));
    expect(shown).toMatchObject({ kind: 'line', line: { speaker: 'hero', text: 'И плиту я оплачиваю сам.' } });
    expect(lineText(driver.advance())).toBe('Рыжий морщится.');
    expect(store.state.dispute?.conviction).toBe(90);
  });

  it('у ответа нет строк — сразу снова точка выбора', () => {
    const { driver, step } = atChoices();
    expect(driver.choose(choiceIndex(step, 'Промолчать')).kind).toBe('choices');
  });

  it('восстановление из контрольной точки на первой строке ответа показывает её и применяет заново', () => {
    const json = compileFixture(ENGINE);
    const game = createHarness(json);
    const choices = advanceToChoices(game.driver, game.driver.start('choice_answer'));
    game.driver.choose(choiceIndex(choices, 'Спросить про взносы'));
    const restored = createHarness(json);
    const first = restored.driver.restore(JSON.parse(JSON.stringify(game.driver.checkpoint)));
    expect(lineText(first)).toBe('Взносы — дело добровольное.');
    expect(restored.store.state.dispute?.conviction).toBe(90);
  });
});

describe('SceneDriver: вложенная точка выбора (реплики-продолжения)', () => {
  it('кнопки предъявления нет и ошибки нет; выбор работает, ответ — сразу после выбора', () => {
    const { driver, store, issues } = createHarness(compileFixture(ENGINE));
    const thesis = advanceToChoices(driver, driver.start('nested_choices'));
    expect(thesis).toMatchObject({ kind: 'choices', canPresent: true });

    expect(lineText(driver.choose(choiceIndex(thesis, 'Везде — значит, и на лестничной клетке.')))).toBe(
      'На лестничной клетке дует.',
    );

    const nested = driver.advance();
    expect(nested).toMatchObject({ kind: 'choices', canPresent: false });
    if (nested.kind !== 'choices') throw new Error('Ожидалась вложенная точка выбора');
    expect(nested.choices.map((choice) => [choice.text, choice.present])).toEqual([
      ['Вам безразлично.', null],
      ['Там правда дует. Возьмите простыню.', null],
    ]);
    expect(() => driver.present('house_register')).toThrow(/нет реплики present/);

    expect(store.state.dispute?.conviction).toBe(100);
    expect(driver.choose(choiceIndex(nested, 'Вам безразлично.'))).toMatchObject({
      kind: 'line',
      line: { speaker: 'seneca', text: 'Мне безразлично.' },
    });
    expect(store.state.dispute?.conviction).toBe(60);

    // Ветка вернулась в точку тезиса: кнопка снова есть.
    expect(advanceToChoices(driver)).toMatchObject({ kind: 'choices', canPresent: true });
    expect(issues).toEqual([]);
  });
});

describe('SceneDriver: контрольная точка', () => {
  it('хранит состояние до тегов текущей строки; после восстановления строка показывается и применяется заново', () => {
    const json = compileFixture(CONTRACT);
    const game = createHarness(json);
    const choices = advanceToChoices(game.driver, game.driver.start('seneca'));
    const step = game.driver.choose(choiceIndex(choices, 'Если безразлично, почему не уйти?'));
    expect(lineText(step)).toBe('Переезд тоже безразличен.');
    expect(game.store.state.dispute?.conviction).toBe(70);
    const checkpoint = game.driver.checkpoint;
    expect(checkpoint.dispute?.conviction).toBe(100);
    expect(checkpoint.ink).not.toBeNull();

    const restored = createHarness(json);
    const first = restored.driver.restore(JSON.parse(JSON.stringify(checkpoint)));
    expect(lineText(first)).toBe('Переезд тоже безразличен.');
    expect(restored.store.state.dispute).toMatchObject({ conviction: 70, emotion: 'shaken' });
    expect(restored.driver.scene).toBe('seneca');
    expect(lineText(restored.driver.advance())).toBe('Мудрец везде дома.');
  });

  it('после конца сцены контрольная точка — итоговое состояние', () => {
    const { driver } = createHarness(compileFixture(ENGINE));
    playToEnd(() => driver.advance(), driver.start('tag_only'));
    expect(driver.checkpoint.flags).toEqual(['tail_flag']);
  });

  it('между сценами контрольная точка идёт за состоянием: переход в комнату попадает в сохранение', () => {
    const { driver, store } = createHarness(compileFixture(ENGINE));
    playToEnd(() => driver.advance(), driver.start('tag_only'));
    store.setLocation('bathroom');
    expect(driver.checkpoint.location).toBe('bathroom');
  });
});
