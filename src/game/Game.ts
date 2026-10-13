import type { SoundSwitch } from '../audio/SoundBoard';
import type { GameEventBus } from '../core/events';
import type { SaveSlot } from '../core/save';
import type { DisputeOutcome, GameStore } from '../core/state';
import { illustrationPath } from '../data/art';
import { DEFEATS_LIMIT } from '../data/balance';
import { BOSS, goneFlag, type PhilosopherId } from '../data/characters';
import type { EndingId } from '../data/endings';
import { isNoteId, noteInfo } from '../data/notes';
import { disputeRoom, type LocationId } from '../data/rooms';
import type { SceneDriver, SceneStep } from '../narrative/SceneDriver';
import type { PixiApp } from '../render/PixiApp';
import { ApartmentMapScene } from '../scenes/ApartmentMap/ApartmentMapScene';
import { CardScene } from '../scenes/CardScene';
import { DisputeScene } from '../scenes/DisputeScene';
import { EndingScene } from '../scenes/EndingScene';
import { RoomScene } from '../scenes/Room/RoomScene';
import type { Scene } from '../scenes/Scene';
import { SceneManager } from '../scenes/SceneManager';
import { StoryScene } from '../scenes/StoryScene';
import { TitleScene } from '../scenes/TitleScene';
import { Hud } from '../ui/Hud';
import { InputRouter } from '../ui/input';
import {
  finaleRetry,
  destinationAfterDispute,
  disputeStage,
  nextDestination,
  resumedDestination,
  type Destination,
} from './flow';

export interface GameDebug {
  /** `?hotspots`: области хотспотов поверх фонов комнат и координаты под курсором. */
  readonly hotspots: boolean;
}

export interface GameDeps {
  readonly pixi: PixiApp;
  readonly store: GameStore;
  readonly events: GameEventBus;
  readonly driver: SceneDriver;
  /** Автосохранение. */
  readonly saves: SaveSlot;
  /** Звук: кнопка «Звук вкл/выкл» в постоянном ряду кнопок. */
  readonly sound: SoundSwitch;
  readonly debug: GameDebug;
  /** Игра не может продолжаться (сцена не построилась): показать ошибку вместо игры. */
  readonly onFatal: (error: unknown) => void;
}

/**
 * Ход игры: титул, новая игра и продолжение, переходы между сценами по маршруту кампании
 * (flow.ts), автосохранение после каждого осмотра, диспута и перехода между картой и комнатами.
 * Владеет общими частями интерфейса: клавиатурой, игровым слоем (кнопки, панели, уведомления)
 * и менеджером сцен.
 */
export class Game {
  readonly #deps: GameDeps;
  readonly #hud: Hud;
  readonly #scenes: SceneManager;

  constructor(deps: GameDeps) {
    this.#deps = deps;
    const input = new InputRouter(window);
    this.#hud = new Hud({ host: deps.pixi.uiLayer, store: deps.store, events: deps.events, input, sound: deps.sound });
    this.#scenes = new SceneManager(deps.pixi, this.#hud, input);
  }

  start(): Promise<void> {
    return this.#showTitle(null);
  }

  #showTitle(notice: string | null): Promise<void> {
    const load = this.#deps.saves.load();
    let message = notice;
    if (load.status === 'error') {
      console.warn('Сохранение не читается', load.error);
      message ??= `Сохранение не читается и будет перезаписано: ${load.error.message}`;
    }
    return this.#show(
      new TitleScene({
        canContinue: load.status === 'ok',
        notice: message,
        onContinue: () => this.#continue(),
        onNewGame: () => this.#newGame(),
      }),
    );
  }

  #newGame(): void {
    this.#deps.driver.reset();
    this.#hud.reset();
    void this.#go(nextDestination(this.#deps.store.state));
  }

  /** Продолжить с сохранения: обычно оно сделано между сценами — на карте, в комнате или после концовки. */
  #continue(): void {
    const load = this.#deps.saves.load();
    if (load.status !== 'ok') {
      void this.#showTitle(load.status === 'error' ? `Сохранение не читается: ${load.error.message}` : 'Сохранения нет.');
      return;
    }
    const { driver, store } = this.#deps;
    let step: SceneStep;
    try {
      step = driver.restore(load.save.state);
    } catch (error) {
      console.error('Сохранение не подходит к сюжету', error);
      driver.reset();
      void this.#showTitle('Сохранение не подходит к этой версии сюжета. Начните новую игру.');
      return;
    }
    this.#hud.reset();
    if (step.kind === 'done') {
      void this.#go(nextDestination(store.state));
      return;
    }
    // Сохранение посреди сцены: продолжить её с восстановленного шага.
    void this.#go(resumedDestination(store.state, driver.scene), () => step);
  }

  /** Перейти к месту маршрута; `begin` — восстановленный шаг вместо входа в узел. */
  #go(destination: Destination, begin?: () => SceneStep): Promise<void> {
    const { driver, store, events } = this.#deps;
    switch (destination.kind) {
      case 'story':
        return this.#show(
          new StoryScene({
            background: 'title',
            begin: begin ?? (() => driver.start(destination.knot)),
            driver,
            store,
            hud: this.#hud,
            onFinish: () => {
              this.#autosave();
              void this.#go(nextDestination(store.state));
            },
            onError: (error) => this.#fail(error),
          }),
        );
      case 'map':
        this.#moveTo('map');
        return this.#show(
          new ApartmentMapScene({ state: store.state, onEnter: (room) => void this.#go({ kind: 'room', room }) }),
        );
      case 'room': {
        const { room } = destination;
        this.#moveTo(room);
        return this.#show(
          new RoomScene({
            room,
            driver,
            store,
            hud: this.#hud,
            debugHotspots: this.#deps.debug.hotspots,
            resume: begin ?? null,
            onInspected: () => this.#autosave(),
            onDispute: (opponent) => void this.#go({ kind: 'dispute', opponent }),
            onLeave: () => void this.#go({ kind: 'map' }),
            onError: (error) => this.#fail(error),
          }),
        );
      }
      case 'dispute': {
        const { opponent } = destination;
        return this.#show(
          new DisputeScene({
            opponent,
            ...disputeStage(opponent),
            begin: begin ?? (() => driver.start(opponent)),
            driver,
            store,
            events,
            hud: this.#hud,
            onFinish: (outcome) => this.#afterDispute(opponent, outcome),
            onError: (error) => this.#fail(error),
          }),
        );
      }
      case 'defeat':
        return this.#showDefeat(destination.opponent);
      case 'ending':
        return this.#showEnding(destination.ending);
    }
  }

  /** Игрок на карте или в комнате: «Продолжить» вернёт его сюда. */
  #moveTo(location: LocationId): void {
    if (this.#deps.store.setLocation(location)) this.#autosave();
  }

  #afterDispute(opponent: PhilosopherId, outcome: DisputeOutcome | null): void {
    this.#autosave();
    void this.#go(destinationAfterDispute(opponent, outcome, this.#deps.store.state));
  }

  /**
   * Поражение: жилец ушёл пить чай — которая это чашка за игру и подсказка из блокнота;
   * спор можно начать заново сразу или вернуться в комнату. После последней чашки сюда
   * не попадают: Ink из `<id>_lose` уходит в концовку `hero_leaves`.
   */
  #showDefeat(opponent: PhilosopherId): Promise<void> {
    const { store } = this.#deps;
    const noteId = `${opponent}_lost`;
    const note = isNoteId(noteId) && store.hasNote(noteId) ? noteInfo(noteId) : null;
    const room = disputeRoom(opponent);
    return this.#show(
      new CardScene({
        name: 'defeat',
        background: disputeStage(opponent).background,
        illustration: illustrationPath('tea'),
        kicker: null,
        heading: 'Вы ушли пить чай',
        paragraphs: [
          { text: `Чашка ${store.state.defeats} из ${DEFEATS_LIMIT}`, testId: 'defeat-cups' },
          ...(note === null ? [] : [{ text: `Запись в блокноте: ${note.text}` }]),
        ],
        actions: [
          { label: 'Вернуться к спору', testId: 'defeat-retry', onSelect: () => void this.#go({ kind: 'dispute', opponent }) },
          {
            label: room === null ? 'На карту' : 'В комнату',
            testId: 'defeat-leave',
            onSelect: () => void this.#go(room === null ? { kind: 'map' } : { kind: 'room', room }),
          },
        ],
      }),
    );
  }

  /**
   * Экран концовки. С концовки «Жилец уходит» можно вернуться к спору с Сократом, пока не выпиты
   * все чашки чая; с концовки «Все ушли» — если параметров хватает на «Сосуществование» (flow.ts, finaleRetry).
   */
  #showEnding(ending: EndingId): Promise<void> {
    return this.#show(
      new EndingScene({
        ending,
        onTitle: () => void this.#showTitle(null),
        retry: finaleRetry(this.#deps.store.state),
        onRetry: () => this.#retryFinale(),
      }),
    );
  }

  /**
   * Вернуться к последнему спору: как «Вернуться к спору» после чая — из текущего состояния.
   * Навыки, счётчик поражений и запись блокнота остаются, Ink помнит прошлую попытку (`sokrat > 1`).
   * После концовки «Все ушли» старик возвращается за плинтус: флаг его ухода снимается.
   */
  #retryFinale(): void {
    // Концовка больше не итог игры: «Продолжить» должно вести к спору, а не на её экран.
    this.#deps.store.clearEnding();
    this.#deps.store.clearFlag(goneFlag(BOSS));
    this.#autosave();
    void this.#go({ kind: 'dispute', opponent: BOSS });
  }

  /** Сбой исполнения сюжета: сцену продолжать нельзя, игрок возвращается на титул. */
  #fail(error: unknown): void {
    console.error(error);
    this.#deps.driver.reset();
    void this.#show(
      new CardScene({
        name: 'error',
        background: 'title',
        illustration: null,
        kicker: 'Ошибка сюжета',
        heading: 'Сюжет споткнулся',
        paragraphs: [{ text: error instanceof Error ? error.message : String(error) }],
        actions: [{ label: 'На титул', testId: 'card-action', onSelect: () => void this.#showTitle(null) }],
      }),
    );
  }

  #autosave(): void {
    try {
      this.#deps.saves.save(this.#deps.driver.checkpoint);
    } catch (error) {
      console.warn('Автосохранение не удалось', error);
    }
  }

  /** Показать сцену. Если она не построилась (например, не загрузился арт), играть дальше нельзя. */
  #show(scene: Scene): Promise<void> {
    return this.#scenes.show(scene).catch((error: unknown) => this.#deps.onFatal(error));
  }
}
