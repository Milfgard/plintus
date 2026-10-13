import { EventBus, type GameEvents } from '../../src/core/events';
import {
  createInitialState,
  GameStore,
  type DisputeOutcome,
  type DisputeState,
  type GameState,
} from '../../src/core/state';
import { DEFEATS_LIMIT } from '../../src/data/balance';
import type { Catalog } from '../../src/data/catalog';
import { goneFlag } from '../../src/data/characters';
import { EVIDENCE, type EvidenceId } from '../../src/data/evidence';
import { isOneOf } from '../../src/data/ids';
import { parseLookKnot } from '../../src/data/rooms';
import { SKILL_MAX, SKILL_MIN, type SkillId } from '../../src/data/skills';
import { resolvePresent } from '../../src/narrative/choicePoint';
import { InkRunner, type ChoiceView } from '../../src/narrative/InkRunner';
import type { StoryIssue } from '../../src/narrative/issues';
import { SceneDriver, type SceneStep } from '../../src/narrative/SceneDriver';
import { createStoryQueries } from '../../src/narrative/storyQueries';
import { createRng, hashSeed, type Rng } from './random.ts';
import type { FindingSeverity } from './staticCheck.ts';

export interface WalkOptions {
  /** Проходов на каждый узел-вход. */
  readonly runs: number;
  readonly seed: number;
  /** Предел шагов (строк и выборов) одного прохода. */
  readonly maxSteps: number;
  /** Сколько шагов диспута подряд допускается без изменения шкал. */
  readonly maxStepsWithoutProgress: number;
  /**
   * Сколько раз подряд проигрывается диспут после поражения в одном проходе. Состояние Ink
   * и игры между попытками сохраняется: так ловятся реплики через «*», исчезнувшие к повтору.
   * Третье поражение за игру заканчивает её, поэтому больше DEFEATS_LIMIT попыток не бывает.
   */
  readonly disputeAttempts: number;
  readonly catalog: Catalog;
  /** Флаги, которые сценарий ставит или читает: обходчик включает их случайно. */
  readonly flags: readonly string[];
  /** Улики, которые выдаёт каждый узел (`# give:`): до первого посещения узла-входа их у игрока нет. */
  readonly givenEvidence: ReadonlyMap<string, readonly string[]>;
}

export const DEFAULT_WALK_OPTIONS = {
  runs: 200,
  seed: 1,
  maxSteps: 2000,
  maxStepsWithoutProgress: 100,
  disputeAttempts: DEFEATS_LIMIT,
} as const;

/** Узел осмотра проходится дважды подряд: повторный осмотр обыгрывается счётчиком посещений. */
const LOOK_VISITS = 2;

export type WalkFindingCode =
  | StoryIssue['code']
  | 'exception'
  | 'stall'
  | 'too_long'
  | 'stuck'
  /** Третье поражение за игру не увело в концовку `hero_leaves`. */
  | 'defeat_without_ending';

export interface WalkExample {
  /** Номер прохода (с нуля); повторяется тем же --seed. */
  readonly run: number;
  /** Последние события прохода: строки, выборы, предъявления. */
  readonly trail: readonly string[];
}

export interface WalkFinding {
  readonly severity: FindingSeverity;
  readonly code: WalkFindingCode;
  readonly entry: string;
  readonly message: string;
  readonly occurrences: number;
  readonly example: WalkExample;
}

export interface EntryStats {
  readonly entry: string;
  readonly runs: number;
  readonly wins: number;
  readonly losses: number;
  /** Проходы, закончившиеся концовкой игры: у диспута — третьим поражением или финалом. */
  readonly endings: number;
  readonly maxSteps: number;
}

export interface WalkReport {
  readonly findings: readonly WalkFinding[];
  readonly stats: readonly EntryStats[];
}

const TRAIL_LENGTH = 10;

/** Шаг значений параметров: они меняются по 5, пороги `req` кратны 5 (src/narrative/tags.ts). */
const SKILL_STEP = 5;

/** Случайное значение параметра 0–100 с шагом 5: так проверяются все пороги `req`. */
function randomSkillValue(rng: Rng): number {
  return SKILL_MIN + SKILL_STEP * rng.int((SKILL_MAX - SKILL_MIN) / SKILL_STEP + 1);
}

/**
 * Случайное, но достижимое в игре состояние: параметры 0–100 с шагом 5, улики комнат
 * с вероятностью 1/2, часть других философов уже побеждена (их трофей в инвентаре
 * и флаг `<id>_gone` стоит — в игре они появляются только вместе), до двух «чашек чая»
 * (так третье поражение и концовка `hero_leaves` встречаются в проходах). Философ узла-входа
 * не побеждён: иначе диспута бы не было. Проход начинается с первого посещения узла-входа
 * (Ink сброшен), поэтому улики, которые выдаёт сам этот узел, у игрока ещё нет: осмотр
 * холодильника впервые находит квитанцию, которой до него быть не могло.
 */
function randomState(
  rng: Rng,
  catalog: Catalog,
  flags: readonly string[],
  entry: string,
  entryGives: ReadonlySet<string>,
): GameState {
  const skills = Object.fromEntries(catalog.skills.map((skill) => [skill, randomSkillValue(rng)])) as Record<
    SkillId,
    number
  >;
  const defeated = catalog.philosophers.filter((philosopher) => philosopher !== entry && rng.chance(0.5));
  const goneFlags = new Set<string>(catalog.philosophers.map(goneFlag));
  const inventory = catalog.evidence.filter((id) => {
    if (entryGives.has(id)) return false;
    const source = EVIDENCE[id].source;
    switch (source.kind) {
      case 'start':
        return catalog.startingInventory.includes(id);
      case 'trophy':
        return defeated.includes(source.from);
      case 'room':
        return rng.chance(0.5);
    }
  });
  return {
    ...createInitialState(),
    skills,
    inventory,
    flags: [
      ...defeated.map(goneFlag),
      ...flags.filter((flag) => !goneFlags.has(flag) && rng.chance(0.5)),
    ],
    defeats: rng.int(DEFEATS_LIMIT),
  };
}

/** Точка выбора для ключа проб: набор реплик (тексты различают тезисы и повторы). */
function choicePointKey(choices: readonly ChoiceView[]): string {
  return choices.map((choice) => choice.text).join('\u0001');
}

function scalesKey(dispute: DisputeState | null): string {
  return dispute === null ? '' : `${dispute.conviction}/${dispute.composure}`;
}

function shorten(text: string, limit = 70): string {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/** Подтверждение исхода прохода для правила «первая строка узла диспута начинает диспут». */
function disputeStarted(store: GameStore, opponent: string): boolean {
  return store.state.dispute?.opponent === opponent;
}

/**
 * Обходчик: N случайных проходов каждого узла-входа со случайными значениями параметров,
 * инвентарём, флагами и числом поражений. Использует те же GameStore, InkRunner и SceneDriver,
 * что и игра, поэтому переходы на `_win` / `_lose` моделируются ровно так, как их увидит игрок.
 *
 * Ветки туннеля улик различаются по `presented`, поэтому случайного предъявления мало: в каждой
 * точке выбора обходчик пробует предъявить каждую улику инвентаря отдельно (до следующей точки
 * выбора, с откатом). Пара «точка выбора — улика» пробуется один раз на узел-вход: так перебор
 * не растёт с числом проходов, а повторные пробы не дают нового.
 */
export function walkStory(storyJson: string, entries: readonly string[], options: WalkOptions): WalkReport {
  const findings = new Map<string, { -readonly [K in keyof WalkFinding]: WalkFinding[K] }>();
  const stats: EntryStats[] = [];

  let currentEntry = '';
  let currentRun = 0;
  let trail: string[] = [];
  /** Идёт проба улики: её исходы не входят в статистику прохода. */
  let probing = false;
  /** Идёт откат после пробы: точка выбора уже проверена, её проблемы не считаются второй раз. */
  let restoring = false;
  const record = (severity: FindingSeverity, code: WalkFindingCode, message: string): void => {
    if (restoring) return;
    const key = `${currentEntry}|${code}|${message}`;
    const existing = findings.get(key);
    if (existing !== undefined) {
      existing.occurrences += 1;
      return;
    }
    findings.set(key, {
      severity,
      code,
      entry: currentEntry,
      message,
      occurrences: 1,
      example: { run: currentRun, trail: trail.slice(-TRAIL_LENGTH) },
    });
  };
  const onIssue = (issue: StoryIssue): void => record(issue.severity, issue.code, issue.message);

  const store = new GameStore();
  const events = new EventBus<GameEvents>();
  const runner = new InkRunner(storyJson, createStoryQueries(store), { catalog: options.catalog, onIssue });
  const driver = new SceneDriver(runner, store, events, { onIssue });

  /** Исходы диспутов текущего узла-входа в порядке наступления (без проб). */
  const outcomes: DisputeOutcome[] = [];
  events.on('dispute:resolved', ({ outcome }) => {
    if (!probing) outcomes.push(outcome);
  });
  /** Пары «точка выбора — улика», которые уже пробовались на текущем узле-входе. */
  const probed = new Set<string>();

  for (const entry of entries) {
    currentEntry = entry;
    outcomes.length = 0;
    probed.clear();
    let longest = 0;
    let endings = 0;
    const entryGives = new Set(options.givenEvidence.get(entry) ?? []);

    for (let run = 0; run < options.runs; run += 1) {
      currentRun = run;
      trail = [];
      const rng = createRng(hashSeed(options.seed, entry, run));
      driver.reset();
      store.replace(randomState(rng, options.catalog, options.flags, entry, entryGives));
      const steps = walkOnce(entry, rng);
      longest = Math.max(longest, steps);
      if (store.state.ending !== null) endings += 1;
    }

    stats.push({
      entry,
      runs: options.runs,
      wins: outcomes.filter((outcome) => outcome === 'win').length,
      losses: outcomes.filter((outcome) => outcome === 'lose').length,
      endings,
      maxSteps: longest,
    });
  }

  /**
   * Один проход узла-входа. Диспут после поражения повторяется (до disputeAttempts раз),
   * узел осмотра посещается дважды; состояние между повторами не сбрасывается. Третье поражение
   * за игру `_lose` уводит в `ending_hero_leaves` — игра окончена, повторять нечего; если
   * перехода нет, это ошибка сценария.
   */
  function walkOnce(entry: string, rng: Rng): number {
    const isDispute = isOneOf(options.catalog.philosophers, entry);
    const visits = isDispute ? options.disputeAttempts : parseLookKnot(entry) !== null ? LOOK_VISITS : 1;
    let steps = 0;
    for (let visit = 1; visit <= visits; visit += 1) {
      if (visit > 1) trail.push(`— повторный вход в ${entry} (${visit}) —`);
      const resolvedBefore = outcomes.length;
      const scene = walkScene(entry, rng, isDispute);
      steps += scene.steps;
      if (scene.aborted) break;
      const outcome = outcomes.length > resolvedBefore ? outcomes[outcomes.length - 1] : undefined;
      if (!isDispute) continue;
      if (outcome !== 'lose' || store.state.ending !== null) break;
      if (store.state.defeats >= DEFEATS_LIMIT) {
        record(
          'error',
          'defeat_without_ending',
          `Поражение номер ${store.state.defeats} не закончило игру: в узле ${entry}_lose после # dispute:end ` +
            `нужен переход {defeats() >= ${DEFEATS_LIMIT}: -> ending_hero_leaves | -> DONE}`,
        );
        break;
      }
    }
    return steps;
  }

  function walkScene(entry: string, rng: Rng, isDispute: boolean): { steps: number; aborted: boolean } {
    let steps = 0;
    const abort = (): { steps: number; aborted: boolean } => ({ steps, aborted: true });
    try {
      let step: SceneStep = driver.start(entry);
      if (isDispute && !disputeStarted(store, entry)) {
        record(
          'error',
          'dispute_start_missing',
          `Первая строка узла диспута «${entry}» должна нести # dispute:start:${entry}`,
        );
      }

      let lastScales = scalesKey(store.state.dispute);
      let stalled = 0;
      while (step.kind !== 'done') {
        steps += 1;
        if (steps > options.maxSteps) {
          record('error', 'too_long', `Проход не закончился за ${options.maxSteps} шагов — вероятно, бесконечный цикл`);
          return abort();
        }

        if (step.kind === 'line') {
          trail.push(`${step.line.speaker}: ${shorten(step.line.text)}`);
          step = driver.advance();
        } else {
          const { choices } = step;
          const available = choices.filter((choice) => choice.present === null && !choice.locked);
          // Предъявляются улики, для которых в точке выбора есть реплика: в тезисе диспута по контракту —
          // все (present:*). Во вложенной точке (реплики-продолжения) кнопки нет, ходы — только реплики:
          // пока они есть, игрок не застрял. Реплика present:<улика> без present:* уже отмечена проверкой
          // точки выбора (present_without_fallback), повторять её исключениями незачем.
          const presentable = step.canPresent
            ? store.state.inventory.filter((evidence) => resolvePresent(choices, evidence) !== null)
            : [];
          step = probeEvidence(choices, presentable) ?? step;
          const actions = available.length + (presentable.length > 0 ? 1 : 0);
          if (actions === 0) {
            record('error', 'stuck', 'В точке выбора нет ни одного доступного действия — игрок застрял');
            return abort();
          }
          const choice = available[rng.int(actions)];
          if (choice !== undefined) {
            trail.push(`→ [${shorten(choice.text)}]`);
            step = driver.choose(choice.index);
          } else {
            const evidence = rng.pick(presentable);
            trail.push(`⇒ предъявлена улика ${evidence}`);
            step = driver.present(evidence);
          }
        }

        const scales = scalesKey(store.state.dispute);
        stalled = store.state.dispute !== null && scales === lastScales ? stalled + 1 : 0;
        lastScales = scales;
        if (stalled > options.maxStepsWithoutProgress) {
          record(
            'error',
            'stall',
            `Диспут идёт по кругу: ${options.maxStepsWithoutProgress} шагов без изменения Убеждённости и Самообладания`,
          );
          return abort();
        }
      }
    } catch (error) {
      record('error', 'exception', error instanceof Error ? error.message : String(error));
      return abort();
    }
    return { steps, aborted: false };
  }

  /**
   * Пробы предъявления: каждая ещё не пробованная здесь улика предъявляется и доигрывается
   * до следующей точки выбора или конца сцены, затем состояние откатывается к этой точке.
   * Проблемы сценария по пути попадают в отчёт, в примере видна проба. Возвращает шаг
   * после отката (ту же точку выбора) или null, если проб не было.
   */
  function probeEvidence(choices: readonly ChoiceView[], presentable: readonly EvidenceId[]): SceneStep | null {
    const point = choicePointKey(choices);
    const pending = presentable.filter((evidence) => !probed.has(`${point}\u0000${evidence}`));
    if (pending.length === 0) return null;
    const snapshot = driver.checkpoint;
    const mark = trail.length;
    let step: SceneStep | null = null;
    for (const evidence of pending) {
      probed.add(`${point}\u0000${evidence}`);
      trail.push(`⇒ проба: предъявлена улика ${evidence}`);
      probing = true;
      try {
        let probe = driver.present(evidence);
        for (let lines = 0; probe.kind === 'line'; lines += 1) {
          if (lines >= options.maxSteps) {
            record('error', 'too_long', `Ветка предъявления ${evidence} не дошла до точки выбора за ${options.maxSteps} строк`);
            break;
          }
          trail.push(`${probe.line.speaker}: ${shorten(probe.line.text)}`);
          probe = driver.advance();
        }
      } catch (error) {
        record('error', 'exception', error instanceof Error ? error.message : String(error));
      } finally {
        probing = false;
        restoring = true;
        try {
          step = driver.restore(snapshot);
        } finally {
          restoring = false;
          trail.length = mark;
        }
      }
    }
    return step;
  }

  return { findings: [...findings.values()], stats };
}
