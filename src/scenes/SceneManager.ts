import { Container, type Ticker } from 'pixi.js';
import type { PixiApp } from '../render/PixiApp';
import { Curtain } from '../ui/Curtain';
import { el } from '../ui/dom';
import type { Hud } from '../ui/Hud';
import type { InputRouter } from '../ui/input';
import type { Scene } from './Scene';

interface ActiveScene {
  readonly scene: Scene;
  readonly stage: Container;
  readonly root: HTMLElement;
}

/**
 * Смена сцен с затуханием: занавес закрывается, старая сцена снимается, новая строится
 * и загружает ресурсы, занавес открывается, сцена стартует. Переходы идут строго по очереди;
 * пока идёт переход, клавиши сцене не передаются, а занавес перехватывает указатель.
 * Состояние перехода отражено в атрибутах кадра: `data-scene`, `data-transition`.
 */
export class SceneManager {
  readonly #pixi: PixiApp;
  readonly #layer: HTMLElement;
  readonly #hud: Hud;
  readonly #curtain: Curtain;
  readonly #releaseKeys: () => void;
  readonly #tick = (ticker: Ticker): void => this.#current?.scene.update?.(ticker.deltaMS / 1000);
  #current: ActiveScene | null = null;
  #queue: Promise<void> = Promise.resolve();
  #transitioning = false;

  constructor(pixi: PixiApp, hud: Hud, input: InputRouter) {
    this.#pixi = pixi;
    this.#hud = hud;
    this.#layer = el('div', { className: 'scene-layer' });
    pixi.uiLayer.prepend(this.#layer);
    this.#curtain = new Curtain(pixi.frame);
    this.#releaseKeys = input.push((event) => !this.#transitioning && this.#current?.scene.handleKey(event) === true);
    pixi.app.ticker.add(this.#tick);
  }

  /** Показать сцену после текущего перехода. Ошибка построения сцены возвращается вызывающему. */
  show(scene: Scene): Promise<void> {
    const next = this.#queue.catch(() => undefined).then(() => this.#swap(scene));
    this.#queue = next;
    return next;
  }

  dispose(): void {
    this.#releaseKeys();
    this.#pixi.app.ticker.remove(this.#tick);
    this.#unmount();
  }

  async #swap(scene: Scene): Promise<void> {
    this.#setTransitioning(true);
    await this.#curtain.close();
    this.#hud.setVisible(false);
    this.#unmount();

    const stage = new Container();
    const root = el('div', { className: `scene scene--${scene.name}` });
    this.#pixi.app.stage.addChild(stage);
    this.#layer.append(root);
    this.#current = { scene, stage, root };
    this.#pixi.frame.dataset['scene'] = scene.name;
    await scene.mount({ stage, root, pointer: this.#pixi.pointer });

    this.#hud.setVisible(scene.hud);
    await this.#curtain.open();
    this.#setTransitioning(false);
    scene.start();
  }

  #unmount(): void {
    const current = this.#current;
    if (current === null) return;
    this.#current = null;
    current.scene.dispose();
    current.stage.destroy({ children: true });
    current.root.remove();
  }

  #setTransitioning(value: boolean): void {
    this.#transitioning = value;
    this.#pixi.frame.dataset['transition'] = String(value);
  }
}
