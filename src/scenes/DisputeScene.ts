// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import type { Texture } from 'pixi.js';
import type { GameEventBus } from '../core/events';
import type { DisputeOutcome, GameState, GameStore } from '../core/state';
import {
  backgroundPath,
  LIGHT_SHAFTS,
  PORTRAIT_FLOOR,
  PORTRAIT_STAGING,
  portraitPath,
  type BackgroundId,
  type CameraShot,
} from '../data/art';
import { CHARACTERS, EMOTION_IDS, type EmotionId, type PhilosopherId } from '../data/characters';
import type { SceneDriver, SceneStep } from '../narrative/SceneDriver';
import { loadTextures } from '../render/assets';
import { Backdrop, createBottomShade } from '../render/Backdrop';
import { DustMotes } from '../render/DustMotes';
import type { PointerTracker } from '../render/pointer';
import { Portrait } from '../render/Portrait';
import { el } from '../ui/dom';
import { ComposureGauge, ConvictionGauge } from '../ui/Gauges';
import type { Hud } from '../ui/Hud';
import { createNarrativeUi, type NarrativeUi } from './narrativeUi';
import type { Scene, SceneView } from './Scene';

export interface DisputeSceneOptions {
  readonly opponent: PhilosopherId;
  /** Фон комнаты таракана. */
  readonly background: BackgroundId;
  /** Камера на фоне (сцена за плинтусом); null — фон как есть. */
  readonly camera: CameraShot | null;
  /** Вход в узел диспута (`driver.start(opponent)`) или восстановленный шаг. */
  readonly begin: () => SceneStep;
  readonly driver: SceneDriver;
  readonly store: GameStore;
  readonly events: GameEventBus;
  readonly hud: Hud;
  /** Сцена закончилась; исход — из `dispute:ended` (null, если диспут закрыт без исхода). */
  readonly onFinish: (outcome: DisputeOutcome | null) => void;
  readonly onError: (error: unknown) => void;
}

/** Длительность наезда камеры в начале сцены, секунды. */
const CAMERA_SECONDS = 2.4;

/**
 * Сцена диспута: фон комнаты с параллаксом (на кухне и в ванной — с пылинками в луче света),
 * затемнение под окном диалога, крупный портрет таракана справа на полу сцены, шкалы сверху,
 * реплики над окном диалога.
 * Шкалы и эмоция следуют за хранилищем; начало и конец диспута — события шины:
 * таракан входит при `dispute:started` и уходит при победе. За плинтусом камера наезжает
 * на щель и затемняет кадр вокруг неё. Если после диспута сюжет
 * продолжается (концовка), он доигрывается здесь же, без шкал.
 */
export class DisputeScene implements Scene {
  readonly name = 'dispute';
  readonly hud = true;
  readonly #options: DisputeSceneOptions;
  readonly #conviction = new ConvictionGauge();
  readonly #composure = new ComposureGauge();
  readonly #gauges = el('div', { className: 'dispute-gauges' }, [this.#composure.element, this.#conviction.element]);
  #backdrop: Backdrop | null = null;
  #dust: DustMotes | null = null;
  #portrait: Portrait | null = null;
  #pointer: PointerTracker | null = null;
  #ui: NarrativeUi | null = null;
  #outcome: DisputeOutcome | null = null;
  readonly #unsubscribe: (() => void)[] = [];

  constructor(options: DisputeSceneOptions) {
    this.#options = options;
    this.#gauges.hidden = true;
  }

  async mount(view: SceneView): Promise<void> {
    const { opponent } = this.#options;
    const background = backgroundPath(this.#options.background);
    const portraits = EMOTION_IDS.map((emotion) => portraitPath(opponent, emotion));
    const textures = await loadTextures([background, ...portraits]);
    const byEmotion = Object.fromEntries(
      EMOTION_IDS.map((emotion) => [emotion, textures[portraitPath(opponent, emotion)]]),
    ) as Record<EmotionId, Texture>;

    this.#backdrop = new Backdrop(textures[background], { parallax: 14, camera: this.#options.camera });
    const shaft = LIGHT_SHAFTS[this.#options.background];
    if (shaft !== undefined) {
      this.#dust = new DustMotes(shaft);
      this.#backdrop.addOverlay(this.#dust.view);
    }
    this.#portrait = new Portrait(byEmotion, { ...PORTRAIT_STAGING[opponent], floor: PORTRAIT_FLOOR });
    // Затемнение — под портретом: оно для читаемости текста слева, фигура остаётся яркой.
    view.stage.addChild(this.#backdrop.view, createBottomShade(470, 0.82), this.#portrait.view);
    this.#pointer = view.pointer;
    this.#conviction.setOwner(CHARACTERS[opponent].name);
    view.root.append(this.#gauges);
    this.#ui = createNarrativeUi(view.root, {
      layout: 'dispute',
      driver: this.#options.driver,
      store: this.#options.store,
      hud: this.#options.hud,
      onFinish: () => this.#options.onFinish(this.#outcome),
      onError: this.#options.onError,
    });
  }

  start(): void {
    const { store, events } = this.#options;
    this.#unsubscribe.push(
      store.subscribe((state, previous) => this.#sync(state, previous)),
      events.on('dispute:started', () => this.#onStarted()),
      events.on('dispute:ended', ({ outcome }) => this.#onEnded(outcome)),
    );
    // Восстановление посреди диспута: таракан уже на месте, шкалы видны, камера наехала.
    const resumed = store.state.dispute !== null;
    if (resumed) this.#onStarted(false);
    void this.#backdrop?.playCamera(resumed ? 0 : CAMERA_SECONDS);
    this.#ui?.player.begin(this.#options.begin);
  }

  handleKey(event: KeyboardEvent): boolean {
    return this.#ui?.player.handleKey(event) ?? false;
  }

  update(deltaSeconds: number): void {
    this.#dust?.update(deltaSeconds);
    const pointer = this.#pointer;
    if (pointer === null) return;
    this.#backdrop?.update(pointer, deltaSeconds);
    this.#portrait?.update(pointer, deltaSeconds);
  }

  dispose(): void {
    for (const unsubscribe of this.#unsubscribe) unsubscribe();
    this.#unsubscribe.length = 0;
    this.#ui?.dispose();
    this.#backdrop?.dispose();
    this.#dust?.destroy();
    this.#portrait?.destroy();
    this.#conviction.dispose();
    this.#composure.dispose();
    gsap.killTweensOf(this.#gauges.children);
  }

  #onStarted(animate = true): void {
    const dispute = this.#options.store.state.dispute;
    if (dispute === null) return;
    this.#conviction.set(dispute.conviction, false);
    this.#composure.set(dispute.composure, false);
    this.#gauges.hidden = false;
    if (animate) {
      gsap.fromTo(this.#gauges.children, { y: -24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.1, ease: 'power2.out' });
      void this.#portrait?.enter(dispute.emotion);
    } else {
      this.#portrait?.place(dispute.emotion);
    }
  }

  #onEnded(outcome: DisputeOutcome | null): void {
    this.#outcome = outcome;
    gsap.to(this.#gauges.children, {
      y: -24,
      opacity: 0,
      duration: 0.4,
      stagger: 0.08,
      onComplete: () => {
        this.#gauges.hidden = true;
      },
    });
    if (outcome === 'win') void this.#portrait?.leave();
  }

  /** Шкалы и эмоция идут за хранилищем; начало диспута обрабатывает событие. */
  #sync(state: GameState, previous: GameState): void {
    const dispute = state.dispute;
    const before = previous.dispute;
    if (dispute === null || before === null || dispute.opponent !== before.opponent) return;
    if (dispute.emotion !== before.emotion) this.#portrait?.setEmotion(dispute.emotion);
    if (dispute.conviction !== before.conviction) this.#conviction.set(dispute.conviction, true);
    if (dispute.composure !== before.composure) this.#composure.set(dispute.composure, true);
  }
}
