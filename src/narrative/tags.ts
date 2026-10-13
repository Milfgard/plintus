import { DEFAULT_CATALOG, type Catalog } from '../data/catalog';
import { DEFAULT_SPEAKER, type EmotionId, type PhilosopherId, type SpeakerId } from '../data/characters';
import type { EndingId } from '../data/endings';
import type { EvidenceId } from '../data/evidence';
import { isOneOf, isSnakeCaseId } from '../data/ids';
import type { NoteId } from '../data/notes';
import { SKILL_MAX, type SkillId } from '../data/skills';

// ---- Команды ----

/** Команды тегов строки (контракт, раздел 3). Применяются в момент показа строки. */
export type LineCommand =
  | { readonly kind: 'speaker'; readonly speaker: SpeakerId }
  | { readonly kind: 'emotion'; readonly emotion: EmotionId }
  | { readonly kind: 'conviction'; readonly delta: number }
  | { readonly kind: 'composure'; readonly delta: number }
  | { readonly kind: 'xp'; readonly skill: SkillId; readonly delta: number }
  | { readonly kind: 'give'; readonly evidence: EvidenceId }
  | { readonly kind: 'take'; readonly evidence: EvidenceId }
  | { readonly kind: 'note'; readonly note: NoteId }
  | { readonly kind: 'flag'; readonly flag: string }
  | { readonly kind: 'disputeStart'; readonly opponent: PhilosopherId }
  | { readonly kind: 'disputeEnd' }
  | { readonly kind: 'ending'; readonly ending: EndingId }
  | { readonly kind: 'sfx'; readonly sound: string };

export interface SkillRequirement {
  readonly skill: SkillId;
  /** Порог: реплика доступна, если значение параметра не ниже него. */
  readonly value: number;
}

/** Что предъявляется: конкретная улика или любая, для которой нет своей реплики. */
export type PresentTarget =
  | { readonly kind: 'evidence'; readonly evidence: EvidenceId }
  | { readonly kind: 'any' };

/** Команды тегов реплики игрока (контракт, раздел 4). */
export type ChoiceCommand =
  | { readonly kind: 'req'; readonly requirement: SkillRequirement }
  | { readonly kind: 'present'; readonly target: PresentTarget };

export const LINE_TAG_KEYS = [
  'speaker',
  'emotion',
  'conviction',
  'composure',
  'xp',
  'give',
  'take',
  'note',
  'flag',
  'dispute',
  'ending',
  'sfx',
] as const;
export type LineTagKey = (typeof LINE_TAG_KEYS)[number];

export const CHOICE_TAG_KEYS = ['req', 'present'] as const;
export type ChoiceTagKey = (typeof CHOICE_TAG_KEYS)[number];

export type TagKey = LineTagKey | ChoiceTagKey;

/** Формат каждого тега — для сообщений об ошибках. */
export const TAG_USAGE: { readonly [K in TagKey]: string } = {
  speaker: 'speaker:<персонаж>',
  emotion: 'emotion:<эмоция>',
  conviction: 'conviction:<±N>',
  composure: 'composure:<±N>',
  xp: 'xp:<параметр>:<±N>',
  give: 'give:<улика>',
  take: 'take:<улика>',
  note: 'note:<запись>',
  flag: 'flag:<имя>',
  dispute: 'dispute:start:<персонаж> или dispute:end',
  ending: 'ending:<концовка>',
  sfx: 'sfx:<звук>',
  req: 'req:<параметр>:<N>',
  present: 'present:<улика> или present:*',
};

// ---- Ошибки ----

export type TagErrorCode =
  | 'empty'
  | 'unknown_key'
  | 'arity'
  | 'unknown_id'
  | 'invalid_value'
  | 'wrong_context'
  | 'conflict';

export interface TagError {
  readonly code: TagErrorCode;
  /** Исходный текст тега без `#`. */
  readonly tag: string;
  readonly message: string;
}

export type ParsedTag =
  | { readonly context: 'line'; readonly command: LineCommand }
  | { readonly context: 'choice'; readonly command: ChoiceCommand };

export type TagParseResult =
  | { readonly ok: true; readonly tag: ParsedTag }
  | { readonly ok: false; readonly error: TagError };

/** Внутренний сигнал ошибки разбора; наружу не выходит — parseTag превращает его в TagError. */
class TagFailure {
  readonly error: TagError;

  constructor(error: TagError) {
    this.error = error;
  }
}

function fail(code: TagErrorCode, tag: string, message: string): never {
  throw new TagFailure({ code, tag, message });
}

function argumentsWord(count: number): string {
  if (count === 1) return 'аргумент';
  if (count >= 2 && count <= 4) return 'аргумента';
  return 'аргументов';
}

function expectArity(key: TagKey, args: readonly string[], count: number, tag: string): void {
  if (args.length !== count) {
    fail(
      'arity',
      tag,
      `Тег «${key}» ожидает ${count} ${argumentsWord(count)} (# ${TAG_USAGE[key]}), получено ${args.length}: «# ${tag}»`,
    );
  }
}

/**
 * Id из справочника. `unknown` — начало сообщения, согласованное по роду:
 * «Неизвестный навык», «Неизвестная улика».
 */
function expectId<const T extends string>(
  list: readonly T[],
  value: string,
  unknown: string,
  tag: string,
  hint = '',
): T {
  if (isOneOf(list, value)) return value;
  const allowed = list.length > 0 ? `Допустимые: ${list.join(', ')}` : `Справочник пуст${hint}`;
  return fail('unknown_id', tag, `${unknown} «${value}»: «# ${tag}». ${allowed}`);
}

function expectSnakeCase(value: string, what: string, tag: string): string {
  if (isSnakeCaseId(value)) return value;
  return fail('invalid_value', tag, `${what} «${value}» должно быть в snake_case латиницей: «# ${tag}»`);
}

const SIGNED_INTEGER = /^[+-]?\d+$/;
const UNSIGNED_INTEGER = /^\d+$/;

/**
 * Ненулевое целое изменение: `-40`, `+10`, `5`. Нулевое запрещено как бессмысленное (контракт, раздел 5).
 * `what` — что меняется, в родительном падеже: «шкалы», «параметра».
 */
function expectDelta(value: string, tag: string, what: string): number {
  const delta = SIGNED_INTEGER.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(delta) || delta === 0) {
    fail('invalid_value', tag, `Ожидалось ненулевое целое изменение ${what} (например, -5 или +10): «# ${tag}»`);
  }
  return delta;
}

/** Шаг порогов `req`: параметры растут по 5, поэтому и пороги кратны 5. */
const REQUIREMENT_STEP = 5;

/** Порог `req`: от 5 до 100, кратно 5. Порог 0 выполнен всегда, поэтому бессмыслен. */
function expectRequiredValue(value: string, tag: string): number {
  const threshold = UNSIGNED_INTEGER.test(value) ? Number(value) : Number.NaN;
  if (
    !Number.isSafeInteger(threshold) ||
    threshold < REQUIREMENT_STEP ||
    threshold > SKILL_MAX ||
    threshold % REQUIREMENT_STEP !== 0
  ) {
    fail(
      'invalid_value',
      tag,
      `Порог проверки параметра: N от ${REQUIREMENT_STEP} до ${SKILL_MAX}, кратно ${REQUIREMENT_STEP} ` +
        `(например, 25 или 40), получено «${value}»: «# ${tag}»`,
    );
  }
  return threshold;
}

function parseKnownTag(key: TagKey, args: readonly string[], tag: string, catalog: Catalog): ParsedTag {
  const first = args[0] ?? '';
  const second = args[1] ?? '';
  const line = (command: LineCommand): ParsedTag => ({ context: 'line', command });
  const choice = (command: ChoiceCommand): ParsedTag => ({ context: 'choice', command });

  switch (key) {
    case 'speaker':
      expectArity(key, args, 1, tag);
      return line({ kind: 'speaker', speaker: expectId(catalog.speakers, first, 'Неизвестный персонаж', tag) });
    case 'emotion':
      expectArity(key, args, 1, tag);
      return line({ kind: 'emotion', emotion: expectId(catalog.emotions, first, 'Неизвестная эмоция', tag) });
    case 'conviction':
    case 'composure':
      expectArity(key, args, 1, tag);
      return line({ kind: key, delta: expectDelta(first, tag, 'шкалы') });
    case 'xp':
      expectArity(key, args, 2, tag);
      return line({
        kind: 'xp',
        skill: expectId(catalog.skills, first, 'Неизвестный параметр', tag),
        delta: expectDelta(second, tag, 'параметра'),
      });
    case 'give':
    case 'take':
      expectArity(key, args, 1, tag);
      return line({ kind: key, evidence: expectId(catalog.evidence, first, 'Неизвестная улика', tag) });
    case 'note':
      expectArity(key, args, 1, tag);
      return line({
        kind: 'note',
        note: expectId(catalog.notes, first, 'Неизвестная запись блокнота', tag, ' — добавьте запись в src/data/notes.ts'),
      });
    case 'flag':
      expectArity(key, args, 1, tag);
      return line({ kind: 'flag', flag: expectSnakeCase(first, 'Имя флага', tag) });
    case 'dispute':
      if (first === 'start') {
        expectArity(key, args, 2, tag);
        return line({ kind: 'disputeStart', opponent: expectId(catalog.philosophers, second, 'Неизвестный философ', tag) });
      }
      if (first === 'end') {
        expectArity(key, args, 1, tag);
        return line({ kind: 'disputeEnd' });
      }
      return fail('invalid_value', tag, `Тег «dispute» поддерживает только start и end (# ${TAG_USAGE.dispute}): «# ${tag}»`);
    case 'ending':
      expectArity(key, args, 1, tag);
      return line({ kind: 'ending', ending: expectId(catalog.endings, first, 'Неизвестная концовка', tag) });
    case 'sfx':
      expectArity(key, args, 1, tag);
      return line({ kind: 'sfx', sound: expectSnakeCase(first, 'Имя звука', tag) });
    case 'req':
      expectArity(key, args, 2, tag);
      return choice({
        kind: 'req',
        requirement: {
          skill: expectId(catalog.skills, first, 'Неизвестный параметр', tag),
          value: expectRequiredValue(second, tag),
        },
      });
    case 'present':
      expectArity(key, args, 1, tag);
      return choice({
        kind: 'present',
        target:
          first === '*'
            ? { kind: 'any' }
            : { kind: 'evidence', evidence: expectId(catalog.evidence, first, 'Неизвестная улика', tag) },
      });
  }
}

/** Разбирает один тег (без `#`) в типизированную команду. Контекст (строка или реплика) определяется ключом. */
export function parseTag(raw: string, catalog: Catalog = DEFAULT_CATALOG): TagParseResult {
  const tag = raw.trim();
  try {
    if (tag === '') fail('empty', tag, 'Пустой тег');
    const [key = '', ...args] = tag.split(':');
    if (!isOneOf(LINE_TAG_KEYS, key) && !isOneOf(CHOICE_TAG_KEYS, key)) {
      const known = [...LINE_TAG_KEYS, ...CHOICE_TAG_KEYS].join(', ');
      fail('unknown_key', tag, `Неизвестный тег «${key}»: «# ${tag}». Известные теги: ${known}`);
    }
    return { ok: true, tag: parseKnownTag(key, args, tag, catalog) };
  } catch (error) {
    if (error instanceof TagFailure) return { ok: false, error: error.error };
    throw error;
  }
}

function tagKey(tag: string): string {
  return tag.split(':')[0] ?? tag;
}

/** Тег реплики (`req`, `present`) на строке текста. */
export function choiceTagOnLineError(tag: string): TagError {
  return {
    code: 'wrong_context',
    tag,
    message:
      `Тег «${tagKey(tag)}» относится к реплике игрока и пишется внутри квадратных скобок выбора: ` +
      `* [Текст # ${tag}]`,
  };
}

/** Тег строки внутри квадратных скобок выбора: inkjs отдаст его только выбору, и он потеряется. */
export function lineTagInChoiceError(tag: string): TagError {
  return {
    code: 'wrong_context',
    tag,
    message:
      `Тег строки «${tagKey(tag)}» внутри квадратных скобок выбора не применится: ` +
      `перенесите «# ${tag}» за скобки или на строку ответа`,
  };
}

/** Тег реплики до квадратных скобок: inkjs отдаст его и выбору, и строке ответа. */
export function choiceTagBeforeBracketsError(tag: string): TagError {
  return {
    code: 'wrong_context',
    tag,
    message:
      `Тег «${tagKey(tag)}» стоит до квадратных скобок и попадёт ещё и в строку ответа: ` +
      `перенесите его внутрь скобок: * [Текст # ${tag}]`,
  };
}

export interface LineTags {
  readonly commands: readonly LineCommand[];
  /** Говорящий строки; без тега — рассказчик. */
  readonly speaker: SpeakerId;
  readonly errors: readonly TagError[];
}

/** Разбирает теги строки. Ошибочные теги пропускаются и попадают в `errors`. */
export function parseLineTags(tags: readonly string[], catalog: Catalog = DEFAULT_CATALOG): LineTags {
  const commands: LineCommand[] = [];
  const errors: TagError[] = [];
  let speaker: SpeakerId | null = null;
  let hasEmotion = false;

  for (const raw of tags) {
    const result = parseTag(raw, catalog);
    if (!result.ok) {
      errors.push(result.error);
      continue;
    }
    const parsed = result.tag;
    if (parsed.context === 'choice') {
      errors.push(choiceTagOnLineError(raw.trim()));
      continue;
    }
    const command = parsed.command;
    if (command.kind === 'speaker') {
      if (speaker !== null) {
        errors.push({ code: 'conflict', tag: raw.trim(), message: `У строки два тега speaker: «${speaker}» и «${command.speaker}»` });
        continue;
      }
      speaker = command.speaker;
    }
    if (command.kind === 'emotion') {
      if (hasEmotion) {
        errors.push({ code: 'conflict', tag: raw.trim(), message: 'У строки два тега emotion' });
        continue;
      }
      hasEmotion = true;
    }
    commands.push(command);
  }

  return { commands, speaker: speaker ?? DEFAULT_SPEAKER, errors };
}

export interface ChoiceTags {
  /** Все требования `req`: реплика доступна, только если выполнены все. */
  readonly requirements: readonly SkillRequirement[];
  /** Цель предъявления; null — обычная реплика. */
  readonly present: PresentTarget | null;
  readonly errors: readonly TagError[];
}

/**
 * Разбирает теги реплики игрока. Теги строки пропускаются без ошибки: inkjs отдаёт
 * выбору и теги начального текста (`* Текст # speaker:hero [..]`), которые
 * одновременно попадают в строку ответа и проверяются там. Теги строки внутри
 * скобок ловит статическая проверка сценария.
 */
export function parseChoiceTags(tags: readonly string[], catalog: Catalog = DEFAULT_CATALOG): ChoiceTags {
  const requirements: SkillRequirement[] = [];
  const errors: TagError[] = [];
  let present: PresentTarget | null = null;

  for (const raw of tags) {
    const result = parseTag(raw, catalog);
    if (!result.ok) {
      errors.push(result.error);
      continue;
    }
    const parsed = result.tag;
    if (parsed.context === 'line') continue;
    const command = parsed.command;
    if (command.kind === 'req') {
      if (requirements.some((existing) => existing.skill === command.requirement.skill)) {
        errors.push({
          code: 'conflict',
          tag: raw.trim(),
          message: `У реплики два требования к параметру «${command.requirement.skill}»`,
        });
        continue;
      }
      requirements.push(command.requirement);
    } else {
      if (present !== null) {
        errors.push({ code: 'conflict', tag: raw.trim(), message: 'У реплики больше одного тега present' });
        continue;
      }
      present = command.target;
    }
  }

  if (present !== null && requirements.length > 0) {
    errors.push({
      code: 'conflict',
      tag: tags.join(' # '),
      message: 'Тег present нельзя сочетать с req: реплика предъявления скрыта, а req делает реплику видимой',
    });
  }

  return { requirements, present, errors };
}
