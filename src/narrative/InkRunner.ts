import { Story } from 'inkjs';
import type { ErrorType } from 'inkjs/engine/Error';
import { DEFAULT_CATALOG, type Catalog } from '../data/catalog';
import type { SpeakerId } from '../data/characters';
import type { EvidenceId } from '../data/evidence';
import { isOneOf } from '../data/ids';
import { SKILL_MIN, type SkillId } from '../data/skills';
import { resolvePresent, type PresentResolution } from './choicePoint';
import type { IssueSink, StoryIssue } from './issues';
import {
  parseChoiceTags,
  parseLineTags,
  type ChoiceTags,
  type LineCommand,
  type PresentTarget,
  type SkillRequirement,
  type TagError,
} from './tags';

/** Чтение игрового состояния для внешних функций Ink (контракт, раздел 5). */
export interface StoryQueries {
  /** Значение параметра, 0–100. */
  skillValue(skill: SkillId): number;
  hasEvidence(evidence: EvidenceId): boolean;
  hasFlag(flag: string): boolean;
  conviction(): number;
  composure(): number;
  /** Поражения в диспутах за игру. */
  defeats(): number;
}

/** Внешние функции, которые движок привязывает к сюжету. */
export const EXTERNAL_FUNCTIONS = ['skill', 'has', 'flag', 'conviction', 'composure', 'defeats'] as const;
export type ExternalFunctionName = (typeof EXTERNAL_FUNCTIONS)[number];

/**
 * Глобальная переменная Ink с id предъявленной улики (контракт, раздел 4). Объявлена в `main.ink`
 * (`VAR presented = ""`); движок заполняет её перед выбором реплики предъявления и стирает,
 * когда ветка доиграна.
 */
export const PRESENTED_VARIABLE = 'presented';

export interface StoryLine {
  /** Текст строки без перевода строки; пустой у строки, состоящей только из тегов. */
  readonly text: string;
  /** Исходные теги строки. */
  readonly tags: readonly string[];
  /** Разобранные корректные теги, в порядке следования. */
  readonly commands: readonly LineCommand[];
  readonly speaker: SpeakerId;
  /** Ошибки тегов строки; ошибочные теги в `commands` не попадают. */
  readonly issues: readonly StoryIssue[];
}

export interface ChoiceView {
  /** Индекс выбора в inkjs. */
  readonly index: number;
  /**
   * Путь реплики в сюжете (`sourcePath` выбора inkjs, например `seneca.thesis_1.0.t1.5`): постоянен
   * для реплики при любом заходе в точку выбора и после загрузки — ключ порядка показа.
   */
  readonly path: string;
  readonly text: string;
  readonly requirements: readonly SkillRequirement[];
  /** Значение хотя бы одного параметра ниже порога `req`: реплика серая и не нажимается. */
  readonly locked: boolean;
  /** Цель предъявления; такие реплики скрыты из списка и выбираются через presentEvidence. */
  readonly present: PresentTarget | null;
  /** Ошибки тегов реплики. */
  readonly issues: readonly StoryIssue[];
}

/** Ошибка исполнения сюжета, о которой сообщил inkjs. */
export class InkRuntimeError extends Error {
  readonly messages: readonly string[];

  constructor(messages: readonly string[], options?: ErrorOptions) {
    super(messages.join('\n'), options);
    this.name = 'InkRuntimeError';
    this.messages = messages;
  }
}

export interface InkRunnerOptions {
  readonly catalog?: Catalog;
  /** Получатель предупреждений: неверные аргументы внешних функций, предупреждения inkjs. */
  readonly onIssue?: IssueSink;
}

/** Значение ErrorType.Error из inkjs: сам enum в публичной сборке не экспортируется. */
const INK_ERROR: ErrorType.Error = 2;

export type StoryJson = string | Record<string, unknown>;

function tagIssue(error: TagError): StoryIssue {
  return { severity: 'error', code: 'invalid_tag', message: error.message };
}

/**
 * Обёртка над inkjs. Выдаёт строки и выборы в типизированном виде и привязывает
 * внешние функции к игровому состоянию (только чтение). Состояние игры сама не меняет:
 * команды тегов применяет applyCommands.
 */
export class InkRunner {
  readonly #story: Story;
  readonly #queries: StoryQueries;
  readonly #catalog: Catalog;
  readonly #onIssue: IssueSink;
  #pendingErrors: string[] = [];
  /** Разобранные теги текущих выборов; сбрасывается при любом движении сюжета. */
  #choiceTags: readonly ChoiceTags[] | null = null;

  constructor(storyJson: StoryJson, queries: StoryQueries, options: InkRunnerOptions = {}) {
    this.#story = typeof storyJson === 'string' ? new Story(storyJson) : new Story(storyJson);
    this.#queries = queries;
    this.#catalog = options.catalog ?? DEFAULT_CATALOG;
    this.#onIssue = options.onIssue ?? (() => undefined);

    // Запасные реализации из main.ink нужны только для проверки сценария без движка.
    // В игре все внешние функции обязаны быть привязаны: inkjs сверит это при первом Continue.
    this.#story.allowExternalFunctionFallbacks = false;
    this.#story.onError = (message, type) => {
      if (type === INK_ERROR) this.#pendingErrors.push(message);
      else this.#onIssue({ severity: 'warning', code: 'ink_warning', message });
    };
    this.#bindExternals();
  }

  /** Есть ли в сюжете узел (knot) с таким именем. */
  hasKnot(name: string): boolean {
    return this.#story.KnotContainerWithName(name) !== null;
  }

  /** Вход в узел: `ChoosePathString`. Счётчики посещений Ink сохраняются между входами. */
  enter(knot: string): void {
    if (!this.hasKnot(knot)) throw new Error(`Узел «${knot}» не найден в сюжете`);
    // Переход движка (новая сцена, узел исхода диспута) обрывает ветку предъявления, если она шла.
    this.#clearPresented();
    this.#run(() => this.#story.ChoosePathString(knot));
  }

  get canContinue(): boolean {
    return this.#story.canContinue;
  }

  /**
   * Следующая строка сюжета или null, если строк больше нет (точка выбора или конец сцены).
   * Пустые строки без тегов пропускаются; строка только из тегов возвращается с пустым текстом.
   */
  nextLine(): StoryLine | null {
    while (this.#story.canContinue) {
      const raw = this.#run(() => this.#story.Continue()) ?? '';
      // Строки кончились — Ink дошёл до точки выбора или до конца сцены: ветка предъявления
      // (с туннелями, которые читают `presented`) доиграна целиком.
      if (!this.#story.canContinue) this.#clearPresented();
      const tags = [...(this.#story.currentTags ?? [])];
      const text = raw.trim();
      if (text === '' && tags.length === 0) continue;
      const parsed = parseLineTags(tags, this.#catalog);
      return { text, tags, commands: parsed.commands, speaker: parsed.speaker, issues: parsed.errors.map(tagIssue) };
    }
    return null;
  }

  /** Текущие выборы. `locked` вычисляется по состоянию на момент вызова. */
  get choices(): readonly ChoiceView[] {
    const story = this.#story;
    const parsed = (this.#choiceTags ??= story.currentChoices.map((choice) =>
      parseChoiceTags(choice.tags ?? [], this.#catalog),
    ));
    return story.currentChoices.map((choice, position) => {
      const tags = parsed[position] ?? parseChoiceTags([], this.#catalog);
      return {
        index: choice.index,
        path: choice.sourcePath,
        text: choice.text.trim(),
        requirements: tags.requirements,
        locked: tags.requirements.some((req) => this.#queries.skillValue(req.skill) < req.value),
        present: tags.present,
        issues: tags.errors.map(tagIssue),
      };
    });
  }

  /** Сцена закончилась: строк и выборов больше нет (Ink дошёл до `-> DONE`). */
  get isFinished(): boolean {
    return !this.#story.canContinue && this.#story.currentChoices.length === 0;
  }

  /** Выбор обычной реплики. Серые реплики и реплики предъявления так выбрать нельзя. */
  choose(index: number): void {
    const choice = this.choices.find((candidate) => candidate.index === index);
    if (choice === undefined) throw new RangeError(`Нет выбора с индексом ${index}`);
    if (choice.present !== null) throw new Error('Реплика предъявления выбирается через presentEvidence');
    if (choice.locked) throw new Error(`Реплика «${choice.text}» недоступна: не выполнены требования параметров`);
    this.#choose(index);
  }

  /**
   * Предъявление улики из инвентаря: реплика `present:<улика>`, иначе `present:*`.
   * Перед выбором id улики записывается в переменную Ink `presented` — её разбирает ветка
   * `present:*` (обычно туннелем `<id>_items`). Стирается переменная, когда ветка доиграна:
   * Ink исполняет её не при выборе, а на следующих Continue (см. nextLine и enter).
   * Бросает исключение, если улики нет в инвентаре, реплик предъявления нет или сработал
   * `present:*`, а переменная `presented` в сюжете не объявлена.
   */
  presentEvidence(evidence: EvidenceId): PresentResolution {
    if (!this.#queries.hasEvidence(evidence)) throw new Error(`Улики «${evidence}» нет в инвентаре`);
    const resolution = resolvePresent(this.choices, evidence);
    if (resolution === null) {
      throw new Error(`Предъявить «${evidence}» нельзя: в точке выбора нет реплики present:${evidence} и present:*`);
    }
    const declared = this.#presentedDeclared;
    if (!declared && resolution.match === 'fallback') {
      throw new Error(
        `Предъявить «${evidence}» через present:* нельзя: в сюжете не объявлена переменная «${PRESENTED_VARIABLE}», ` +
          `по которой ветка узнаёт улику. Добавьте в ink/main.ink строку VAR ${PRESENTED_VARIABLE} = ""`,
      );
    }
    if (declared) this.#story.variablesState.$(PRESENTED_VARIABLE, evidence);
    this.#choose(resolution.choice.index);
    return resolution;
  }

  /** Сериализованное состояние Ink: позиция, переменные, счётчики посещений. */
  saveState(): string {
    return this.#story.state.ToJson();
  }

  loadState(json: string): void {
    this.#story.state.LoadJson(json);
    this.#choiceTags = null;
  }

  /** Сброс состояния Ink к началу (новая игра). */
  reset(): void {
    this.#story.ResetState();
    this.#choiceTags = null;
  }

  /** Сколько раз Ink заходил в узел или стежок (`knot` или `knot.stitch`). */
  visitCount(path: string): number {
    return this.#story.state.VisitCountAtPathString(path) ?? 0;
  }

  /**
   * Узел, из которого пришла последняя выданная строка (последнее исполненное содержимое Ink),
   * а до первой строки — узел текущей позиции. null, если сюжет ещё не запускался.
   */
  get currentKnot(): string | null {
    const state = this.#story.state;
    const path = state.previousPathString ?? state.currentPathString;
    if (path === null) return null;
    return path.split('.')[0] ?? null;
  }

  #choose(index: number): void {
    this.#run(() => this.#story.ChooseChoiceIndex(index));
  }

  /** Объявлена ли в сюжете переменная `presented`. Без неё работают только точные `present:<улика>`. */
  get #presentedDeclared(): boolean {
    return this.#story.variablesState.GlobalVariableExistsWithName(PRESENTED_VARIABLE);
  }

  /** Стирает предъявленную улику: вне ветки `present:*` переменная `presented` пуста (контракт, раздел 4). */
  #clearPresented(): void {
    if (!this.#presentedDeclared) return;
    const variables = this.#story.variablesState;
    if (variables.$(PRESENTED_VARIABLE) !== '') variables.$(PRESENTED_VARIABLE, '');
  }

  /** Выполняет действие inkjs и превращает накопленные ошибки рантайма в исключение. */
  #run<T>(action: () => T): T {
    this.#choiceTags = null;
    this.#pendingErrors = [];
    let result: T;
    try {
      result = action();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new InkRuntimeError([...this.#pendingErrors, message], { cause: error });
    }
    if (this.#pendingErrors.length > 0) {
      const errors = this.#pendingErrors;
      this.#pendingErrors = [];
      throw new InkRuntimeError(errors);
    }
    return result;
  }

  /**
   * Внешние функции привязываются с lookaheadSafe = false. Причина: теги применяются
   * после того, как Continue() вернул строку, а inkjs во время Continue заглядывает
   * дальше строки. Будь функции lookahead-safe, условие следующей строки или выбора
   * (`* {has("slipper")} [...]` сразу после `# give:slipper`) вычислялось бы по
   * состоянию до применения тегов. С false inkjs откатывается к концу строки и
   * вычисляет условие на следующем Continue — уже по обновлённому состоянию.
   * Цена: внешние функции нельзя вызывать в тексте реплики (строковая генерация) —
   * это ловит статическая проверка сценария.
   */
  #bindExternals(): void {
    const story = this.#story;
    const queries = this.#queries;
    const lookaheadSafe = false;

    story.BindExternalFunction(
      'skill',
      (name: unknown): number => {
        const skill = this.#idArgument('skill', name, this.#catalog.skills, 'параметр');
        return skill === null ? SKILL_MIN : queries.skillValue(skill);
      },
      lookaheadSafe,
    );
    story.BindExternalFunction(
      'has',
      (evidence: unknown): number => {
        const id = this.#idArgument('has', evidence, this.#catalog.evidence, 'улика');
        return id !== null && queries.hasEvidence(id) ? 1 : 0;
      },
      lookaheadSafe,
    );
    story.BindExternalFunction(
      'flag',
      (flag: unknown): number => {
        if (typeof flag !== 'string') {
          this.#reportExternal('flag', `ожидалось имя флага строкой, получено ${String(flag)}`);
          return 0;
        }
        return queries.hasFlag(flag) ? 1 : 0;
      },
      lookaheadSafe,
    );
    story.BindExternalFunction('conviction', (): number => queries.conviction(), lookaheadSafe);
    story.BindExternalFunction('composure', (): number => queries.composure(), lookaheadSafe);
    story.BindExternalFunction('defeats', (): number => queries.defeats(), lookaheadSafe);
  }

  #idArgument<const T extends string>(
    fn: ExternalFunctionName,
    value: unknown,
    allowed: readonly T[],
    what: string,
  ): T | null {
    if (typeof value === 'string' && isOneOf(allowed, value)) return value;
    this.#reportExternal(fn, `неизвестный ${what} ${JSON.stringify(value)}`);
    return null;
  }

  #reportExternal(fn: ExternalFunctionName, problem: string): void {
    this.#onIssue({ severity: 'error', code: 'invalid_external_call', message: `${fn}(): ${problem}` });
  }
}
