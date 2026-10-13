/**
 * Баланс параметров: «средний игрок» проходит кампанию в естественном порядке и в каждом диспуте
 * берёт лучший доступный ход, «наивный игрок» говорит наугад. Печатает значения параметров перед
 * каждым диспутом, какие реплики с `req` были открыты и закрыты, число поражений и сверяет
 * прогрессию с ориентиром контракта (раздел 7).
 *
 *   npm run ink:balance
 *
 * Игрок моделируется тем же движком, что и игра (GameStore, InkRunner, SceneDriver):
 * - в комнате осматривает каждый предмет, где сейчас не спорят, и осматривает его снова,
 *   пока осмотр что-то даёт и показывает новый текст (книжная полка выдаёт три книги за три осмотра);
 * - после каждой победы один раз осматривает опустевшее место таракана: игра показывает там хотспот
 *   осмотра (отключается `revisit: false` — для сравнения);
 * - «средний игрок» в точке выбора пробует каждый ход до следующей точки выбора, откатывает
 *   состояние и делает лучший: победа, затем наибольшее снижение Убеждённости, затем наименьшая
 *   потеря Самообладания, затем больший рост параметров. Ход — реплика или предъявление улики,
 *   причём каждая улика инвентаря — отдельный ход: ветки туннеля `present:*` различаются по `presented`;
 * - «наивный игрок» не откатывает: наугад жмёт одну из доступных реплик, а в одном ходе
 *   из NAIVE_PRESENT_ODDS предъявляет случайную улику;
 * - после поражения сразу возвращается к спору, как кнопка «Вернуться к спору». Третье поражение
 *   за игру уводит в концовку `hero_leaves`, и кампания на этом кончается.
 *
 * Код выхода 1, если параметры не попадают в ориентир, «средний игрок» хоть раз проиграл,
 * ни один «наивный игрок» не проиграл, по пути встретились ошибки сценария
 * или нарушения контракта (третье поражение не закончило игру).
 */
import { pathToFileURL } from 'node:url';
import { EventBus, type GameEvents } from '../../src/core/events';
import { GameStore, type DisputeOutcome, type DisputeState, type GameState } from '../../src/core/state';
import { DEFEATS_LIMIT } from '../../src/data/balance';
import { BOSS, CHARACTERS, type PhilosopherId } from '../../src/data/characters';
import type { EvidenceId } from '../../src/data/evidence';
import { disputeRoom, itemHotspots, type ApartmentRoomId, type ItemHotspot } from '../../src/data/rooms';
import { SKILL_IDS, SKILL_MAX, SKILL_MIN, SKILL_START, SKILLS, skillCheckLabel, type SkillId } from '../../src/data/skills';
import { hotspotAction, roomAccess } from '../../src/game/access';
import { INTRO_KNOT } from '../../src/game/flow';
import { resolvePresent } from '../../src/narrative/choicePoint';
import { InkRunner } from '../../src/narrative/InkRunner';
import type { StoryIssue } from '../../src/narrative/issues';
import { SceneDriver, type SceneStep } from '../../src/narrative/SceneDriver';
import { createStoryQueries } from '../../src/narrative/storyQueries';
import type { SkillRequirement } from '../../src/narrative/tags';
import { pluralRu } from '../../src/ui/model/plural';
import { compileInk } from './compile.ts';
import { DEFAULT_ENTRY } from './paths.ts';
import { createRng, hashSeed, type Rng } from './random.ts';

export type CampaignStep =
  | { readonly kind: 'inspect'; readonly room: ApartmentRoomId }
  | { readonly kind: 'dispute'; readonly opponent: PhilosopherId };

/**
 * Естественный порядок кампании: кухня, ванная, комната, плинтус (комната открывается после двух уходов).
 * Слабые полемисты идут за сильным соседом по комнате: Эпикур — после Сенеки, Витгенштейн — после Диогена,
 * Ницше — после Сартракана, перед Сократом.
 */
export const NATURAL_ORDER: readonly CampaignStep[] = [
  { kind: 'inspect', room: 'kitchen' },
  { kind: 'dispute', opponent: 'seneca' },
  { kind: 'dispute', opponent: 'epikur' },
  { kind: 'dispute', opponent: 'ryzhiy' },
  { kind: 'inspect', room: 'bathroom' },
  { kind: 'dispute', opponent: 'diogen' },
  { kind: 'dispute', opponent: 'wittgenstein' },
  { kind: 'dispute', opponent: 'berkeley' },
  { kind: 'inspect', room: 'room' },
  { kind: 'dispute', opponent: 'sartrakan' },
  { kind: 'dispute', opponent: 'nietzsche' },
  { kind: 'dispute', opponent: 'sokrat' },
];

export type SkillValues = { readonly [K in SkillId]: number };

export interface SkillTarget {
  /** Каждый параметр перед диспутом не ниже. */
  readonly atLeast: number;
  /** Каждый параметр перед диспутом не выше; null — сверху не ограничен. */
  readonly atMost: number | null;
}

/**
 * Ориентир контракта (раздел 7), проверяется перед соответствующими диспутами: каждый параметр
 * перед Рыжим ≥ 25, перед Диогеном и Беркли ≥ 35, перед Сартраканом ≥ 50, перед Сократом от 60
 * до 90. Потолок перед боссом нужен, потому что с запасом над проверками `req` босса (60–65) они
 * открываются сами собой и теряют смысл. При пяти жильцах он был 80; слабые полемисты (Эпикур,
 * Витгенштейн, Ницше) приносят ещё по победе в каждой комнате, поэтому он поднят до 90.
 * Для самих слабых полемистов ориентира нет.
 */
export const SKILL_TARGETS: { readonly [P in PhilosopherId]?: SkillTarget } = {
  ryzhiy: { atLeast: 25, atMost: null },
  diogen: { atLeast: 35, atMost: null },
  berkeley: { atLeast: 35, atMost: null },
  sartrakan: { atLeast: 50, atMost: null },
  sokrat: { atLeast: 60, atMost: 90 },
};

/** Прогонов «наивного игрока» и их seed: результат воспроизводим. */
export const NAIVE_RUNS = 20;
export const NAIVE_SEED = 1;
/** «Наивный игрок» предъявляет улику в одном ходе из стольких. */
export const NAIVE_PRESENT_ODDS = 8;

/** Предел ходов одной попытки диспута: защита от зацикленного сценария. */
const MAX_MOVES = 60;
/** Предел осмотров одного предмета подряд. */
const MAX_LOOKS = 6;

type Move =
  | { readonly kind: 'choose'; readonly index: number; readonly label: string }
  | { readonly kind: 'present'; readonly evidence: EvidenceId; readonly label: string };

type ChoicesStep = Extract<SceneStep, { kind: 'choices' }>;

/** Итог хода до следующей точки выбора. Ранг: победа > диспут закрыт без поражения > спор идёт > поражение. */
interface Trial {
  readonly rank: number;
  readonly convictionDrop: number;
  readonly composureLoss: number;
  /** Суммарный рост параметров. */
  readonly skillGain: number;
  /** Рост параметра, на который делает упор игрок (`focus`). */
  readonly focusGain: number;
}

/** Реплика с `req`, которую игрок видел в точках выбора диспута. */
export interface ReqReply {
  readonly text: string;
  readonly requirements: readonly SkillRequirement[];
  /** Была доступна хоть в одной точке выбора: значения параметров дотягивали до порогов. */
  readonly open: boolean;
}

export interface DisputeRecord {
  readonly opponent: PhilosopherId;
  /** Значения параметров перед диспутом. */
  readonly skillsBefore: SkillValues;
  /** Реплики с `req` в порядке появления, без повторов. */
  readonly req: readonly ReqReply[];
  readonly attempts: number;
  /** Поражения в этом диспуте («чашки чая»). */
  readonly defeats: number;
  readonly moves: number;
  /** Исход последней попытки; null — диспут закрыт без победы и поражения (концовка «Сосуществование»). */
  readonly outcome: DisputeOutcome | null;
}

export interface BalanceReport {
  /** Сыгранные диспуты; после третьего поражения кампания обрывается. */
  readonly disputes: readonly DisputeRecord[];
  readonly final: { readonly skills: SkillValues };
  /** Поражения за кампанию. */
  readonly defeats: number;
  readonly ending: GameState['ending'];
  readonly issues: readonly StoryIssue[];
  /**
   * Нарушения контракта, после которых кампанию не продолжить: третье поражение за игру
   * не увело в концовку `hero_leaves`. Прогон на таком нарушении обрывается.
   */
  readonly violations: readonly string[];
  /**
   * Узлы осмотра, которые повышают параметр или дают улику и при повторном осмотре с тем же текстом:
   * параметры можно набивать щелчками по одному предмету (нужна проверка счётчика посещений в Ink).
   */
  readonly farmable: readonly string[];
}

function skillsOf(state: GameState): SkillValues {
  return { ...state.skills };
}

function totalSkills(state: GameState): number {
  return SKILL_IDS.reduce((sum, skill) => sum + state.skills[skill], 0);
}

/** Больше нуля — ход `a` лучше. Игрок с упором на параметр растит его первым, но не ценой поражения. */
function compareTrials(a: Trial, b: Trial, focus: SkillId | null): number {
  const safe = Number(a.rank > 0) - Number(b.rank > 0);
  if (focus !== null && (safe !== 0 || a.focusGain !== b.focusGain)) return safe || a.focusGain - b.focusGain;
  return (
    a.rank - b.rank ||
    a.convictionDrop - b.convictionDrop ||
    b.composureLoss - a.composureLoss ||
    a.skillGain - b.skillGain
  );
}

export interface SimulationOptions {
  readonly order?: readonly CampaignStep[];
  /** Параметр, на который игрок делает упор; null — «средний игрок», только лучший ход. */
  readonly focus?: SkillId | null;
  /** После победы осмотреть опустевшее место таракана (по умолчанию — да, как сделает игрок). */
  readonly revisit?: boolean;
}

interface CampaignSettings {
  readonly order: readonly CampaignStep[];
  readonly focus: SkillId | null;
  readonly revisit: boolean;
  /** null — лучший ход с откатом («средний игрок»); генератор — ход наугад («наивный игрок»). */
  readonly rng: Rng | null;
}

/** Что произошло за время действия: исход диспута, его закрытие, последнее состояние шкал. */
interface Watch {
  resolved: DisputeOutcome | null;
  ended: boolean;
  last: DisputeState | null;
}

/** Хотспот, где живёт (жил) таракан. */
function lairHotspot(opponent: PhilosopherId): ItemHotspot | null {
  const room = disputeRoom(opponent);
  return room === null ? null : (itemHotspots(room).find((hotspot) => hotspot.dispute?.opponent === opponent) ?? null);
}

/**
 * Прогон кампании одним игроком. Бросает, если кампанию не пройти вовсе: в точке выбора нет
 * ни одного хода, диспут зациклился, комната по порядку кампании ещё заперта.
 */
function runCampaign(storyJson: string, settings: CampaignSettings): BalanceReport {
  const { order, focus, revisit, rng } = settings;
  const farmable = new Set<string>();
  const issues: StoryIssue[] = [];
  const store = new GameStore();
  const events = new EventBus<GameEvents>();
  const onIssue = (issue: StoryIssue): void => {
    issues.push(issue);
  };
  const driver = new SceneDriver(new InkRunner(storyJson, createStoryQueries(store), { onIssue }), store, events, {
    onIssue,
  });

  // Исход и последнее состояние шкал: после `dispute:end` диспута в хранилище уже нет.
  let watch: Watch = { resolved: null, ended: false, last: null };
  events.on('dispute:resolved', ({ outcome }) => {
    watch.resolved = outcome;
  });
  events.on('dispute:ended', () => {
    watch.ended = true;
  });
  store.subscribe((state) => {
    if (state.dispute !== null) watch.last = state.dispute;
  });

  /** Действие под отдельным наблюдением: события пробного хода не смешиваются с ходом игры. */
  function observe(action: () => void): Watch {
    const outer = watch;
    const inner: Watch = { resolved: null, ended: false, last: store.state.dispute };
    watch = inner;
    try {
      action();
    } finally {
      watch = outer;
    }
    return inner;
  }

  /**
   * Улики, которые сработают в точке выбора: в тезисе диспута по контракту — все (`present:*`).
   * Во вложенной точке (реплики-продолжения) кнопки нет — ходы только репликами.
   */
  function presentable(step: ChoicesStep): EvidenceId[] {
    if (!step.canPresent) return [];
    return store.state.inventory.filter((evidence) => resolvePresent(step.choices, evidence) !== null);
  }

  function replies(step: ChoicesStep): Move[] {
    return step.choices
      .filter((choice) => choice.present === null && !choice.locked)
      .map((choice) => ({ kind: 'choose', index: choice.index, label: choice.text }));
  }

  function presentMove(evidence: EvidenceId): Move {
    return { kind: 'present', evidence, label: `предъявить ${evidence}` };
  }

  function perform(move: Move): SceneStep {
    return move.kind === 'choose' ? driver.choose(move.index) : driver.present(move.evidence);
  }

  /** Ход и строки за ним до следующей точки выбора или конца сцены. */
  function play(move: Move): SceneStep {
    let step = perform(move);
    while (step.kind === 'line') step = driver.advance();
    return step;
  }

  function trial(move: Move): Trial {
    const before = store.state;
    const scales = before.dispute;
    const seen = observe(() => play(move));
    const after: DisputeState | null = store.state.dispute ?? seen.last;
    const rank = seen.resolved === 'win' ? 3 : seen.resolved === 'lose' ? 0 : seen.ended ? 2 : 1;
    return {
      rank,
      convictionDrop: scales === null || after === null ? 0 : scales.conviction - after.conviction,
      composureLoss: scales === null || after === null ? 0 : scales.composure - after.composure,
      skillGain: totalSkills(store.state) - totalSkills(before),
      focusGain: focus === null ? 0 : store.state.skills[focus] - before.skills[focus],
    };
  }

  /**
   * Лучший ход «среднего игрока»: каждая реплика и каждая улика пробуются до следующей точки
   * выбора, после пробы состояние откатывается.
   */
  function bestMove(step: ChoicesStep): Move {
    const moves = [...replies(step), ...presentable(step).map(presentMove)];
    const snapshot = driver.checkpoint;
    let best: { move: Move; trial: Trial } | null = null;
    for (const move of moves) {
      const result = trial(move);
      driver.restore(snapshot);
      if (best === null || compareTrials(result, best.trial, focus) > 0) best = { move, trial: result };
    }
    if (best === null) throw new Error('В точке выбора нет ни одного доступного хода');
    return best.move;
  }

  /**
   * Ход «наивного игрока»: одна из доступных реплик наугад. Улику он предъявляет в одном случае
   * из NAIVE_PRESENT_ODDS: вещь достают с умыслом, а не перебором, иначе модель меряет не споры,
   * а число предметов в кармане.
   */
  function naiveMove(step: ChoicesStep, random: Rng): Move {
    const listed = replies(step);
    const evidence = presentable(step);
    if (listed.length === 0 && evidence.length === 0) throw new Error('В точке выбора нет ни одного доступного хода');
    if (evidence.length > 0 && (listed.length === 0 || random.int(NAIVE_PRESENT_ODDS) === 0)) {
      return presentMove(random.pick(evidence));
    }
    return listed[random.int(listed.length)]!;
  }

  /**
   * Сцена до конца; `onChoices` видит каждую точку выбора, `onLine` — каждую строку.
   * Возвращает число ходов.
   */
  function playScene(
    knot: string,
    onChoices: (step: ChoicesStep) => void,
    onLine: (text: string) => void = () => undefined,
  ): number {
    let step = driver.start(knot);
    let moves = 0;
    while (step.kind !== 'done') {
      if (step.kind === 'line') {
        onLine(step.line.text);
        step = driver.advance();
        continue;
      }
      onChoices(step);
      moves += 1;
      if (moves > MAX_MOVES) throw new Error(`«${knot}»: больше ${MAX_MOVES} ходов — сценарий зациклился`);
      step = perform(rng === null ? bestMove(step) : naiveMove(step, rng));
    }
    return moves;
  }

  /** Осмотр предмета: текст узла и дал ли он что-нибудь (параметр или улику). null — здесь сейчас спорят. */
  function look(hotspot: ItemHotspot): { readonly knot: string; readonly text: string; readonly rewarded: boolean } | null {
    const action = hotspotAction(hotspot, store.state);
    if (action.kind !== 'look') return null;
    const before = store.state;
    const lines: string[] = [];
    playScene(action.knot, () => undefined, (text) => lines.push(text));
    const rewarded = totalSkills(store.state) > totalSkills(before) || store.state.inventory.length > before.inventory.length;
    return { knot: action.knot, text: lines.join('\n'), rewarded };
  }

  /**
   * Осмотреть предмет и смотреть снова, пока осмотр что-то даёт. Перед повтором осмотр пробуется
   * на копии состояния: тот же текст — игрок дальше не смотрит; если такой повтор ещё и награждает,
   * узел отмечается как «набиваемый».
   */
  function lookAround(hotspot: ItemHotspot): void {
    for (let count = 0; count < MAX_LOOKS; count += 1) {
      const result = look(hotspot);
      if (result === null || !result.rewarded) return;
      const snapshot = driver.checkpoint;
      const again = look(hotspot);
      driver.restore(snapshot);
      if (again === null || again.text === result.text) {
        if (again?.rewarded === true) farmable.add(result.knot);
        return;
      }
    }
  }

  function inspect(room: ApartmentRoomId): void {
    const access = roomAccess(room, store.state);
    if (!access.open) throw new Error(`Комната «${room}» ещё заперта: порядок кампании нарушен`);
    for (const hotspot of itemHotspots(room)) lookAround(hotspot);
  }

  /** После победы — один осмотр опустевшего места (если игра не кончилась). */
  function revisitLair(opponent: PhilosopherId): void {
    const hotspot = lairHotspot(opponent);
    if (!revisit || hotspot === null || store.state.ending !== null) return;
    const result = look(hotspot);
    if (result === null) return;
    const snapshot = driver.checkpoint;
    const again = look(hotspot);
    driver.restore(snapshot);
    if (again !== null && again.rewarded && again.text === result.text) farmable.add(result.knot);
  }

  let defeats = 0;
  const violations: string[] = [];

  /**
   * Диспут до победы (или до закрытия без исхода). После поражения игрок сразу возвращается
   * к спору; третье поражение за игру `_lose` обязан увести в концовку `hero_leaves` — если
   * не увёл, это нарушение контракта, и кампания на нём обрывается.
   */
  function dispute(opponent: PhilosopherId): DisputeRecord {
    const skillsBefore = skillsOf(store.state);
    const req = new Map<string, { requirements: readonly SkillRequirement[]; open: boolean }>();
    const onChoices = (step: ChoicesStep): void => {
      for (const choice of step.choices) {
        if (choice.requirements.length === 0) continue;
        const seen = req.get(choice.text);
        req.set(choice.text, { requirements: choice.requirements, open: (seen?.open ?? false) || !choice.locked });
      }
    };
    let outcome: DisputeOutcome | null = null;
    let attempts = 0;
    let lost = 0;
    let moves = 0;
    for (;;) {
      attempts += 1;
      const seen = observe(() => {
        moves += playScene(opponent, onChoices);
      });
      outcome = seen.resolved;
      if (outcome !== 'lose') break;
      lost += 1;
      defeats += 1;
      if (store.state.ending !== null) break;
      if (defeats >= DEFEATS_LIMIT) {
        violations.push(
          `${CHARACTERS[opponent].name}: ${DEFEATS_LIMIT}-е поражение за игру не привело к концовке — ` +
            `в узле ${opponent}_lose нужен переход {defeats() >= ${DEFEATS_LIMIT}: -> ending_hero_leaves | -> DONE}`,
        );
        break;
      }
    }
    if (outcome === 'win') revisitLair(opponent);
    return {
      opponent,
      skillsBefore,
      req: [...req].map(([text, { requirements, open }]) => ({ text, requirements, open })),
      attempts,
      defeats: lost,
      moves,
      outcome,
    };
  }

  playScene(INTRO_KNOT, () => undefined);
  const disputes: DisputeRecord[] = [];
  for (const step of order) {
    if (store.state.ending !== null || violations.length > 0) break;
    if (step.kind === 'inspect') inspect(step.room);
    else disputes.push(dispute(step.opponent));
  }
  return {
    disputes,
    final: { skills: skillsOf(store.state) },
    defeats,
    ending: store.state.ending,
    issues,
    violations,
    farmable: [...farmable].sort(),
  };
}

/** Прогон кампании «средним игроком» (или с упором на параметр). Бросает, если кампания не проходится. */
export function simulateCampaign(storyJson: string, options: SimulationOptions = {}): BalanceReport {
  return runCampaign(storyJson, {
    order: options.order ?? NATURAL_ORDER,
    focus: options.focus ?? null,
    revisit: options.revisit ?? true,
    rng: null,
  });
}

export interface NaiveOptions {
  readonly order?: readonly CampaignStep[];
  readonly revisit?: boolean;
  readonly runs?: number;
  readonly seed?: number;
}

export interface NaiveRun {
  /** Поражения за прогон. */
  readonly defeats: number;
  readonly ending: GameState['ending'];
  /** Диспуты, до которых дошёл игрок (последний — тот, где кончилась игра). */
  readonly disputes: number;
}

export interface NaiveReport {
  readonly seed: number;
  readonly runs: readonly NaiveRun[];
  /** Прогоны, дошедшие до DEFEATS_LIMIT поражений: жилец ушёл. */
  readonly defeated: number;
  /** Нарушения контракта во всех прогонах, без повторов. */
  readonly violations: readonly string[];
}

/** «Наивный игрок»: те же осмотры, но в диспутах — случайные ходы без отката. */
export function simulateNaive(storyJson: string, options: NaiveOptions = {}): NaiveReport {
  const seed = options.seed ?? NAIVE_SEED;
  const violations = new Set<string>();
  const runs = Array.from({ length: options.runs ?? NAIVE_RUNS }, (_, run): NaiveRun => {
    const report = runCampaign(storyJson, {
      order: options.order ?? NATURAL_ORDER,
      focus: null,
      revisit: options.revisit ?? true,
      rng: createRng(hashSeed(seed, 'naive', run)),
    });
    for (const violation of report.violations) violations.add(violation);
    return { defeats: report.defeats, ending: report.ending, disputes: report.disputes.length };
  });
  return { seed, runs, defeated: runs.filter((run) => run.defeats >= DEFEATS_LIMIT).length, violations: [...violations] };
}

export interface FocusResult {
  readonly skill: SkillId;
  /** Параметры перед спором с боссом; null — до босса прогон не дошёл (или его нет в порядке кампании). */
  readonly beforeBoss: SkillValues | null;
  readonly final: SkillValues;
}

/**
 * Пределы параметров: тот же порядок кампании, но игрок в первую очередь берёт ходы, растящие
 * один параметр (без намеренных поражений). Показывает, какие проверки босса вообще достижимы.
 */
export function focusedRuns(storyJson: string, options: SimulationOptions = {}): FocusResult[] {
  return SKILL_IDS.map((skill) => {
    const report = simulateCampaign(storyJson, { ...options, focus: skill });
    const boss = report.disputes.find((record) => record.opponent === BOSS);
    return { skill, beforeBoss: boss?.skillsBefore ?? null, final: report.final.skills };
  });
}

export interface TargetCheck {
  readonly opponent: PhilosopherId;
  readonly target: SkillTarget;
  readonly skills: SkillValues;
  /** Параметры ниже нижней границы. */
  readonly short: readonly SkillId[];
  /** Параметры выше верхней границы. */
  readonly over: readonly SkillId[];
  readonly reached: boolean;
  readonly overshoot: boolean;
}

export function checkTargets(report: BalanceReport): TargetCheck[] {
  return report.disputes.flatMap((record) => {
    const target = SKILL_TARGETS[record.opponent];
    if (target === undefined) return [];
    const skills = record.skillsBefore;
    const short = SKILL_IDS.filter((skill) => skills[skill] < target.atLeast);
    const over = SKILL_IDS.filter((skill) => target.atMost !== null && skills[skill] > target.atMost);
    return [{ opponent: record.opponent, target, skills, short, over, reached: short.length === 0, overshoot: over.length > 0 }];
  });
}

export interface BalanceVerdict {
  readonly ok: boolean;
  /** Нарушения ориентиров, по одному на строку отчёта. */
  readonly problems: readonly string[];
}

/**
 * Ошибки сценария без повторов и сколько раз каждая встретилась: «средний игрок» пробует
 * каждый ход, поэтому одна и та же ошибка всплывает во многих пробах.
 */
function distinctErrors(issues: readonly StoryIssue[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    if (issue.severity === 'error') counts.set(issue.message, (counts.get(issue.message) ?? 0) + 1);
  }
  return counts;
}

/** «1 раз», «3 раза», «5 раз». */
function times(count: number): string {
  return `${count} ${pluralRu(count, 'раз', 'раза', 'раз')}`;
}

function valuesText(skills: SkillValues, list: readonly SkillId[]): string {
  return list.map((skill) => `${SKILLS[skill].name} ${skills[skill]}`).join(', ');
}

/**
 * Сверка с ориентирами: параметры перед диспутами, поражения «среднего» и «наивного» игроков,
 * ошибки сценария и нарушения контракта.
 */
export function judgeBalance(
  report: BalanceReport,
  checks: readonly TargetCheck[],
  naive: NaiveReport,
  order: readonly CampaignStep[] = NATURAL_ORDER,
): BalanceVerdict {
  const problems: string[] = [];
  for (const check of checks) {
    const name = CHARACTERS[check.opponent].name;
    if (!check.reached) problems.push(`${name}: ниже ${check.target.atLeast} — ${valuesText(check.skills, check.short)}`);
    if (check.overshoot) problems.push(`${name}: выше ${check.target.atMost ?? SKILL_MAX} — ${valuesText(check.skills, check.over)}`);
  }
  const played = new Set(report.disputes.map((record) => record.opponent));
  for (const step of order) {
    if (step.kind === 'dispute' && SKILL_TARGETS[step.opponent] !== undefined && !played.has(step.opponent)) {
      problems.push(`${CHARACTERS[step.opponent].name}: «средний игрок» до этого диспута не дошёл`);
    }
  }
  if (report.defeats > 0) problems.push(`«Средний игрок» проиграл ${times(report.defeats)}, ожидание — 0`);
  const total = naive.runs.length;
  if (naive.defeated === 0) {
    problems.push(`Ни один «наивный игрок» из ${total} не проиграл ${times(DEFEATS_LIMIT)}: проиграть невозможно`);
  }
  // Все «наивные» проиграли — это допустимо: с вложенными репликами-продолжениями случайный выбор
  // почти всегда ошибается, а выигрываемость кампании подтверждает «средний игрок» без поражений.
  const errors = distinctErrors(report.issues).size;
  if (errors > 0) problems.push(`Ошибки сценария по пути «среднего игрока»: ${errors} (без повторов)`);
  for (const violation of new Set([...report.violations, ...naive.violations])) problems.push(violation);
  return { ok: problems.length === 0, problems };
}

// ---- Отчёт ----

const OUTCOME_LABEL = { win: 'победа', lose: 'поражение' } as const;
const NAME_WIDTH = 26;
const VALUE_WIDTH = 6;

/** Короткие имена параметров для колонок: «Лог», «Рит». */
const SKILL_COLUMNS = SKILL_IDS.map((skill) => SKILLS[skill].name.slice(0, 3).padStart(VALUE_WIDTH)).join('');

function valueColumns(skills: SkillValues): string {
  return SKILL_IDS.map((skill) => String(skills[skill]).padStart(VALUE_WIDTH)).join('');
}

function shorten(text: string, limit = 72): string {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function targetRange(target: SkillTarget): string {
  return target.atMost === null ? `≥ ${target.atLeast}` : `${target.atLeast}–${target.atMost}`;
}

/** Параметры перед спором с боссом и после кампании — строка сравнения прогонов. */
function bossLine(label: string, report: BalanceReport): string {
  const boss = report.disputes.find((record) => record.opponent === BOSS);
  const before = boss === undefined ? '—'.padStart(VALUE_WIDTH * SKILL_IDS.length) : valueColumns(boss.skillsBefore);
  return `${label.padEnd(NAME_WIDTH)}${before}   после кампании${valueColumns(report.final.skills)}`;
}

export interface BalanceSections {
  readonly checks: readonly TargetCheck[];
  readonly focused: readonly FocusResult[];
  /** Тот же прогон без повторного осмотра опустевших мест. */
  readonly withoutRevisit: BalanceReport;
  readonly naive: NaiveReport;
  readonly verdict: BalanceVerdict;
}

export function formatReport(report: BalanceReport, sections: BalanceSections): string {
  const { checks, focused, withoutRevisit, naive, verdict } = sections;
  const lines = [
    'Баланс параметров: «средний игрок», естественный порядок кампании, лучший ход с откатом',
    `Параметры ${SKILL_MIN}–${SKILL_MAX}, старт ${SKILL_START} (src/data/skills.ts); ` +
      `${DEFEATS_LIMIT}-е поражение за игру — концовка hero_leaves`,
    '',
    `${'Перед диспутом'.padEnd(NAME_WIDTH)}${SKILL_COLUMNS}   req: открыто / закрыто   ходов   поражений   исход`,
  ];
  for (const record of report.disputes) {
    const open = record.req.filter((reply) => reply.open).length;
    const outcome = record.outcome === null ? 'диспут закрыт без победы' : OUTCOME_LABEL[record.outcome];
    const retries = record.attempts > 1 ? `, попыток ${record.attempts}` : '';
    lines.push(
      `${CHARACTERS[record.opponent].name.padEnd(NAME_WIDTH)}${valueColumns(record.skillsBefore)}` +
        `${String(open).padStart(15)} / ${String(record.req.length - open).padEnd(10)}` +
        `${String(record.moves).padStart(5)}${String(record.defeats).padStart(12)}   ${outcome}${retries}`,
    );
    for (const reply of record.req) {
      const labels = reply.requirements.map((requirement) => skillCheckLabel(requirement.skill, requirement.value)).join(' ');
      lines.push(`    ${reply.open ? 'открыта' : 'закрыта'}  ${labels} ${shorten(reply.text)}`);
    }
  }
  lines.push(`${'После кампании'.padEnd(NAME_WIDTH)}${valueColumns(report.final.skills)}`);
  lines.push(
    `Концовка: ${report.ending ?? 'не достигнута'}. Поражений за кампанию: ${report.defeats} (ожидание — 0)`,
  );

  lines.push('', 'Ориентир (каждый параметр перед диспутом):');
  for (const check of checks) {
    const verdictText = !check.reached ? 'НЕ ДОТЯГИВАЕТ' : check.overshoot ? 'ПЕРЕЛЕТАЕТ' : 'в ориентире';
    const values = SKILL_IDS.map((skill) => check.skills[skill]).join(' / ');
    lines.push(
      `  ${CHARACTERS[check.opponent].name.padEnd(NAME_WIDTH - 2)}нужно ${targetRange(check.target).padEnd(10)}` +
        `есть ${values.padEnd(10)}— ${verdictText}`,
    );
  }

  lines.push(
    '',
    'Повторный осмотр опустевших мест после побед — параметры перед спором с боссом:',
    `${''.padEnd(NAME_WIDTH)}${SKILL_COLUMNS}`,
    bossLine('с повторными осмотрами', report),
    bossLine('без повторных осмотров', withoutRevisit),
  );

  lines.push('', `Упор на один параметр (без намеренных поражений), перед спором с боссом (${CHARACTERS[BOSS].name}):`);
  for (const result of focused) {
    const values = result.beforeBoss === null ? 'до босса не дошёл' : valuesText(result.beforeBoss, SKILL_IDS);
    lines.push(`  упор: ${SKILLS[result.skill].name.padEnd(10)} ${values}`);
  }

  const total = naive.runs.length;
  lines.push(
    '',
    `«Наивный игрок»: случайные реплики без отката, ${total} прогонов, seed ${naive.seed}`,
    `  проиграли ${times(DEFEATS_LIMIT)} (концовка hero_leaves): ${naive.defeated} из ${total}` +
      ` — ${naive.defeated > 0 ? 'в ориентире' : 'ВНЕ ОРИЕНТИРА'} (нужно больше 0)`,
    `  поражений по прогонам: ${naive.runs.map((run) => run.defeats).join(' ')}`,
  );

  if (report.farmable.length > 0) {
    lines.push(
      '',
      'Предупреждение: эти осмотры награждают и при повторе с тем же текстом — параметры набиваются щелчками',
      '(нужна проверка счётчика посещений в Ink, как у холодильника):',
      ...report.farmable.map((knot) => `  ${knot}`),
    );
  }
  const errors = distinctErrors(report.issues);
  if (errors.size > 0) {
    lines.push('', `Ошибки сценария по пути (${errors.size} без повторов; подробности — npm run ink:check):`);
    for (const [message, count] of errors) lines.push(`  ${message}${count > 1 ? ` (${times(count)})` : ''}`);
  }

  lines.push('', verdict.ok ? 'Итог: в ориентире' : 'Итог: НАРУШЕНИЯ ОРИЕНТИРОВ');
  for (const problem of verdict.problems) lines.push(`  ${problem}`);
  return lines.map((line) => line.trimEnd()).join('\n');
}

function main(): void {
  const compiled = compileInk(DEFAULT_ENTRY);
  if (!compiled.ok) {
    console.error(`Сюжет не скомпилировался:\n${compiled.messages.map((message) => message.text).join('\n')}`);
    process.exitCode = 1;
    return;
  }
  const report = simulateCampaign(compiled.json);
  const checks = checkTargets(report);
  const naive = simulateNaive(compiled.json);
  const verdict = judgeBalance(report, checks, naive);
  const withoutRevisit = simulateCampaign(compiled.json, { revisit: false });
  console.log(formatReport(report, { checks, focused: focusedRuns(compiled.json), withoutRevisit, naive, verdict }));
  process.exitCode = verdict.ok ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
