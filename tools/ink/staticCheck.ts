import type { Choice } from 'inkjs/compiler/Parser/ParsedHierarchy/Choice';
import type { Conditional } from 'inkjs/compiler/Parser/ParsedHierarchy/Conditional/Conditional';
import type { Divert } from 'inkjs/compiler/Parser/ParsedHierarchy/Divert/Divert';
import type { BinaryExpression } from 'inkjs/compiler/Parser/ParsedHierarchy/Expression/BinaryExpression';
import type { StringExpression } from 'inkjs/compiler/Parser/ParsedHierarchy/Expression/StringExpression';
import type { FlowBase } from 'inkjs/compiler/Parser/ParsedHierarchy/Flow/FlowBase';
import type { FunctionCall } from 'inkjs/compiler/Parser/ParsedHierarchy/FunctionCall';
import type { ParsedObject } from 'inkjs/compiler/Parser/ParsedHierarchy/Object';
import type { Story as ParsedStory } from 'inkjs/compiler/Parser/ParsedHierarchy/Story';
import type { Tag } from 'inkjs/compiler/Parser/ParsedHierarchy/Tag';
import type { Text } from 'inkjs/compiler/Parser/ParsedHierarchy/Text';
import type { VariableAssignment } from 'inkjs/compiler/Parser/ParsedHierarchy/Variable/VariableAssignment';
import type { VariableReference } from 'inkjs/compiler/Parser/ParsedHierarchy/Variable/VariableReference';
import { outcomeKnot } from '../../src/core/dispute';
import type { Catalog } from '../../src/data/catalog';
import type { PhilosopherId } from '../../src/data/characters';
import { endingKnot } from '../../src/data/endings';
import { isOneOf, isSnakeCaseId } from '../../src/data/ids';
import { parseLookKnot, type HotspotKnotRef } from '../../src/data/rooms';
import { EXTERNAL_FUNCTIONS, PRESENTED_VARIABLE } from '../../src/narrative/InkRunner';
import {
  choiceTagBeforeBracketsError,
  choiceTagOnLineError,
  lineTagInChoiceError,
  parseChoiceTags,
  parseTag,
  type ParsedTag,
  type PresentTarget,
} from '../../src/narrative/tags';
import type { SourceLocation } from './compile.ts';

export type FindingSeverity = 'error' | 'warning';

export interface CheckFinding {
  readonly severity: FindingSeverity;
  readonly message: string;
  readonly location: SourceLocation | null;
}

export interface StaticCheckOptions {
  readonly catalog: Catalog;
  /** Узлы, на которые ссылаются хотспоты комнат (src/data/rooms.ts): они обязаны существовать. */
  readonly hotspotKnots: readonly HotspotKnotRef[];
  /** Переводит имя файла из отладочных данных компилятора в путь относительно корня. */
  readonly resolveFile: (name: string | null) => string | null;
}

export interface StoryFacts {
  /** Все узлы (knot), кроме функций. */
  readonly knots: ReadonlySet<string>;
  /** Узлы, в которые движок входит сам: intro, диспуты, осмотры, концовки. */
  readonly entryKnots: readonly string[];
  /** Флаги, которые сценарий ставит или читает, — для случайных состояний обходчика. */
  readonly flags: readonly string[];
  /** Улики, которые выдаёт узел (`# give:` в нём и его стежках), — для согласованных состояний обходчика. */
  readonly givenEvidence: ReadonlyMap<string, readonly string[]>;
}

export interface StaticCheckResult {
  readonly findings: readonly CheckFinding[];
  readonly facts: StoryFacts;
}

// ---- Доступ к дереву разбора inkjs ----
// Классы дерева живут внутри сборки inkjs/full, поэтому тип узла определяется по typeName.

function children(node: ParsedObject): readonly ParsedObject[] {
  return node.content ?? [];
}

const isChoice = (node: ParsedObject): node is Choice => node.typeName === 'Choice';
const isTag = (node: ParsedObject): node is Tag => node.typeName === 'Tag';
const isText = (node: ParsedObject): node is Text => node.typeName === 'Text';
const isContentList = (node: ParsedObject): boolean => node.typeName === 'ContentList';
const isWeave = (node: ParsedObject): boolean => node.typeName === 'Weave';
const isGather = (node: ParsedObject): boolean => node.typeName === 'Gather';
const isFunctionCall = (node: ParsedObject): node is FunctionCall => node.typeName === 'FunctionCall';
const isDivert = (node: ParsedObject): node is Divert => node.typeName === 'Divert';
const isStringExpression = (node: ParsedObject): node is StringExpression => node.typeName === 'String';
const isKnot = (node: ParsedObject): node is FlowBase => node.typeName === 'Knot';
const isStitch = (node: ParsedObject): node is FlowBase => node.typeName === 'Stitch';
const isConditional = (node: ParsedObject): node is Conditional => node.typeName === 'Conditional';
const isConditionalBranch = (node: ParsedObject | null): boolean => node?.typeName === 'ConditionalSingleBranch';
const isBinaryExpression = (node: ParsedObject): node is BinaryExpression => node.typeName === 'BinaryExpression';
const isVariableReference = (node: ParsedObject): node is VariableReference => node.typeName === 'ref';
/** Объявление (`VAR`, `~ temp`) или присваивание (`~ x = …`) переменной. */
const isVariableAssignment = (node: ParsedObject): node is VariableAssignment =>
  node.typeName === 'VAR' || node.typeName === 'temp' || node.typeName === 'variable assignment';

function walk(node: ParsedObject, visit: (node: ParsedObject) => void): void {
  visit(node);
  for (const child of children(node)) walk(child, visit);
}

function divertTarget(divert: Divert): string | null {
  return divert.target?.dotSeparatedComponents ?? null;
}

/** Узел (knot), которому принадлежит объект; null — объект вне узлов. */
function enclosingKnot(node: ParsedObject | null): FlowBase | null {
  for (let current = node; current !== null; current = current.parent) {
    if (isKnot(current)) return current;
  }
  return null;
}

/** Имя потока для сообщений: `узел.стежок` или `узел`. */
function flowName(node: ParsedObject): string {
  let stitch: string | null = null;
  for (let current: ParsedObject | null = node; current !== null; current = current.parent) {
    if (isStitch(current) && stitch === null) stitch = current.name;
    if (isKnot(current)) return stitch === null ? (current.name ?? '?') : `${current.name ?? '?'}.${stitch}`;
  }
  return stitch ?? '?';
}

/** Разворачивает вложенные ContentList в плоскую последовательность строчного содержимого. */
function flattenInline(nodes: readonly ParsedObject[]): ParsedObject[] {
  return nodes.flatMap((node) => (isContentList(node) ? flattenInline(children(node)) : [node]));
}

// ---- Теги ----

/** Где стоит тег: на строке, до квадратных скобок выбора или внутри них. */
type TagSite = 'line' | 'choiceStart' | 'choiceOnly';

interface FoundTag {
  readonly text: string;
  /** Тег содержит логику Ink (`# tag_{x}`) и статически не проверяется. */
  readonly dynamic: boolean;
  readonly site: TagSite;
  readonly node: ParsedObject;
  /** Выбор, которому принадлежит тег до скобок или в скобках. */
  readonly choice: Choice | null;
}

/**
 * Собирает теги из последовательности узлов вместе с местом, где они стоят.
 * В дереве разбора inkjs тег — пара маркеров Tag(isStart) … Tag(!isStart), между
 * которыми лежит текст тега.
 */
function collectTags(nodes: readonly ParsedObject[], site: TagSite = 'line', choice: Choice | null = null): FoundTag[] {
  const found: FoundTag[] = [];

  const visitSequence = (sequence: readonly ParsedObject[], where: TagSite, owner: Choice | null): void => {
    let open: { text: string; dynamic: boolean; node: ParsedObject } | null = null;
    for (const node of flattenInline(sequence)) {
      if (isTag(node)) {
        if (open !== null) found.push({ ...open, site: where, choice: owner });
        open = node.isStart ? { text: '', dynamic: false, node } : null;
        continue;
      }
      if (open !== null) {
        if (isText(node)) open.text += node.text;
        else open.dynamic = true;
      }
      visitNode(node, where, owner);
    }
    if (open !== null) found.push({ ...open, site: where, choice: owner });
  };

  const visitNode = (node: ParsedObject, where: TagSite, owner: Choice | null): void => {
    if (isChoice(node)) {
      visitSequence(node.startContent ? children(node.startContent) : [], 'choiceStart', node);
      visitSequence(node.choiceOnlyContent ? children(node.choiceOnlyContent) : [], 'choiceOnly', node);
      visitSequence(node.innerContent ? children(node.innerContent) : [], 'line', null);
      return;
    }
    if (isText(node) || isTag(node)) return;
    visitSequence(children(node), where, owner);
  };

  visitSequence(nodes, site, choice);
  return found;
}

/** Текст реплики для сообщений: текст до скобок и в скобках без тегов. */
function choiceLabel(choice: Choice): string {
  const textOf = (list: ParsedObject | null | undefined): string => {
    if (!list) return '';
    let text = '';
    let inTag = false;
    for (const node of flattenInline(children(list))) {
      if (isTag(node)) inTag = node.isStart;
      else if (!inTag && isText(node)) text += node.text;
    }
    return text;
  };
  return `${textOf(choice.startContent)}${textOf(choice.choiceOnlyContent)}`.replace(/\s+/g, ' ').trim();
}

/**
 * Ветки выборов: в Weave содержимое ветки идёт следом за узлом Choice до следующего
 * выбора или сборки (gather) того же уровня.
 */
function choiceBranches(root: ParsedObject): Map<Choice, ParsedObject[]> {
  const branches = new Map<Choice, ParsedObject[]>();
  walk(root, (node) => {
    if (!isWeave(node)) return;
    let current: ParsedObject[] | null = null;
    for (const child of children(node)) {
      if (isChoice(child)) {
        current = [];
        branches.set(child, current);
      } else if (isGather(child)) {
        current = null;
      } else if (current !== null) {
        current.push(child);
      }
    }
  });
  return branches;
}

/**
 * Выборы из многострочных условий `{ - cond: + [..] }`: Ink показывает их вместе с выборами
 * того же уровня. Вложенный уровень (`+ +`) — своя точка выбора, туда не спускаемся.
 */
function conditionalChoices(node: ParsedObject): Choice[] {
  if (isChoice(node)) return [];
  if (isWeave(node)) {
    if (!isConditionalBranch(node.parent)) return [];
    return children(node).flatMap((child) => (isChoice(child) ? [child] : conditionalChoices(child)));
  }
  return children(node).flatMap(conditionalChoices);
}

interface ChoicePoint {
  readonly choices: readonly Choice[];
  /**
   * Точка верхнего уровня стежка или узла: выборы стоят прямо в нём или после его сборки `- (tN)`.
   * Иначе — вложенная точка (`+ +` / `* *` в ветке другого выбора, реплики-продолжения).
   */
  readonly topLevel: boolean;
  /** Точка стоит в корне узла (вступление диспута до первого тезиса), а не в стежке. */
  readonly inKnotRoot: boolean;
}

/**
 * Точки выбора: выборы одного уровня между сборками (gather) — Ink предлагает их вместе.
 * Запасной выбор без текста (`* -> …`) игроку не показывается: точка только из таких не считается.
 *
 * Уровень точки виден по дереву разбора inkjs: выборы и сборки уровня лежат подряд в одном Weave;
 * у верхнего уровня его родитель — сам стежок или узел, а выборы следующего уровня (`+ +`) компилятор
 * выносит в отдельный Weave внутри Weave ветки (Weave.ConstructWeaveHierarchyFromIndentation).
 */
function choicePoints(root: ParsedObject): ChoicePoint[] {
  const points: ChoicePoint[] = [];
  walk(root, (node) => {
    // Ветка условия — часть точки выбора, в которой стоит само условие.
    if (!isWeave(node) || isConditionalBranch(node.parent)) return;
    const topLevel = node.parent !== null && (isKnot(node.parent) || isStitch(node.parent));
    const inKnotRoot = node.parent !== null && isKnot(node.parent);
    let current: Choice[] = [];
    const flush = (): void => {
      if (current.some((choice) => !choice.isInvisibleDefault)) points.push({ choices: current, topLevel, inKnotRoot });
      current = [];
    };
    for (const child of children(node)) {
      if (isGather(child)) flush();
      if (isChoice(child)) current.push(child);
      else current.push(...conditionalChoices(child));
    }
    flush();
  });
  return points;
}

// ---- Переменная presented ----

const isPresentedReference = (node: ParsedObject): boolean =>
  isVariableReference(node) && node.path.length === 1 && node.name === PRESENTED_VARIABLE;

/**
 * Строковые литералы, с которыми сравнивается `presented`: `presented == "slipper"`,
 * `"slipper" != presented` и ветки переключателя `{ presented: - "slipper": … }`.
 * Сравнения не с литералом (с другой переменной) статически не проверяются.
 */
function presentedLiterals(root: ParsedObject): { readonly value: string; readonly node: ParsedObject }[] {
  const found: { value: string; node: ParsedObject }[] = [];
  const literal = (expression: ParsedObject | null, at: ParsedObject): void => {
    if (expression !== null && isStringExpression(expression) && expression.isSingleString) {
      found.push({ value: expression.toString(), node: at });
    }
  };
  walk(root, (node) => {
    if (isBinaryExpression(node) && (node.opName === '==' || node.opName === '!=')) {
      const { leftExpression: left, rightExpression: right } = node;
      if (isPresentedReference(left)) literal(right, node);
      else if (isPresentedReference(right)) literal(left, node);
    }
    // У условия без проверяемого значения (`{ - cond: … }`) начального выражения нет.
    const initial: ParsedObject | null | undefined = isConditional(node) ? node.initialCondition : null;
    if (isConditional(node) && initial != null && isPresentedReference(initial)) {
      for (const branch of node.branches) {
        if (branch.matchingEquality && !branch.isElse) literal(branch.ownExpression, branch.ownExpression ?? branch);
      }
    }
  });
  return found;
}

// ---- Внешние функции ----

interface CallContext {
  /** Внутри текста реплики (до скобок или в скобках) — там идёт строковая генерация. */
  readonly inChoiceText: boolean;
  /** Внутри строкового выражения `"...{f()}..."`. */
  readonly inString: boolean;
}

function visitCalls(
  node: ParsedObject,
  context: CallContext,
  onCall: (call: FunctionCall, context: CallContext) => void,
): void {
  if (isChoice(node)) {
    const condition = node.condition;
    if (condition !== null) visitCalls(condition, context, onCall);
    const textContext = { ...context, inChoiceText: true };
    if (node.startContent) visitCalls(node.startContent, textContext, onCall);
    if (node.choiceOnlyContent) visitCalls(node.choiceOnlyContent, textContext, onCall);
    if (node.innerContent) visitCalls(node.innerContent, context, onCall);
    return;
  }
  if (isFunctionCall(node)) onCall(node, context);
  const next = isStringExpression(node) ? { ...context, inString: true } : context;
  for (const child of children(node)) visitCalls(child, next, onCall);
}

/** Туннель разбора улик диспута (контракт, раздел 6). */
function itemsKnot(philosopher: PhilosopherId): string {
  return `${philosopher}_items`;
}

/** Строковый литерал единственного аргумента: `has("slipper")` → "slipper". */
function literalArgument(call: FunctionCall): string | null {
  const argument = call.args[0];
  if (argument === undefined || !isStringExpression(argument) || !argument.isSingleString) return null;
  return argument.toString();
}

/**
 * Статическая проверка сценария: теги и их место, id по справочникам, вызовы внешних
 * функций, переменная `presented`, обязательные узлы, правила диспута (`present:*` в каждой
 * точке выбора верхнего уровня, `+` и `*`, явный переход в `_win`), отсутствие `-> END`.
 */
export function staticCheck(parsed: ParsedStory, options: StaticCheckOptions): StaticCheckResult {
  const { catalog } = options;
  const findings: CheckFinding[] = [];
  const locate = (node: ParsedObject): SourceLocation | null => {
    const meta = node.debugMetadata;
    return meta === null ? null : { file: options.resolveFile(meta.fileName), line: meta.startLineNumber };
  };
  const report = (severity: FindingSeverity, message: string, node: ParsedObject | null): void => {
    findings.push({ severity, message, location: node === null ? null : locate(node) });
  };
  const error = (message: string, node: ParsedObject | null): void => report('error', message, node);
  const warning = (message: string, node: ParsedObject | null): void => report('warning', message, node);

  // ---- Теги ----
  const flagsSet = new Set<string>();
  const evidenceGiven = new Set<string>(catalog.startingInventory);
  const endingsUsed = new Map<string, ParsedObject>();
  const choiceTags = new Map<Choice, { texts: string[]; node: ParsedObject }>();
  /** Разобранные корректные статические теги по узлу-маркеру — для анализа веток выбора. */
  const parsedTags = new Map<ParsedObject, ParsedTag>();

  for (const tag of collectTags([parsed])) {
    const text = tag.text.trim();
    if (tag.dynamic) {
      warning(`Динамический тег «# ${text}…» статически не проверяется — его проверит только обходчик`, tag.node);
      continue;
    }
    const result = parseTag(text, catalog);
    if (!result.ok) {
      error(result.error.message, tag.node);
      continue;
    }
    parsedTags.set(tag.node, result.tag);
    const { context, command } = result.tag;
    if (tag.site === 'line' && context === 'choice') error(choiceTagOnLineError(text).message, tag.node);
    if (tag.site === 'choiceStart' && context === 'choice') error(choiceTagBeforeBracketsError(text).message, tag.node);
    if (tag.site === 'choiceOnly' && context === 'line') error(lineTagInChoiceError(text).message, tag.node);

    if (context === 'choice' && tag.choice !== null) {
      const entry = choiceTags.get(tag.choice) ?? { texts: [], node: tag.node };
      entry.texts.push(text);
      choiceTags.set(tag.choice, entry);
    }
    if (command.kind === 'flag') flagsSet.add(command.flag);
    if (command.kind === 'give') evidenceGiven.add(command.evidence);
    if (command.kind === 'ending' && !endingsUsed.has(command.ending)) endingsUsed.set(command.ending, tag.node);
  }

  // Сочетания тегов одной реплики: два present, present вместе с req, повтор req.
  // Обязательный present:* пишется через «+», иначе при возврате в точку выбора его не будет.
  /** Цели предъявления реплик — для правил точки выбора и переменной presented. */
  const presentTargets = new Map<Choice, { target: PresentTarget; node: ParsedObject }>();
  for (const [choice, { texts, node }] of choiceTags) {
    const parsedChoice = parseChoiceTags(texts, catalog);
    for (const problem of parsedChoice.errors) error(problem.message, node);
    if (parsedChoice.present !== null) presentTargets.set(choice, { target: parsedChoice.present, node });
    if (parsedChoice.present?.kind === 'any' && choice.onceOnly) {
      error('Реплика # present:* должна быть через «+»: одноразовая исчезнет после первого предъявления', node);
    }
  }
  const presentsAny = (choice: Choice): boolean => presentTargets.get(choice)?.target.kind === 'any';

  // ---- Переменная presented (контракт, раздел 4) ----
  // Ветка present:* узнаёт улику по presented: без объявления движок не может её туда записать.
  // Заполняет переменную только движок, сценарий её лишь читает.
  let presentedDeclared = false;
  walk(parsed, (node) => {
    if (!isVariableAssignment(node) || node.variableName !== PRESENTED_VARIABLE) return;
    if (node.typeName === 'VAR') {
      presentedDeclared = true;
      return;
    }
    error(
      `Переменную ${PRESENTED_VARIABLE} заполняет движок (id предъявленной улики): сценарий её только читает, ` +
        'присваивать и объявлять через temp нельзя',
      node,
    );
  });
  const firstFallback = [...presentTargets.values()].find(({ target }) => target.kind === 'any');
  if (firstFallback !== undefined && !presentedDeclared) {
    error(
      `Есть реплики # present:*, а глобальной переменной ${PRESENTED_VARIABLE} нет: объявите в ink/main.ink ` +
        `VAR ${PRESENTED_VARIABLE} = "" — по ней ветка present:* узнаёт предъявленную улику`,
      firstFallback.node,
    );
  }
  for (const { value, node } of presentedLiterals(parsed)) {
    if (value === '' || isOneOf(catalog.evidence, value)) continue;
    error(
      `Неизвестная улика в сравнении с ${PRESENTED_VARIABLE}: «${value}». Допустимые: ${catalog.evidence.join(', ')}`,
      node,
    );
  }

  // ---- Внешние функции ----
  const flagsRead = new Map<string, ParsedObject>();
  const evidenceRead = new Map<string, ParsedObject>();
  visitCalls(parsed, { inChoiceText: false, inString: false }, (call, context) => {
    const name = call.name;
    if (!isOneOf(EXTERNAL_FUNCTIONS, name)) return;
    if (context.inChoiceText || context.inString) {
      error(
        `Внешняя функция ${name}() в тексте реплики или строковом выражении: inkjs не может вызвать её ` +
          `во время генерации текста. Вычислите значение заранее (~ temp x = ${name}(...)) ` +
          'или перенесите проверку в условие выбора: * {…} [Текст]',
        call,
      );
    }
    const value = literalArgument(call);
    if (value === null) return;
    if (name === 'skill' && !isOneOf(catalog.skills, value)) {
      error(`skill("${value}"): неизвестный параметр. Допустимые: ${catalog.skills.join(', ')}`, call);
    }
    if (name === 'has') {
      if (!isOneOf(catalog.evidence, value)) error(`has("${value}"): неизвестная улика`, call);
      else if (!evidenceRead.has(value)) evidenceRead.set(value, call);
    }
    if (name === 'flag') {
      if (!isSnakeCaseId(value)) error(`flag("${value}"): имя флага должно быть в snake_case`, call);
      else if (!flagsRead.has(value)) flagsRead.set(value, call);
    }
  });

  for (const [flag, node] of flagsRead) {
    if (!flagsSet.has(flag)) warning(`Флаг «${flag}» читается, но нигде не ставится тегом # flag:${flag}`, node);
  }
  for (const [evidence, node] of evidenceRead) {
    if (!evidenceGiven.has(evidence)) {
      warning(`Улика «${evidence}» проверяется has(), но нигде не выдаётся тегом # give:${evidence}`, node);
    }
  }

  // ---- -> END ----
  walk(parsed, (node) => {
    if (isDivert(node) && node.isEnd) error('-> END не используется: сцена заканчивается -> DONE', node);
  });

  // ---- Узлы ----
  const knotNodes = new Map<string, FlowBase>();
  walk(parsed, (node) => {
    if (isKnot(node) && node.name !== null) knotNodes.set(node.name, node);
  });
  const knots = new Set(knotNodes.keys());

  if (!knots.has('intro')) error('Нет служебного узла intro', null);

  for (const philosopher of catalog.philosophers) {
    const entry = knotNodes.get(philosopher);
    for (const outcome of ['win', 'lose'] as const) {
      const name = outcomeKnot(philosopher, outcome);
      const node = knotNodes.get(name);
      if (entry !== undefined && node === undefined) error(`Для диспута «${philosopher}» нет узла ${name}`, entry);
      if (entry === undefined && node !== undefined) warning(`Узел ${name} есть, а узла диспута «${philosopher}» нет`, node);
    }
    if (entry !== undefined) checkDisputeRules(philosopher, entry);
    const items = knotNodes.get(itemsKnot(philosopher));
    if (items !== undefined) checkItemsTunnel(philosopher, items);
  }

  for (const ending of catalog.endings) {
    const knot = endingKnot(ending);
    if (knots.has(knot)) continue;
    const usage = endingsUsed.get(ending);
    if (usage !== undefined) error(`Тег # ending:${ending} есть, а узла ${knot} нет`, usage);
    else warning(`Служебный узел ${knot} ещё не написан`, null);
  }

  for (const { hotspot, knot } of options.hotspotKnots) {
    if (!knots.has(knot)) error(`Хотспот ${hotspot} ссылается на узел ${knot}, которого нет в сюжете`, null);
  }

  const givenEvidence = new Map<string, string[]>();
  for (const [name, node] of knotNodes) {
    const given = new Set<string>();
    for (const tag of collectTags([node])) {
      const command = parsedTags.get(tag.node)?.command;
      if (command?.kind === 'give') given.add(command.evidence);
    }
    if (given.size > 0) givenEvidence.set(name, [...given]);
  }

  for (const [name, node] of knotNodes) {
    const look = parseLookKnot(name);
    if (look !== null && look.room === null) {
      error(`Узел осмотра «${name}» должен называться look_<комната>_<объект>, комнаты: ${catalog.rooms.join(', ')}`, node);
    }
  }

  /**
   * Узлы, по которым идёт сам спор: узел диспута и всё, куда из него переходят, кроме узлов
   * исхода, туннеля улик `<id>_items`, концовок, других диспутов и функций.
   */
  function disputeFlows(philosopher: PhilosopherId, knot: FlowBase): FlowBase[] {
    const excluded = new Set<string>([
      outcomeKnot(philosopher, 'win'),
      outcomeKnot(philosopher, 'lose'),
      itemsKnot(philosopher),
      ...catalog.endings.map(endingKnot),
      ...catalog.philosophers,
    ]);
    const flows = new Set<FlowBase>([knot]);
    const queue = [knot];
    for (let flow = queue.pop(); flow !== undefined; flow = queue.pop()) {
      walk(flow, (node) => {
        if (!isDivert(node)) return;
        const target = enclosingKnot(node.targetContent);
        if (target === null || target.isFunction || target.name === null) return;
        if (flows.has(target) || excluded.has(target.name)) return;
        flows.add(target);
        queue.push(target);
      });
    }
    return [...flows];
  }

  /**
   * Правила диспута (контракт, разделы 4, 6 и 8): в каждой точке выбора верхнего уровня (тезиса)
   * есть `present:*` — там игрок должен мочь предъявить любую улику; вложенные точки
   * (реплики-продолжения `+ +` / `* *`) от правила освобождены, кнопки предъявления в них нет.
   * Последний тезис заканчивается явным `-> <id>_win`; продвигающие реплики пишутся через «+»,
   * потому что Ink помнит использованные одноразовые выборы и при повторной попытке.
   */
  /**
   * В туннеле улик выбор внутри условной ветки не останавливает поток: Ink выходит из условия,
   * выполняет `->->`, и к репликам примешивается точка тезиса. Разговор о вещи в несколько ходов
   * пишется в стежке туннеля (`= <item>_q`), куда ветка условия переходит явно.
   */
  function checkItemsTunnel(philosopher: PhilosopherId, knot: FlowBase): void {
    walk(knot, (node) => {
      if (!isChoice(node)) return;
      let inBranch = false;
      for (let current = node.parent; current !== null && current !== knot; current = current.parent) {
        if (isStitch(current)) return;
        if (isConditionalBranch(current)) inBranch = true;
      }
      if (inBranch) {
        error(
          `Туннель «${itemsKnot(philosopher)}»: выбор «${choiceLabel(node)}» стоит внутри условной ветки и не остановит поток. ` +
            'Вынесите разговор о вещи в стежок туннеля (= <item>_q) и перейдите в него из ветки',
          node,
        );
      }
    });
  }

  function checkDisputeRules(philosopher: PhilosopherId, knot: FlowBase): void {
    // Если тезисы живут в стежках, точки в корне узла — вступление (реплики знакомства), улики там
    // не предъявляют. Узел без стежков держит тезисы в корне, и правило действует на них.
    let hasStitches = false;
    walk(knot, (node) => {
      if (isStitch(node)) hasStitches = true;
    });
    for (const flow of disputeFlows(philosopher, knot)) {
      for (const point of choicePoints(flow)) {
        if (!point.topLevel || (point.inKnotRoot && hasStitches)) continue;
        const [first] = point.choices;
        if (first === undefined || point.choices.some(presentsAny)) continue;
        error(
          `Диспут «${philosopher}», ${flowName(first)}: в точке выбора нет реплики # present:* (present_missing). ` +
            'В точке выбора тезиса игрок должен мочь предъявить улику — добавьте ' +
            `+ [Предъявить что-то другое # present:*] с туннелем ${itemsKnot(philosopher)}. ` +
            'Реплики-продолжения внутри ветки (+ + / * *) от правила освобождены',
          first,
        );
      }
    }

    const win = outcomeKnot(philosopher, 'win');
    let explicitWin = false;
    walk(knot, (node) => {
      if (isDivert(node) && divertTarget(node) === win) explicitWin = true;
    });
    if (!explicitWin) error(`Диспут «${philosopher}»: последний тезис должен заканчиваться явным -> ${win}`, knot);

    for (const [choice, branch] of choiceBranches(knot)) {
      if (!choice.onceOnly) continue;
      // Небольшие одноразовые эффекты (до −5) в репликах знакомства и продолжениях — задумка:
      // мелочь, которую нельзя «фармить»; правило про «+» касается ходов, продвигающих спор.
      const lowersConviction = collectTags(branch).some((tag) => {
        const parsedTag = parsedTags.get(tag.node);
        return parsedTag?.command.kind === 'conviction' && parsedTag.command.delta < -5;
      });
      let reachesWin = false;
      for (const node of branch) {
        walk(node, (inner) => {
          if (isDivert(inner) && divertTarget(inner) === win) reachesWin = true;
        });
      }
      if (lowersConviction || reachesWin) {
        warning(
          `Продвигающая реплика «${choiceLabel(choice)}» написана через «*»: при повторной попытке ` +
            'диспута её уже не будет. Продвигающие реплики пишутся через «+»',
          choice,
        );
      }
    }
  }

  const entryKnots = [...knots]
    .filter(
      (name) =>
        name === 'intro' ||
        isOneOf(catalog.philosophers, name) ||
        parseLookKnot(name)?.room != null ||
        catalog.endings.some((ending) => endingKnot(ending) === name),
    )
    .sort();

  return {
    findings: sortByLocation(findings),
    facts: { knots, entryKnots, flags: [...new Set([...flagsSet, ...flagsRead.keys()])].sort(), givenEvidence },
  };
}

/** По файлу и строке; находки без места — в конце, в исходном порядке. */
function sortByLocation(findings: readonly CheckFinding[]): CheckFinding[] {
  const key = (finding: CheckFinding): [string, number] => [
    finding.location?.file ?? '￿',
    finding.location?.line ?? Number.MAX_SAFE_INTEGER,
  ];
  return [...findings].sort((a, b) => {
    const [fileA, lineA] = key(a);
    const [fileB, lineB] = key(b);
    return fileA === fileB ? lineA - lineB : fileA < fileB ? -1 : 1;
  });
}
