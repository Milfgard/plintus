import { COMPOSURE_MAX, CONVICTION_MAX, CONVICTION_START } from '../data/balance';
import { DEFAULT_EMOTION, type EmotionId, type PhilosopherId } from '../data/characters';
import type { EndingId } from '../data/endings';
import { STARTING_INVENTORY, type EvidenceId } from '../data/evidence';
import type { NoteId } from '../data/notes';
import type { LocationId } from '../data/rooms';
import { SKILL_IDS, SKILL_MAX, SKILL_MIN, SKILL_START, type SkillId } from '../data/skills';
import { randomShuffleSeed } from './shuffle';

export type DisputeOutcome = 'win' | 'lose';

export interface DisputeState {
  readonly opponent: PhilosopherId;
  /** Убеждённость оппонента, 0–100. */
  readonly conviction: number;
  /** Самообладание героя, от 0 до COMPOSURE_MAX (3). */
  readonly composure: number;
  /** Эмоция оппонента; держится до следующего тега `emotion`. */
  readonly emotion: EmotionId;
  /**
   * Исход, по которому движок уже перешёл в узел `<id>_win` / `<id>_lose`.
   * null — исход ещё не наступил, шкалы проверяются после каждой строки.
   */
  readonly outcome: DisputeOutcome | null;
}

/**
 * Единое игровое состояние. Неизменяемое: каждое изменение создаёт новый объект,
 * поэтому снимок можно хранить по ссылке (контрольные точки, сохранения).
 */
export interface GameState {
  /** Значения параметров, 0–100. */
  readonly skills: { readonly [K in SkillId]: number };
  /** Улики в порядке получения. */
  readonly inventory: readonly EvidenceId[];
  readonly flags: readonly string[];
  /** Записи блокнота в порядке добавления. */
  readonly notebook: readonly NoteId[];
  /** Поражения в диспутах за игру («чашки чая»); третье ведёт к концовке `hero_leaves`. */
  readonly defeats: number;
  /** Текущий диспут; null — диспута нет. */
  readonly dispute: DisputeState | null;
  /** Где игрок между сценами: карта квартиры или комната. «Продолжить» возвращает сюда. */
  readonly location: LocationId;
  /** Достигнутая концовка (тег `ending`): игра закончена. null — игра идёт. */
  readonly ending: EndingId | null;
  /** Сериализованное состояние Ink (`story.state.ToJson()`); null — сюжет ещё не запускался. */
  readonly ink: string | null;
  /**
   * Сид порядка реплик в точках выбора (src/core/shuffle.ts), 0…2³²−1: свой у каждой игры,
   * постоянный внутри неё. 0 — порядок сценария.
   */
  readonly shuffleSeed: number;
}

/** Состояние новой игры; сид порядка реплик по умолчанию случайный. */
export function createInitialState(shuffleSeed: number = randomShuffleSeed()): GameState {
  const skills = Object.fromEntries(SKILL_IDS.map((skill) => [skill, SKILL_START])) as Record<SkillId, number>;
  return {
    skills,
    inventory: [...STARTING_INVENTORY],
    flags: [],
    notebook: [],
    defeats: 0,
    dispute: null,
    location: 'map',
    ending: null,
    ink: null,
    shuffleSeed,
  };
}

export type StateListener = (state: GameState, previous: GameState) => void;

/** Изменение параметра: фактический сдвиг (после ограничения 0–100) и новое значение. */
export interface SkillChange {
  readonly skill: SkillId;
  /** 0 — параметр упёрся в край шкалы и не изменился. */
  readonly delta: number;
  readonly value: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function assertInteger(value: number, what: string): void {
  if (!Number.isInteger(value)) throw new RangeError(`${what}: ожидалось целое число, получено ${value}`);
}

/**
 * Хранилище игрового состояния с подпиской на изменения.
 * Методы-мутации проверяют инварианты и бросают исключение при их нарушении
 * (это ошибка вызывающего кода, а не сценария: сценарные ошибки отсеивает applyCommands).
 */
export class GameStore {
  #state: GameState;
  readonly #listeners = new Set<StateListener>();
  #batchDepth = 0;
  #batchStart: GameState | null = null;

  constructor(initial: GameState = createInitialState()) {
    this.#state = initial;
  }

  get state(): GameState {
    return this.#state;
  }

  /** Подписка на изменения; возвращает функцию отписки. */
  subscribe(listener: StateListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** Выполняет несколько изменений с одним уведомлением подписчиков в конце. */
  batch<T>(action: () => T): T {
    if (this.#batchDepth === 0) this.#batchStart = this.#state;
    this.#batchDepth += 1;
    try {
      return action();
    } finally {
      this.#batchDepth -= 1;
      if (this.#batchDepth === 0) {
        const start = this.#batchStart;
        this.#batchStart = null;
        if (start !== null && start !== this.#state) this.#notify(start);
      }
    }
  }

  // ---- Запросы ----

  skillValue(skill: SkillId): number {
    return this.#state.skills[skill];
  }

  hasEvidence(evidence: EvidenceId): boolean {
    return this.#state.inventory.includes(evidence);
  }

  hasFlag(flag: string): boolean {
    return this.#state.flags.includes(flag);
  }

  hasNote(note: NoteId): boolean {
    return this.#state.notebook.includes(note);
  }

  // ---- Изменения ----

  /**
   * Сдвигает параметр на `delta` в пределах 0–100. Возвращает фактический сдвиг:
   * если параметр уже на краю шкалы, он не меняется и сдвиг равен 0.
   */
  changeSkill(skill: SkillId, delta: number): SkillChange {
    assertInteger(delta, 'Изменение параметра');
    if (delta === 0) throw new RangeError('Изменение параметра не может быть нулевым');
    const before = this.#state.skills[skill];
    const value = clamp(before + delta, SKILL_MIN, SKILL_MAX);
    if (value !== before) this.#commit({ ...this.#state, skills: { ...this.#state.skills, [skill]: value } });
    return { skill, delta: value - before, value };
  }

  /** Возвращает false, если улика уже была в инвентаре. */
  giveEvidence(evidence: EvidenceId): boolean {
    if (this.hasEvidence(evidence)) return false;
    this.#commit({ ...this.#state, inventory: [...this.#state.inventory, evidence] });
    return true;
  }

  /** Возвращает false, если улики в инвентаре не было. */
  takeEvidence(evidence: EvidenceId): boolean {
    if (!this.hasEvidence(evidence)) return false;
    this.#commit({ ...this.#state, inventory: this.#state.inventory.filter((id) => id !== evidence) });
    return true;
  }

  /** Возвращает false, если флаг уже был установлен. */
  setFlag(flag: string): boolean {
    if (this.hasFlag(flag)) return false;
    this.#commit({ ...this.#state, flags: [...this.#state.flags, flag] });
    return true;
  }

  /** Снимает флаг. Возвращает false, если флага не было. */
  clearFlag(flag: string): boolean {
    if (!this.hasFlag(flag)) return false;
    this.#commit({ ...this.#state, flags: this.#state.flags.filter((other) => other !== flag) });
    return true;
  }

  /** Возвращает false, если запись уже была в блокноте. */
  addNote(note: NoteId): boolean {
    if (this.hasNote(note)) return false;
    this.#commit({ ...this.#state, notebook: [...this.#state.notebook, note] });
    return true;
  }

  /** Начинает диспут: Убеждённость = 100, Самообладание = 3. Заменяет текущий диспут, если он был. */
  startDispute(opponent: PhilosopherId): DisputeState {
    const dispute: DisputeState = {
      opponent,
      conviction: CONVICTION_START,
      composure: COMPOSURE_MAX,
      emotion: DEFAULT_EMOTION,
      outcome: null,
    };
    this.#commit({ ...this.#state, dispute });
    return dispute;
  }

  endDispute(): DisputeState {
    const dispute = this.#requireDispute('завершить диспут');
    this.#commit({ ...this.#state, dispute: null });
    return dispute;
  }

  changeConviction(delta: number): void {
    assertInteger(delta, 'Изменение Убеждённости');
    const dispute = this.#requireDispute('изменить Убеждённость');
    this.#setDispute({ ...dispute, conviction: clamp(dispute.conviction + delta, 0, CONVICTION_MAX) });
  }

  changeComposure(delta: number): void {
    assertInteger(delta, 'Изменение Самообладания');
    const dispute = this.#requireDispute('изменить Самообладание');
    this.#setDispute({ ...dispute, composure: clamp(dispute.composure + delta, 0, COMPOSURE_MAX) });
  }

  setEmotion(emotion: EmotionId): void {
    const dispute = this.#requireDispute('сменить эмоцию');
    this.#setDispute({ ...dispute, emotion });
  }

  /**
   * Фиксирует исход диспута, когда движок переходит в узел `_win` / `_lose`. Поражение
   * засчитывается сразу («чашка чая»): внутри `<id>_lose` функция `defeats()` видит уже новое число.
   */
  resolveDispute(outcome: DisputeOutcome): void {
    const dispute = this.#requireDispute('зафиксировать исход');
    if (dispute.outcome !== null) {
      throw new Error(`Исход диспута уже зафиксирован: ${dispute.outcome}`);
    }
    const defeats = outcome === 'lose' ? this.#state.defeats + 1 : this.#state.defeats;
    this.#commit({ ...this.#state, dispute: { ...dispute, outcome }, defeats });
  }

  /** Игрок перешёл на карту или в комнату. Возвращает false, если он уже там. */
  setLocation(location: LocationId): boolean {
    if (this.#state.location === location) return false;
    this.#commit({ ...this.#state, location });
    return true;
  }

  /** Концовка достигнута (тег `ending`). Возвращает false, если она уже зафиксирована. */
  reachEnding(ending: EndingId): boolean {
    if (this.#state.ending === ending) return false;
    this.#commit({ ...this.#state, ending });
    return true;
  }

  /** Игра продолжается после концовки: игрок вернулся к последнему спору. Возвращает false, если концовки не было. */
  clearEnding(): boolean {
    if (this.#state.ending === null) return false;
    this.#commit({ ...this.#state, ending: null });
    return true;
  }

  setInkState(ink: string | null): void {
    if (ink === this.#state.ink) return;
    this.#commit({ ...this.#state, ink });
  }

  /** Полная замена состояния: загрузка сохранения или новая игра. */
  replace(state: GameState): void {
    this.#commit(state);
  }

  #requireDispute(action: string): DisputeState {
    const dispute = this.#state.dispute;
    if (dispute === null) throw new Error(`Нельзя ${action}: диспут не идёт`);
    return dispute;
  }

  #setDispute(dispute: DisputeState): void {
    this.#commit({ ...this.#state, dispute });
  }

  #commit(next: GameState): void {
    if (next === this.#state) return;
    const previous = this.#state;
    this.#state = next;
    if (this.#batchDepth === 0) this.#notify(previous);
  }

  #notify(previous: GameState): void {
    for (const listener of [...this.#listeners]) listener(this.#state, previous);
  }
}
