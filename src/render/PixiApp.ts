import { Application } from 'pixi.js';
import { PointerTracker } from './pointer';

/** Логическое разрешение сцены: все координаты игры задаются в нём. */
export const LOGICAL_WIDTH = 1920;
export const LOGICAL_HEIGHT = 1080;

export interface Viewport {
  /** Множитель логических единиц в CSS-пиксели. */
  readonly scale: number;
  /** Размер сцены на экране в CSS-пикселях. */
  readonly width: number;
  readonly height: number;
}

/** Вписывает сцену 16:9 в доступную область с сохранением пропорций (поля по краям). */
export function fitViewport(availableWidth: number, availableHeight: number): Viewport {
  const scale = Math.min(availableWidth / LOGICAL_WIDTH, availableHeight / LOGICAL_HEIGHT);
  return { scale, width: LOGICAL_WIDTH * scale, height: LOGICAL_HEIGHT * scale };
}

/**
 * Канвас Pixi на весь экран с сохранением 16:9 и DOM-слой интерфейса поверх него.
 * Оба слоя работают в логических координатах 1920×1080: канвас — через разрешение
 * рендерера, DOM — через CSS-трансформацию с тем же масштабом.
 */
export class PixiApp {
  readonly app: Application;
  /** Контейнер сцены 16:9, отцентрированный в окне. */
  readonly frame: HTMLDivElement;
  /** DOM-слой интерфейса: 1920×1080 логических пикселей, масштабируется вместе с канвасом. */
  readonly uiLayer: HTMLDivElement;
  /** Указатель над кадром для параллакса. */
  readonly pointer: PointerTracker;
  readonly #host: HTMLElement;
  readonly #observer: ResizeObserver;

  static async create(host: HTMLElement): Promise<PixiApp> {
    const app = new Application();
    await app.init({
      width: LOGICAL_WIDTH,
      height: LOGICAL_HEIGHT,
      background: '#16130f',
      antialias: true,
      autoDensity: false,
      resolution: 1,
    });
    return new PixiApp(host, app);
  }

  private constructor(host: HTMLElement, app: Application) {
    this.app = app;
    this.#host = host;
    host.classList.add('stage-host');

    this.frame = document.createElement('div');
    this.frame.className = 'stage-frame';
    app.canvas.classList.add('stage-canvas');
    this.uiLayer = document.createElement('div');
    this.uiLayer.className = 'ui-layer';
    this.frame.append(app.canvas, this.uiLayer);
    host.append(this.frame);

    this.pointer = new PointerTracker(this.frame);
    this.#observer = new ResizeObserver(() => this.#layout());
    this.#observer.observe(host);
    this.#layout();
  }

  destroy(): void {
    this.#observer.disconnect();
    this.pointer.dispose();
    this.app.destroy(true, { children: true });
    this.frame.remove();
  }

  #layout(): void {
    const { clientWidth, clientHeight } = this.#host;
    if (clientWidth === 0 || clientHeight === 0) return;
    const viewport = fitViewport(clientWidth, clientHeight);
    this.frame.style.width = `${viewport.width}px`;
    this.frame.style.height = `${viewport.height}px`;
    // Буфер канваса — в физических пикселях экрана, сцена остаётся в логических единицах.
    this.app.renderer.resize(LOGICAL_WIDTH, LOGICAL_HEIGHT, viewport.scale * window.devicePixelRatio);
    this.uiLayer.style.transform = `scale(${viewport.scale})`;
  }
}
