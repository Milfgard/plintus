import type { GameStore } from '../core/state';
import { backgroundPath, type BackgroundId } from '../data/art';
import type { SceneDriver, SceneStep } from '../narrative/SceneDriver';
import { loadTextures } from '../render/assets';
import { Backdrop, createBottomShade } from '../render/Backdrop';
import type { PointerTracker } from '../render/pointer';
import type { Hud } from '../ui/Hud';
import { createNarrativeUi, type NarrativeUi } from './narrativeUi';
import type { Scene, SceneView } from './Scene';

export interface StorySceneOptions {
  readonly background: BackgroundId;
  /** Вход в узел (`driver.start(knot)`) или восстановленный шаг. */
  readonly begin: () => SceneStep;
  readonly driver: SceneDriver;
  readonly store: GameStore;
  readonly hud: Hud;
  readonly onFinish: () => void;
  readonly onError: (error: unknown) => void;
}

/**
 * Сцена сюжета без комнаты и диспута: фон и окно диалога по центру. Проигрывает узел
 * до `-> DONE` — вступление (реплики и предъявление тоже поддержаны). Осмотр комнат
 * идёт поверх комнаты, в RoomScene.
 */
export class StoryScene implements Scene {
  readonly name = 'story';
  readonly hud = true;
  readonly #options: StorySceneOptions;
  #backdrop: Backdrop | null = null;
  #pointer: PointerTracker | null = null;
  #ui: NarrativeUi | null = null;

  constructor(options: StorySceneOptions) {
    this.#options = options;
  }

  async mount(view: SceneView): Promise<void> {
    const path = backgroundPath(this.#options.background);
    const textures = await loadTextures([path]);
    this.#backdrop = new Backdrop(textures[path], { parallax: 12, dim: 0.12 });
    view.stage.addChild(this.#backdrop.view, createBottomShade(520, 0.8));
    this.#pointer = view.pointer;
    this.#ui = createNarrativeUi(view.root, { ...this.#options, layout: 'story' });
  }

  start(): void {
    this.#ui?.player.begin(this.#options.begin);
  }

  handleKey(event: KeyboardEvent): boolean {
    return this.#ui?.player.handleKey(event) ?? false;
  }

  update(deltaSeconds: number): void {
    if (this.#pointer !== null) this.#backdrop?.update(this.#pointer, deltaSeconds);
  }

  dispose(): void {
    this.#ui?.dispose();
  }
}
