import { describe, expect, it } from 'vitest';
import { randomShuffleSeed, seededHash, seededOrder, SHUFFLE_SEED_MAX } from '../../src/core/shuffle';
import { createInitialState } from '../../src/core/state';
import { PHILOSOPHER_IDS } from '../../src/data/characters';
import { listedChoices } from '../../src/narrative/choicePoint';
import type { ChoiceView } from '../../src/narrative/InkRunner';
import { buildChoiceItems, orderChoices } from '../../src/ui/model/choices';
import { DEFAULT_ENTRY } from '../../tools/ink/paths';
import { advanceToChoices, compileFixture, createHarness } from '../helpers';

/** Видимые реплики точки выбора (без реплик предъявления) — как их отдаёт Ink. */
type Point = readonly ChoiceView[];

/**
 * Точки выбора настоящего сюжета: у каждого таракана — приветствие первого визита и точка, следующая
 * за первой репликой списка (обычно первый тезис).
 */
function storyPoints(): Point[] {
  const json = compileFixture(DEFAULT_ENTRY);
  const points: Point[] = [];
  for (const opponent of PHILOSOPHER_IDS) {
    const { driver } = createHarness(json, createInitialState(0));
    const greeting = advanceToChoices(driver, driver.start(opponent));
    if (greeting.kind !== 'choices') continue;
    points.push(listedChoices(greeting.choices));
    const first = listedChoices(greeting.choices).find((choice) => !choice.locked);
    if (first === undefined) continue;
    const next = advanceToChoices(driver, driver.choose(first.index));
    if (next.kind === 'choices') points.push(listedChoices(next.choices));
  }
  return points;
}

const paths = (choices: readonly ChoiceView[]): string[] => choices.map((choice) => choice.path);

function view(path: string, index: number): ChoiceView {
  return { index, path, text: path, requirements: [], locked: false, present: null, issues: [] };
}

describe('порядок реплик: перемешивание сидом игры', () => {
  const points = storyPoints();
  const wide = points.filter((point) => point.length >= 3);

  it('в сюжете есть точки выбора с тремя и более репликами; пути реплик различны', () => {
    expect(wide.length).toBeGreaterThanOrEqual(PHILOSOPHER_IDS.length);
    for (const point of points) expect(new Set(paths(point)).size).toBe(point.length);
  });

  it('сид 0 — порядок сценария', () => {
    for (const point of points) expect(paths(orderChoices(point, 0))).toEqual(paths(point));
  });

  it('при одном сиде порядок стабилен между вызовами и не теряет реплик', () => {
    for (const seed of [1, 7, 123_456_789, SHUFFLE_SEED_MAX]) {
      for (const point of points) {
        const order = paths(orderChoices(point, seed));
        expect(paths(orderChoices(point, seed))).toEqual(order);
        // Тот же порядок и у копии точки после сохранения и загрузки (пути — строки из состояния Ink).
        expect(paths(orderChoices(JSON.parse(JSON.stringify(point)) as Point, seed))).toEqual(order);
        expect([...order].sort()).toEqual([...paths(point)].sort());
      }
    }
  });

  it('разные сиды хотя бы в одной точке с тремя и более репликами дают разный порядок', () => {
    for (const [a, b] of [[1, 2], [2, 3], [42, 4242]] as const) {
      const differs = wide.some((point) => paths(orderChoices(point, a)).join() !== paths(orderChoices(point, b)).join());
      expect(differs, `сиды ${a} и ${b}`).toBe(true);
    }
    // И от сценария перемешанный порядок тоже отличается.
    expect(wide.some((point) => paths(orderChoices(point, 1)).join() !== paths(point).join())).toBe(true);
  });

  it('клавиши 1–9 идут по порядку показа и ведут к своим репликам Ink', () => {
    const point = wide[0];
    if (point === undefined) throw new Error('Нет точки выбора');
    const items = buildChoiceItems(point, () => 100, 5);
    const shown = orderChoices(point, 5);
    expect(items.map((item) => item.hotkey)).toEqual(shown.map((_, position) => String(position + 1)));
    expect(items.map((item) => item.index)).toEqual(shown.map((choice) => choice.index));
  });

  it('исчезла одноразовая реплика — взаимный порядок остальных тот же', () => {
    const point = ['seneca.thesis_1.0.t1.5', 'seneca.thesis_1.0.t1.14', 'seneca.thesis_1.0.t1.20', 'seneca.thesis_1.0.t1.26', 'seneca.thesis_1.0.t1.32'].map(
      view,
    );
    for (const seed of [1, 2, 3, 99]) {
      const full = paths(orderChoices(point, seed));
      for (const gone of point) {
        const rest = point.filter((choice) => choice !== gone);
        expect(paths(orderChoices(rest, seed))).toEqual(full.filter((path) => path !== gone.path));
      }
    }
  });
});

describe('сид и хэш', () => {
  it('сид новой игры — от 1 до 2³²−1: ноль оставлен за порядком сценария', () => {
    expect(randomShuffleSeed(() => 0)).toBe(1);
    expect(randomShuffleSeed(() => 0.999_999_999_9)).toBeLessThanOrEqual(SHUFFLE_SEED_MAX);
    const seed = createInitialState().shuffleSeed;
    expect(Number.isInteger(seed) && seed >= 1 && seed <= SHUFFLE_SEED_MAX).toBe(true);
    expect(createInitialState(0).shuffleSeed).toBe(0);
  });

  it('хэш: 32 бита без знака, зависит от сида и границ частей ключа', () => {
    const hash = seededHash(1, ['a.b', 'a.b.5']);
    expect(Number.isInteger(hash) && hash >= 0 && hash <= SHUFFLE_SEED_MAX).toBe(true);
    expect(seededHash(1, ['a.b', 'a.b.5'])).toBe(hash);
    expect(seededHash(2, ['a.b', 'a.b.5'])).not.toBe(hash);
    expect(seededHash(1, ['ab', 'c'])).not.toBe(seededHash(1, ['a', 'bc']));
  });

  it('seededOrder при равном хэше сохраняет исходный порядок', () => {
    expect(seededOrder(['x', 'y', 'z'], 5, () => ['same'])).toEqual(['x', 'y', 'z']);
  });
});
