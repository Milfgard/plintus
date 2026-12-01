// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import type { Graphics } from 'pixi.js';
import type { GameStore } from '../../core/state';
import { backgroundPath, LIGHT_SHAFTS, ROOM_BACKGROUNDS } from '../../data/art';
import type { PhilosopherId } from '../../data/characters';
import { ROOMS, type ApartmentRoomId, type Hotspot } from '../../data/rooms';
import { hotspotAction } from '../../game/access';
import type { SceneDriver, SceneStep } from '../../narrative/SceneDriver';
import { loadTextures } from '../../render/assets';
import { Backdrop, createBottomShade } from '../../render/Backdrop';
import { DustMotes } from '../../render/DustMotes';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../../render/PixiApp';
import { button, el } from '../../ui/dom';
import type { Hud } from '../../ui/Hud';
import { createNarrativeUi, type NarrativeUi } from '../narrativeUi';
import type { Scene, SceneView } from '../Scene';
import { HotspotLayer } from './HotspotLayer';

export interface RoomSceneOptions {
  readonly room: ApartmentRoomId;
  readonly driver: SceneDriver;
  readonly store: GameStore;
  readonly hud: Hud;
  /** Отладка `?hotspots`: области поверх фона и координаты под курсором. */
  readonly debugHotspots: boolean;
  /** Осмотр, прерванный сохранением: продолжить с восстановленного шага; null — комната без осмотра. */
  readonly resume: (() => SceneStep) | null;
  /** Осмотр закончился (узел дошёл до `-> DONE`): время автосохранения. */
  readonly onInspected: () => void;
  readonly onDispute: (opponent: PhilosopherId) => void;
  /** «На карту»: кнопка, Esc или хотспот выхода. */
  readonly onLeave: () => void;
  readonly onError: (error: unknown) => void;
}

/**
 * Комната: фон без параллакса (хотспоты должны лежать точно на предметах) и хотспоты поверх;
 * на кухне и в ванной в луче света кружат пылинки.
 * Щелчок по предмету проигрывает узел осмотра здесь же, поверх комнаты; щелчок по таракану,
 * с которым можно спорить, начинает диспут (смена сцены — в Game). Esc, кнопка и хотспот
 * выхода (дверь кухни, нижняя кромка кадра в ванной и комнате) — на карту.
 */
export class RoomScene implements Scene {
  readonly name = 'room';
  readonly hud = true;
  readonly #options: RoomSceneOptions;
  #hotspots: HotspotLayer | null = null;
  #dust: DustMotes | null = null;
  #ui: NarrativeUi | null = null;
  #shade: Graphics | null = null;
  #chrome: HTMLElement[] = [];
  #leaveButton: HTMLButtonElement | null = null;
  /** Идёт осмотр: хотспоты и выход на карту недоступны. */
  #inspecting = false;
  /** Хотспот, нажатый с клавиатуры: после осмотра фокус возвращается к нему. */
  #refocus: Hotspot | null = null;
  /** Сцена уже уходит (диспут или карта): ввод больше не принимается. */
  #leaving = false;

  constructor(options: RoomSceneOptions) {
    this.#options = options;
  }

  async mount(view: SceneView): Promise<void> {
    const { room, debugHotspots } = this.#options;
    const background = ROOM_BACKGROUNDS[room];
    const path = backgroundPath(background);
    const textures = await loadTextures([path]);
    const backdrop = new Backdrop(textures[path], { parallax: 0 });
    const shaft = LIGHT_SHAFTS[background];
    if (shaft !== undefined) {
      this.#dust = new DustMotes(shaft);
      backdrop.addOverlay(this.#dust.view);
    }
    this.#shade = createBottomShade(520, 0.8);
    this.#shade.alpha = 0;
    view.stage.addChild(backdrop.view, this.#shade);
    view.root.dataset['room'] = room;

    this.#hotspots = new HotspotLayer({
      hotspots: ROOMS[room].hotspots,
      debug: debugHotspots,
      onSelect: (hotspot, byKeyboard) => this.#select(hotspot, byKeyboard),
    });
    this.#hotspots.update(this.#options.store.state);

    this.#leaveButton = button(
      [el('span', { className: 'room-leave-key', text: 'Esc', attrs: { 'aria-hidden': 'true' } }), 'На карту'],
      () => this.#leave(),
      { className: 'room-leave', attrs: { 'data-testid': 'room-leave' } },
    );
    const bar = el('div', { className: 'room-bar' }, [
      el('h1', { className: 'room-title', text: ROOMS[room].name }),
      this.#leaveButton,
    ]);
    const hint = el('p', {
      className: 'room-hint',
      text: 'Щёлкните по предмету, чтобы осмотреть. Где отметка с тараканом, там спорят.',
      attrs: { 'data-testid': 'room-hint' },
    });
    this.#chrome = [bar, hint];
    view.root.append(this.#hotspots.element, bar, hint);
    if (debugHotspots) view.root.append(this.#pointerReadout(view.root));

    this.#ui = createNarrativeUi(view.root, {
      layout: 'story',
      driver: this.#options.driver,
      store: this.#options.store,
      hud: this.#options.hud,
      onFinish: () => this.#finishInspection(),
      onError: this.#options.onError,
    });
  }

  start(): void {
    const resume = this.#options.resume;
    if (resume !== null) this.#beginInspection(null, resume);
  }

  handleKey(event: KeyboardEvent): boolean {
    if (this.#leaving) return false;
    if (this.#inspecting) return this.#ui?.player.handleKey(event) ?? false;
    if (event.key === 'Escape' && !event.repeat) {
      this.#leave();
      return true;
    }
    return false;
  }

  update(deltaSeconds: number): void {
    this.#dust?.update(deltaSeconds);
  }

  dispose(): void {
    this.#ui?.dispose();
    this.#dust?.destroy();
    if (this.#shade !== null) gsap.killTweensOf(this.#shade);
    gsap.killTweensOf(this.#chrome);
  }

  #select(hotspot: Hotspot, byKeyboard: boolean): void {
    if (this.#leaving || this.#inspecting) return;
    const action = hotspotAction(hotspot, this.#options.store.state);
    switch (action.kind) {
      case 'exit':
        this.#leave();
        return;
      case 'dispute':
        this.#leaving = true;
        this.#options.onDispute(action.opponent);
        return;
      case 'look': {
        const { driver } = this.#options;
        this.#beginInspection(byKeyboard ? hotspot : null, () => driver.start(action.knot));
        return;
      }
    }
  }

  #beginInspection(refocus: Hotspot | null, begin: () => SceneStep): void {
    this.#inspecting = true;
    this.#refocus = refocus;
    this.#setBusy(true);
    this.#ui?.player.begin(begin);
  }

  #finishInspection(): void {
    this.#inspecting = false;
    this.#ui?.dialog.hide();
    this.#hotspots?.update(this.#options.store.state);
    this.#setBusy(false);
    if (this.#refocus !== null) this.#hotspots?.focus(this.#refocus);
    this.#options.onInspected();
  }

  /** Осмотр поверх комнаты: затемнение под окном диалога, хотспоты и выход на карту выключены. */
  #setBusy(busy: boolean): void {
    this.#hotspots?.setEnabled(!busy);
    if (this.#leaveButton !== null) this.#leaveButton.disabled = busy;
    if (this.#shade !== null) gsap.to(this.#shade, { alpha: busy ? 1 : 0, duration: 0.35, ease: 'sine.inOut' });
    gsap.to(this.#chrome, { opacity: busy ? 0 : 1, duration: 0.25 });
  }

  #leave(): void {
    if (this.#leaving || this.#inspecting) return;
    this.#leaving = true;
    this.#options.onLeave();
  }

  /** Отладка: координаты кадра под курсором — по ним подгоняются области хотспотов. */
  #pointerReadout(root: HTMLElement): HTMLElement {
    const readout = el('div', { className: 'hotspot-readout', attrs: { 'data-testid': 'hotspot-readout' }, text: 'x —, y —' });
    root.addEventListener('pointermove', (event) => {
      const rect = root.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const x = Math.round(((event.clientX - rect.left) / rect.width) * LOGICAL_WIDTH);
      const y = Math.round(((event.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT);
      readout.textContent = `x ${x}, y ${y}`;
    });
    return readout;
  }
}
