import { describe, expect, it } from 'vitest';
import type { SkillId } from '../../src/data/skills';
import type { ChoiceView } from '../../src/narrative/InkRunner';
import { buildChoiceItems, choiceForHotkey } from '../../src/ui/model/choices';
import { composurePills, formatDelta, gaugeChange, gaugeFraction, scaleTicks } from '../../src/ui/model/gauges';
import { NOTICE_EVENTS, noticeFor } from '../../src/ui/model/notices';
import { allSkillsProgress, skillProgress } from '../../src/ui/model/skills';
import { pluralRu } from '../../src/ui/model/plural';
import { speakerView } from '../../src/ui/model/speaker';
import { VOICE_IDS } from '../../src/data/characters';

function choice(index: number, text: string, extra: Partial<ChoiceView> = {}): ChoiceView {
  return { index, path: `knot.0.t1.${index * 6 + 5}`, text, requirements: [], locked: false, present: null, issues: [], ...extra };
}

/** Сид 0 — порядок сценария: так модель проверяется без перемешивания (оно — в choiceOrder.test.ts). */
const SCRIPT_ORDER = 0;

const values = (map: Partial<Record<SkillId, number>>) => (skill: SkillId): number => map[skill] ?? 15;

describe('модель списка реплик', () => {
  const choices: ChoiceView[] = [
    choice(0, 'Свободная'),
    choice(1, 'Логичная', { requirements: [{ skill: 'logic', value: 40 }], locked: true }),
    choice(2, 'Тапок', { present: { kind: 'evidence', evidence: 'slipper' } }),
    choice(3, 'Красноречивая', { requirements: [{ skill: 'rhetoric', value: 25 }] }),
    choice(4, 'Что-то другое', { present: { kind: 'any' } }),
  ];

  it('реплики предъявления скрыты, видимые пронумерованы подряд, серые тоже', () => {
    const items = buildChoiceItems(choices, values({ rhetoric: 25 }), SCRIPT_ORDER);
    expect(items.map((item) => [item.hotkey, item.text, item.enabled])).toEqual([
      ['1', 'Свободная', true],
      ['2', 'Логичная', false],
      ['3', 'Красноречивая', true],
    ]);
  });

  it('требование параметра: пометка «[Логика 40]» и выполнено ли оно (значение не ниже порога)', () => {
    const items = buildChoiceItems(choices, values({ logic: 35, rhetoric: 25 }), SCRIPT_ORDER);
    expect(items[1]?.requirements).toEqual([{ skill: 'logic', value: 40, label: '[Логика 40]', met: false }]);
    expect(items[2]?.requirements).toEqual([{ skill: 'rhetoric', value: 25, label: '[Риторика 25]', met: true }]);
  });

  it('клавиша выбирает только доступную реплику и сохраняет индекс inkjs', () => {
    const items = buildChoiceItems(choices, values({ rhetoric: 25 }), SCRIPT_ORDER);
    expect(choiceForHotkey(items, '3')?.index).toBe(3);
    expect(choiceForHotkey(items, '2')).toBeNull();
    expect(choiceForHotkey(items, '7')).toBeNull();
    expect(choiceForHotkey(items, 'a')).toBeNull();
  });

  it('больше девяти реплик: десятая без клавиши', () => {
    const many = Array.from({ length: 10 }, (_, index) => choice(index, `Реплика ${index}`));
    const items = buildChoiceItems(many, values({}), SCRIPT_ORDER);
    expect(items[8]?.hotkey).toBe('9');
    expect(items[9]?.hotkey).toBeNull();
  });
});

describe('модель шкал', () => {
  it('изменение подписывается типографским минусом', () => {
    expect(formatDelta(-30)).toBe('−30');
    expect(formatDelta(5)).toBe('+5');
    expect(formatDelta(0)).toBe('0');
  });

  it('доля заполнения ограничена 0–1', () => {
    expect(gaugeFraction(70, 100)).toBe(0.7);
    expect(gaugeFraction(-5, 100)).toBe(0);
    expect(gaugeFraction(120, 100)).toBe(1);
    expect(gaugeFraction(3, 0)).toBe(0);
  });

  it('деления градусника: крупные с числом', () => {
    const ticks = scaleTicks(100, 10, 20);
    expect(ticks).toHaveLength(11);
    expect(ticks.filter((tick) => tick.major).map((tick) => tick.label)).toEqual(['0', '20', '40', '60', '80', '100']);
    expect(ticks[5]).toEqual({ value: 50, position: 0.5, major: false, label: null });
    expect(() => scaleTicks(100, 0, 20)).toThrow(RangeError);
  });

  it('таблетки Самообладания: целые и пустые ячейки', () => {
    expect(composurePills(2, 3)).toEqual(['full', 'full', 'empty']);
    expect(composurePills(0, 3)).toEqual(['empty', 'empty', 'empty']);
    expect(composurePills(9, 2)).toEqual(['full', 'full']);
  });

  it('изменение значения для анимации', () => {
    expect(gaugeChange(100, 70)).toEqual({ from: 100, to: 70, delta: -30 });
    expect(gaugeChange(5, 5)).toBeNull();
  });
});

describe('модель навыков', () => {
  it('значение и заполнение линейки 0–100', () => {
    expect(skillProgress('logic', 40)).toEqual({ skill: 'logic', name: 'Логика', value: 40, fraction: 0.4 });
    expect(skillProgress('rhetoric', 0).fraction).toBe(0);
    expect(skillProgress('rhetoric', 100).fraction).toBe(1);
  });

  it('оба параметра по порядку справочника', () => {
    expect(allSkillsProgress({ logic: 15, rhetoric: 60 }).map((item) => [item.name, item.value])).toEqual([
      ['Логика', 15],
      ['Риторика', 60],
    ]);
  });
});

describe('уведомления', () => {
  it('навык, улика, блокнот', () => {
    expect(noticeFor('skill:changed', { skill: 'logic', delta: 5, value: 20 })).toMatchObject({
      kind: 'skill',
      text: 'Логика +5',
      skill: 'logic',
    });
    // Снижение — с типографским минусом.
    expect(noticeFor('skill:changed', { skill: 'rhetoric', delta: -3, value: 12 })).toMatchObject({
      kind: 'skill',
      text: 'Риторика −3',
    });
    expect(noticeFor('evidence:given', { evidence: 'seneca_letters' })).toMatchObject({
      kind: 'evidence',
      title: 'Получена улика',
      text: '«Нравственные письма к Плинтусу»',
      evidence: 'seneca_letters',
    });
    expect(noticeFor('note:added', { note: 'seneca_won' })).toMatchObject({
      kind: 'note',
      title: 'Запись в блокноте',
      text: 'Приём: доведение до абсурда',
    });
  });

  it('список событий без повторов', () => {
    expect(new Set(NOTICE_EVENTS).size).toBe(NOTICE_EVENTS.length);
  });
});

describe('говорящий', () => {
  it('рассказчик без подписи и без тире', () => {
    expect(speakerView('narrator')).toMatchObject({ kind: 'narrator', name: null, speech: false });
  });

  it('жилец и таракан — прямая речь с именем', () => {
    expect(speakerView('hero')).toMatchObject({ name: 'Вы', speech: true });
    expect(speakerView('seneca')).toMatchObject({ kind: 'philosopher', name: 'Сенека Прусакович', speech: true });
  });

  it('голос навыка подписан навыком и несёт его id', () => {
    expect(speakerView('voice_logic')).toMatchObject({ kind: 'voice', name: 'Логика', skill: 'logic', speech: false });
    expect(speakerView('voice_rhetoric')).toMatchObject({ kind: 'voice', name: 'Риторика', skill: 'rhetoric' });
  });

  it('голоса — ровно у параметров из справочника', () => {
    expect(VOICE_IDS).toEqual(['voice_logic', 'voice_rhetoric']);
  });
});

describe('согласование с числом', () => {
  it.each([
    [1, 'философ'],
    [2, 'философа'],
    [4, 'философа'],
    [5, 'философов'],
    [11, 'философов'],
    [12, 'философов'],
    [21, 'философ'],
    [22, 'философа'],
    [0, 'философов'],
  ])('%i %s', (count, form) => {
    expect(pluralRu(count, 'философ', 'философа', 'философов')).toBe(form);
  });
});
