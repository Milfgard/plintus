import { COMPOSURE_MAX, CONVICTION_MAX } from '../data/balance';
import { DEFAULT_CATALOG, type Catalog } from '../data/catalog';
import type { PhilosopherId } from '../data/characters';
import type { EndingId } from '../data/endings';
import { isOneOf, isSnakeCaseId } from '../data/ids';
import { LOCATION_IDS, type LocationId } from '../data/rooms';
import { SKILL_MAX, SKILL_MIN, SKILL_START, type SkillId } from '../data/skills';
import { SHUFFLE_SEED_MAX } from './shuffle';
import type { DisputeOutcome, DisputeState, GameState } from './state';

/** Текущая версия схемы сохранения. При изменении GameState — увеличить и добавить миграцию. */
export const SAVE_SCHEMA_VERSION = 4;
/** Автосохранение: после каждого осмотра, диспута и перехода между картой и комнатами. */
export const DEFAULT_SAVE_KEY = 'plintus:save';

/** Минимальный интерфейс хранилища (подмножество `Storage`), чтобы тестировать без браузера. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Хранилище в памяти: для тестов и для браузера, где `localStorage` недоступен. */
export class MemoryStorage implements KeyValueStorage {
  readonly #items = new Map<string, string>();

  getItem(key: string): string | null {
    return this.#items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.#items.set(key, value);
  }

  removeItem(key: string): void {
    this.#items.delete(key);
  }
}

export interface SaveFile {
  readonly version: number;
  /** Время сохранения, ISO 8601. */
  readonly savedAt: string;
  readonly state: GameState;
}

export type SaveErrorCode =
  | 'corrupt_json'
  | 'missing_version'
  | 'future_version'
  | 'missing_migration'
  | 'invalid_data';

export class SaveError extends Error {
  readonly code: SaveErrorCode;

  constructor(code: SaveErrorCode, message: string) {
    super(message);
    this.name = 'SaveError';
    this.code = code;
  }
}

type RawRecord = Readonly<Record<string, unknown>>;

/**
 * Миграция данных сохранения с версии N на N+1. Получает весь файл сохранения
 * версии N, возвращает файл версии N+1 (поле `version` проставляется автоматически).
 */
export type SaveMigration = (data: RawRecord) => Record<string, unknown>;

/** Ключ — версия, с которой выполняется миграция. */
export type MigrationTable = Readonly<Record<number, SaveMigration>>;

function isRecord(value: unknown): value is RawRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Миграции схемы. */
export const SAVE_MIGRATIONS: MigrationTable = {
  /**
   * 1 → 2: кампания вместо вертикального среза. В состоянии появились место игрока и концовка.
   * Сохранения версии 1 делались только между сценами среза, поэтому игрок продолжает с карты квартиры.
   */
  1: (data) => {
    const state = data['state'];
    if (!isRecord(state)) return data;
    return { ...data, state: { ...state, location: 'map', ending: null } };
  },
  /**
   * 2 → 3: пять навыков с опытом и уровнями заменены двумя параметрами 0–100, появился счётчик
   * поражений. Опыт в значения не переводится — шкалы несопоставимы, поэтому оба параметра
   * начинаются со стартового значения; поражения раньше не считались. Самообладание идущего
   * диспута ограничивается новым максимумом: прежний зависел от Эмпатии и был больше.
   */
  2: (data) => {
    const state = data['state'];
    if (!isRecord(state)) return data;
    const { xp: _xp, dispute, ...rest } = state;
    const composure = isRecord(dispute) ? dispute['composure'] : undefined;
    return {
      ...data,
      state: {
        ...rest,
        skills: { logic: SKILL_START, rhetoric: SKILL_START },
        defeats: 0,
        dispute:
          isRecord(dispute) && typeof composure === 'number'
            ? { ...dispute, composure: Math.min(composure, COMPOSURE_MAX) }
            : dispute,
      },
    };
  },
  /**
   * 3 → 4: порядок реплик перемешивается сидом игры. Начатая игра шла в порядке сценария —
   * сид 0 его и сохраняет, чтобы знакомые точки выбора не перестроились посреди игры.
   */
  3: (data) => {
    const state = data['state'];
    if (!isRecord(state)) return data;
    return { ...data, state: { ...state, shuffleSeed: 0 } };
  },
};

/**
 * Приводит сырые данные сохранения к версии `targetVersion`, последовательно
 * применяя миграции. Структуру данных не проверяет — это делает parseSaveFile.
 */
export function migrateSaveData(
  raw: unknown,
  migrations: MigrationTable = SAVE_MIGRATIONS,
  targetVersion: number = SAVE_SCHEMA_VERSION,
): Record<string, unknown> {
  if (!isRecord(raw)) throw new SaveError('invalid_data', 'Сохранение должно быть объектом');
  const version = raw['version'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new SaveError('missing_version', 'В сохранении нет корректного номера версии схемы');
  }
  if (version > targetVersion) {
    throw new SaveError(
      'future_version',
      `Сохранение сделано более новой версией игры (схема ${version}, поддерживается до ${targetVersion})`,
    );
  }
  let data: Record<string, unknown> = { ...raw };
  for (let from = version; from < targetVersion; from += 1) {
    const migrate = migrations[from];
    if (migrate === undefined) {
      throw new SaveError('missing_migration', `Нет миграции сохранения с версии ${from} на ${from + 1}`);
    }
    data = { ...migrate(data), version: from + 1 };
  }
  return data;
}

function invalid(path: string, expectation: string): SaveError {
  return new SaveError('invalid_data', `Повреждённое сохранение: ${path} — ${expectation}`);
}

function expectRecord(value: unknown, path: string): RawRecord {
  if (!isRecord(value)) throw invalid(path, 'ожидался объект');
  return value;
}

function expectInteger(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw invalid(path, `ожидалось целое число от ${min} до ${max}`);
  }
  return value;
}

/** Массив уникальных строк, каждая из которых проходит проверку `accept`. */
function expectIdList<T extends string>(
  value: unknown,
  path: string,
  accept: (item: string) => item is T,
  expectation: string,
): T[] {
  if (!Array.isArray(value)) throw invalid(path, 'ожидался массив');
  const result: T[] = [];
  value.forEach((item: unknown, index) => {
    if (typeof item !== 'string' || !accept(item)) throw invalid(`${path}[${index}]`, expectation);
    if (result.includes(item)) throw invalid(`${path}[${index}]`, `повтор «${item}»`);
    result.push(item);
  });
  return result;
}

function validateDispute(value: unknown, catalog: Catalog): DisputeState | null {
  if (value === null) return null;
  const raw = expectRecord(value, 'state.dispute');
  const opponent = raw['opponent'];
  if (typeof opponent !== 'string' || !isOneOf<PhilosopherId>(catalog.philosophers, opponent)) {
    throw invalid('state.dispute.opponent', 'неизвестный персонаж');
  }
  const emotion = raw['emotion'];
  if (typeof emotion !== 'string' || !isOneOf(catalog.emotions, emotion)) {
    throw invalid('state.dispute.emotion', 'неизвестная эмоция');
  }
  const outcome = raw['outcome'];
  if (outcome !== null && outcome !== 'win' && outcome !== 'lose') {
    throw invalid('state.dispute.outcome', 'ожидалось null, "win" или "lose"');
  }
  return {
    opponent,
    conviction: expectInteger(raw['conviction'], 'state.dispute.conviction', 0, CONVICTION_MAX),
    composure: expectInteger(raw['composure'], 'state.dispute.composure', 0, COMPOSURE_MAX),
    emotion,
    outcome: outcome satisfies DisputeOutcome | null,
  };
}

/** Проверяет и восстанавливает GameState из данных текущей версии схемы. */
export function validateGameState(value: unknown, catalog: Catalog = DEFAULT_CATALOG): GameState {
  const raw = expectRecord(value, 'state');

  const rawSkills = expectRecord(raw['skills'], 'state.skills');
  for (const key of Object.keys(rawSkills)) {
    if (!isOneOf(catalog.skills, key)) throw invalid(`state.skills.${key}`, 'неизвестный параметр');
  }
  const skills = Object.fromEntries(
    catalog.skills.map((skill) => [skill, expectInteger(rawSkills[skill], `state.skills.${skill}`, SKILL_MIN, SKILL_MAX)]),
  ) as Record<SkillId, number>;

  const ink = raw['ink'];
  if (ink !== null && typeof ink !== 'string') throw invalid('state.ink', 'ожидалась строка или null');

  const location = raw['location'];
  if (typeof location !== 'string' || !isOneOf<LocationId>(LOCATION_IDS, location)) {
    throw invalid('state.location', `ожидалось одно из: ${LOCATION_IDS.join(', ')}`);
  }
  const ending = raw['ending'];
  if (ending !== null && (typeof ending !== 'string' || !isOneOf<EndingId>(catalog.endings, ending))) {
    throw invalid('state.ending', 'неизвестная концовка');
  }

  return {
    skills,
    inventory: expectIdList(
      raw['inventory'],
      'state.inventory',
      (id) => isOneOf(catalog.evidence, id),
      'неизвестная улика',
    ),
    flags: expectIdList(raw['flags'], 'state.flags', (id): id is string => isSnakeCaseId(id), 'имя флага не в snake_case'),
    notebook: expectIdList(raw['notebook'], 'state.notebook', (id) => isOneOf(catalog.notes, id), 'неизвестная запись блокнота'),
    defeats: expectInteger(raw['defeats'], 'state.defeats', 0, Number.MAX_SAFE_INTEGER),
    dispute: validateDispute(raw['dispute'], catalog),
    location,
    ending,
    ink,
    shuffleSeed: expectInteger(raw['shuffleSeed'], 'state.shuffleSeed', 0, SHUFFLE_SEED_MAX),
  };
}

/** Разбирает файл сохранения любой поддерживаемой версии: миграция, затем проверка. */
export function parseSaveFile(raw: unknown, catalog: Catalog = DEFAULT_CATALOG): SaveFile {
  const data = migrateSaveData(raw);
  const savedAt = data['savedAt'];
  if (typeof savedAt !== 'string' || Number.isNaN(Date.parse(savedAt))) {
    throw invalid('savedAt', 'ожидалась дата в формате ISO 8601');
  }
  return { version: SAVE_SCHEMA_VERSION, savedAt, state: validateGameState(data['state'], catalog) };
}

export type LoadResult =
  | { readonly status: 'empty' }
  | { readonly status: 'ok'; readonly save: SaveFile }
  | { readonly status: 'error'; readonly error: SaveError };

export interface SaveSlotOptions {
  readonly key?: string;
  readonly catalog?: Catalog;
}

/** Слот сохранения в key-value хранилище (в браузере — `localStorage`). */
export class SaveSlot {
  readonly #storage: KeyValueStorage;
  readonly #key: string;
  readonly #catalog: Catalog;

  constructor(storage: KeyValueStorage, options: SaveSlotOptions = {}) {
    this.#storage = storage;
    this.#key = options.key ?? DEFAULT_SAVE_KEY;
    this.#catalog = options.catalog ?? DEFAULT_CATALOG;
  }

  save(state: GameState, now: Date = new Date()): SaveFile {
    const file: SaveFile = { version: SAVE_SCHEMA_VERSION, savedAt: now.toISOString(), state };
    this.#storage.setItem(this.#key, JSON.stringify(file));
    return file;
  }

  load(): LoadResult {
    const text = this.#storage.getItem(this.#key);
    if (text === null) return { status: 'empty' };
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return { status: 'error', error: new SaveError('corrupt_json', 'Сохранение повреждено: это не JSON') };
    }
    try {
      return { status: 'ok', save: parseSaveFile(raw, this.#catalog) };
    } catch (error) {
      if (error instanceof SaveError) return { status: 'error', error };
      throw error;
    }
  }

  exists(): boolean {
    return this.#storage.getItem(this.#key) !== null;
  }

  clear(): void {
    this.#storage.removeItem(this.#key);
  }
}
