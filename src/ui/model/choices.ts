import { seededOrder } from '../../core/shuffle';
import { skillCheckLabel, type SkillId } from '../../data/skills';
import { listedChoices } from '../../narrative/choicePoint';
import type { ChoiceView } from '../../narrative/InkRunner';

/** Клавиши выбора реплик: 1–9. */
export const CHOICE_HOTKEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export interface RequirementView {
  readonly skill: SkillId;
  /** Порог `req`. */
  readonly value: number;
  /** Пометка «[Логика 40]». */
  readonly label: string;
  /** Значение параметра не ниже порога. */
  readonly met: boolean;
}

export interface ChoiceItem {
  /** Индекс выбора в inkjs — его получает SceneDriver.choose. */
  readonly index: number;
  /** Клавиша выбора; null, если реплик больше девяти. */
  readonly hotkey: string | null;
  readonly text: string;
  readonly requirements: readonly RequirementView[];
  /** false — реплика серая и не нажимается. */
  readonly enabled: boolean;
}

/**
 * Ключ точки выбора: путь контейнера, в котором Ink собрал реплику, — общий префикс путей реплик
 * точки (`seneca.thesis_1.0.t1` у `seneca.thesis_1.0.t1.5`). Берётся по самой реплике, а не по набору:
 * когда одноразовые реплики исчезают или реплики пришли из разных контейнеров (туннель улик),
 * взаимный порядок оставшихся не меняется.
 */
function choicePointKey(path: string): string {
  const end = path.lastIndexOf('.');
  return end < 0 ? '' : path.slice(0, end);
}

/**
 * Порядок показа реплик: перемешан сидом игры (src/core/shuffle.ts) по ключу точки и пути реплики
 * в Ink. Внутри игры точка выбора выглядит одинаково при каждом заходе, в новой игре — по-другому;
 * при сиде 0 — порядок сценария.
 */
export function orderChoices(choices: readonly ChoiceView[], seed: number): ChoiceView[] {
  return seededOrder(choices, seed, (choice) => [choicePointKey(choice.path), choice.path]);
}

/**
 * Модель списка реплик: скрывает реплики предъявления (контракт, раздел 4), перемешивает видимые
 * сидом игры, нумерует их в порядке показа (серые тоже, чтобы номера не прыгали) и помечает
 * требования параметров.
 */
export function buildChoiceItems(
  choices: readonly ChoiceView[],
  skillValue: (skill: SkillId) => number,
  shuffleSeed: number,
): ChoiceItem[] {
  return orderChoices(listedChoices(choices), shuffleSeed).map((choice, position) => ({
    index: choice.index,
    hotkey: CHOICE_HOTKEYS[position] ?? null,
    text: choice.text,
    requirements: choice.requirements.map((req) => ({
      skill: req.skill,
      value: req.value,
      label: skillCheckLabel(req.skill, req.value),
      met: skillValue(req.skill) >= req.value,
    })),
    enabled: !choice.locked,
  }));
}

/** Реплика для нажатой клавиши; null — клавиша не номер или реплика недоступна. */
export function choiceForHotkey(items: readonly ChoiceItem[], key: string): ChoiceItem | null {
  const item = items.find((candidate) => candidate.hotkey === key);
  return item !== undefined && item.enabled ? item : null;
}
