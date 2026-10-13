import { DISPUTE_OUTCOMES, outcomeKnot, pendingOutcome } from '../core/dispute';
import type { GameEventBus } from '../core/events';
import { createInitialState, type GameState, type GameStore } from '../core/state';
import type { EvidenceId } from '../data/evidence';
import { applyCommands } from './applyCommands';
import { canPresentAt, validateChoicePoint } from './choicePoint';
import type { ChoiceView, InkRunner, StoryLine } from './InkRunner';
import type { IssueSink, StoryIssue } from './issues';

export type SceneStep =
  /** Показать строку и ждать «дальше» (advance). */
  | { readonly kind: 'line'; readonly line: StoryLine }
  /**
   * Точка выбора: реплики (включая скрытые реплики предъявления) и доступность кнопки
   * «Предъявить улику» — она есть там, где есть реплики предъявления.
   */
  | { readonly kind: 'choices'; readonly choices: readonly ChoiceView[]; readonly canPresent: boolean }
  /** Сцена закончилась (`-> DONE`) или ещё не начиналась. */
  | { readonly kind: 'done' };

const DONE: SceneStep = { kind: 'done' };

export interface SceneDriverOptions {
  /** Получатель проблем сценария: в игре — консоль, в обходчике — отчёт проверки. */
  readonly onIssue?: IssueSink;
}

/**
 * Ход сцены: связывает InkRunner, хранилище и правила диспута. Единственное место,
 * где реализованы переходы движка на `<id>_win` / `<id>_lose`; его используют и игра,
 * и обходчик сценария, поэтому проверка моделирует ровно то, что увидит игрок.
 *
 * Порядок: строка показана → теги применены → игрок нажал «дальше» → если шкала
 * обнулилась, движок уходит в узел исхода, иначе берёт следующую строку.
 * Строка только из тегов применяется сразу, без показа.
 */
export class SceneDriver {
  readonly #runner: InkRunner;
  readonly #store: GameStore;
  readonly #events: GameEventBus;
  readonly #onIssue: IssueSink;
  #step: SceneStep = DONE;
  #scene: string | null = null;
  #checkpoint: GameState;

  constructor(runner: InkRunner, store: GameStore, events: GameEventBus, options: SceneDriverOptions = {}) {
    this.#runner = runner;
    this.#store = store;
    this.#events = events;
    this.#onIssue = options.onIssue ?? (() => undefined);
    this.#checkpoint = store.state;
  }

  get step(): SceneStep {
    return this.#step;
  }

  /** Узел, с которого началась текущая сцена. */
  get scene(): string | null {
    return this.#scene;
  }

  /**
   * Снимок для сохранения: состояние игры и Ink непосредственно перед текущей строкой
   * (теги строки ещё не применены). После загрузки строка будет показана и применена заново.
   * Между сценами — текущее состояние: его меняет и игра (например, переход на карту).
   */
  get checkpoint(): GameState {
    return this.#step.kind === 'done' ? this.#store.state : this.#checkpoint;
  }

  /** Начинает сцену с узла. Предыдущая сцена должна быть закончена. */
  start(knot: string): SceneStep {
    if (this.#step.kind !== 'done') {
      throw new Error(`Нельзя начать «${knot}»: сцена «${this.#scene ?? '?'}» ещё не закончена`);
    }
    this.#runner.enter(knot);
    this.#scene = knot;
    return this.#pull();
  }

  /** Игрок нажал «дальше» после строки. */
  advance(): SceneStep {
    this.#expect('line');
    return this.#pull();
  }

  /** Выбор обычной реплики: сразу ответ сюжета — первая его строка с применёнными тегами. */
  choose(index: number): SceneStep {
    this.#expect('choices');
    this.#runner.choose(index);
    this.#events.emit('choice:made', { evidence: null });
    return this.#pull();
  }

  /** Предъявление улики из инвентаря. */
  present(evidence: EvidenceId): SceneStep {
    this.#expect('choices');
    this.#runner.presentEvidence(evidence);
    this.#events.emit('choice:made', { evidence });
    return this.#pull();
  }

  /** Восстановление из сохранения (контрольной точки). */
  restore(state: GameState): SceneStep {
    this.#store.replace(state);
    if (state.ink === null) this.#runner.reset();
    else this.#runner.loadState(state.ink);
    this.#scene = this.#runner.currentKnot;
    return this.#pull();
  }

  /** Новая игра: начальное состояние, Ink с начала. */
  reset(): void {
    this.#store.replace(createInitialState());
    this.#runner.reset();
    this.#scene = null;
    this.#step = DONE;
    this.#checkpoint = this.#store.state;
  }

  #pull(): SceneStep {
    for (;;) {
      const dispute = this.#store.state.dispute;
      const outcome = pendingOutcome(dispute);
      if (dispute !== null && outcome !== null) {
        this.#store.resolveDispute(outcome);
        this.#events.emit('dispute:resolved', { opponent: dispute.opponent, outcome });
        this.#runner.enter(outcomeKnot(dispute.opponent, outcome));
        continue;
      }

      // Контрольная точка — состояние перед строкой: после загрузки строка покажется и применится заново.
      this.#commitCheckpoint();
      const line = this.#runner.nextLine();
      if (line !== null) {
        this.#detectScriptedOutcome();
        this.#report(line.issues);
        this.#report(applyCommands(line.commands, { store: this.#store, events: this.#events }));
        if (line.text === '') continue;
        return this.#setStep({ kind: 'line', line });
      }

      const choices = this.#runner.choices;
      if (choices.length > 0) {
        this.#report(validateChoicePoint(choices));
        return this.#setStep({ kind: 'choices', choices, canPresent: canPresentAt(choices) });
      }

      this.#finishScene();
      return this.#setStep(DONE);
    }
  }

  /**
   * Ink может сам перейти в узел исхода (`-> seneca_win` после последнего тезиса).
   * Тогда исход фиксируется по узлу, из которого пришла строка, — до применения её тегов,
   * чтобы движок не перешёл в узел исхода повторно и интерфейс узнал результат.
   */
  #detectScriptedOutcome(): void {
    const dispute = this.#store.state.dispute;
    if (dispute === null || dispute.outcome !== null) return;
    const knot = this.#runner.currentKnot;
    const outcome = DISPUTE_OUTCOMES.find((candidate) => outcomeKnot(dispute.opponent, candidate) === knot);
    if (outcome === undefined) return;
    this.#store.resolveDispute(outcome);
    this.#events.emit('dispute:resolved', { opponent: dispute.opponent, outcome });
  }

  /**
   * Конец сцены. Если диспут не закрыт тегом `dispute:end`, это ошибка сценария:
   * о ней сообщается, а диспут закрывается принудительно, чтобы игра не зависла со шкалами.
   */
  #finishScene(): void {
    const dispute = this.#store.state.dispute;
    if (dispute !== null) {
      this.#report([
        {
          severity: 'error',
          code: 'dispute_not_ended',
          message:
            `Сцена «${this.#scene ?? '?'}» дошла до -> DONE внутри диспута с «${dispute.opponent}» ` +
            'без # dispute:end: тезисы закончились раньше шкал',
        },
      ]);
      const ended = this.#store.endDispute();
      this.#events.emit('dispute:ended', { opponent: ended.opponent, outcome: ended.outcome });
    }
    this.#commitCheckpoint();
  }

  #commitCheckpoint(): void {
    this.#store.setInkState(this.#runner.saveState());
    this.#checkpoint = this.#store.state;
  }

  #setStep(step: SceneStep): SceneStep {
    this.#step = step;
    return step;
  }

  #expect(kind: SceneStep['kind']): void {
    if (this.#step.kind !== kind) {
      throw new Error(`Действие недоступно: ожидался шаг «${kind}», текущий — «${this.#step.kind}»`);
    }
  }

  #report(issues: readonly StoryIssue[]): void {
    for (const issue of issues) this.#onIssue(issue);
  }
}
