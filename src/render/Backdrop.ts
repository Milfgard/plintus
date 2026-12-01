// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import { Container, FillGradient, Graphics, Sprite, Texture } from 'pixi.js';
import type { CameraShot } from '../data/art';
import type { Point } from '../data/rooms';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './PixiApp';
import { approach, type PointerTracker } from './pointer';

export interface BackdropOptions {
  /** Наибольший сдвиг фона от указателя, логические пиксели. 0 — фон неподвижен и показан ровно «под обрез». */
  readonly parallax?: number;
  /** Затемнение всего кадра, 0–1: под текстовыми экранами. */
  readonly dim?: number;
  /**
   * Камера на фоне: отражение кадра действует сразу (до открытия занавеса), наезд, затемнение
   * и виньетка — по `playCamera`. null — фон как есть.
   */
  readonly camera?: CameraShot | null;
}

const CENTER_X = LOGICAL_WIDTH / 2;
const CENTER_Y = LOGICAL_HEIGHT / 2;
const SHADE_COLOR = 0x140e0a;

/** Виньетка рисуется в четверть кадра: плавному градиенту больше точек не нужно. */
const VIGNETTE_SCALE = 4;
/** Радиусы виньетки, логические пиксели: светлое пятно вокруг точки наезда и полная темнота у краёв. */
const VIGNETTE_INNER = 170;
const VIGNETTE_OUTER = 1150;

/**
 * Виньетка наезда: прозрачно вокруг точки `center` (куда камера ставит предмет), к краям кадра темнее.
 * Текстура рисуется на canvas: радиальный FillGradient Pixi заливает квадрат последним цветом
 * до градиента, и прозрачная середина с тёмным краем у него не получается.
 */
function createVignette(center: Point): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = LOGICAL_WIDTH / VIGNETTE_SCALE;
  canvas.height = LOGICAL_HEIGHT / VIGNETTE_SCALE;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Canvas 2D недоступен: не нарисовать виньетку');
  const x = center.x / VIGNETTE_SCALE;
  const y = center.y / VIGNETTE_SCALE;
  const gradient = context.createRadialGradient(x, y, VIGNETTE_INNER / VIGNETTE_SCALE, x, y, VIGNETTE_OUTER / VIGNETTE_SCALE);
  gradient.addColorStop(0, 'rgba(12, 8, 6, 0)');
  gradient.addColorStop(0.55, 'rgba(12, 8, 6, 0.5)');
  gradient.addColorStop(1, 'rgba(12, 8, 6, 0.8)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const sprite = new Sprite(Texture.from(canvas));
  sprite.setSize(LOGICAL_WIDTH, LOGICAL_HEIGHT);
  return sprite;
}

interface CameraRig {
  readonly shot: CameraShot;
  /** Точка фокуса в показанном кадре: с отражением — зеркально по горизонтали. */
  readonly focus: Point;
  readonly shade: Graphics;
  readonly vignette: Sprite;
}

/**
 * Фон сцены: изображение «под обрез» на весь кадр с запасом под параллакс.
 * Фон смещается против движения указателя, плавно. Камера (`camera`, `playCamera`) наезжает на точку
 * фона: увеличивает его, ставит точку в заданное место кадра и затемняет; край фона в кадр не попадает.
 *
 * Слой `#content` — фон в координатах кадра без сдвига (как хотспоты, 1920×1080):
 * то, что добавлено через `addOverlay` (луч света с пылинками), движется и увеличивается вместе с фоном.
 */
export class Backdrop {
  readonly view = new Container();
  readonly #content = new Container();
  readonly #parallax: number;
  /** Масштаб с запасом под параллакс относительно показа «под обрез»: обычный показ фона. */
  readonly #baseZoom: number;
  readonly #camera: CameraRig | null;
  #offsetX = 0;
  #offsetY = 0;
  /** Ход наезда: 0 — обычный показ, 1 — камера на месте. */
  readonly #shot = { progress: 0 };

  constructor(texture: Texture, options: BackdropOptions = {}) {
    this.#parallax = options.parallax ?? 14;
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.position.set(CENTER_X, CENTER_Y);
    // «Под обрез»: кадр 1920×1080 заполнен, лишнее уходит за край. В этом масштабе заданы координаты кадра.
    const cover = Math.max(LOGICAL_WIDTH / texture.width, LOGICAL_HEIGHT / texture.height);
    const shot = options.camera ?? null;
    sprite.scale.set(shot?.mirror === true ? -cover : cover, cover);
    // Запас на сдвиг: края фона не открываются.
    const margin = this.#parallax * 2;
    this.#baseZoom = Math.max((LOGICAL_WIDTH + margin * 2) / LOGICAL_WIDTH, (LOGICAL_HEIGHT + margin * 2) / LOGICAL_HEIGHT);
    this.#content.pivot.set(CENTER_X, CENTER_Y);
    this.#content.addChild(sprite);
    this.view.addChild(this.#content);
    this.#camera = shot === null ? null : this.#rig(shot);
    const dim = options.dim ?? 0;
    if (dim > 0) this.view.addChild(new Graphics().rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT).fill({ color: SHADE_COLOR, alpha: dim }));
    this.#layout();
  }

  /** Слой поверх фона в координатах кадра без сдвига: движется вместе с фоном (параллакс, наезд). */
  addOverlay(overlay: Container): void {
    this.#content.addChild(overlay);
  }

  /** Наезд камеры; `seconds` = 0 — сразу на месте (восстановление посреди сцены). Без камеры — ничего. */
  playCamera(seconds: number): Promise<void> {
    if (this.#camera === null) return Promise.resolve();
    gsap.killTweensOf(this.#shot);
    if (seconds <= 0) {
      this.#shot.progress = 1;
      this.#layout();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      gsap.to(this.#shot, {
        progress: 1,
        duration: seconds,
        ease: 'power2.inOut',
        onUpdate: () => this.#layout(),
        onComplete: () => resolve(),
      });
    });
  }

  update(pointer: PointerTracker, deltaSeconds: number): void {
    this.#offsetX = approach(this.#offsetX, -pointer.x * this.#parallax, deltaSeconds, 3);
    this.#offsetY = approach(this.#offsetY, -pointer.y * this.#parallax * 0.6, deltaSeconds, 3);
    this.#layout();
  }

  dispose(): void {
    gsap.killTweensOf(this.#shot);
    // Текстура виньетки своя у каждой камеры: освобождается вместе со сценой.
    this.#camera?.vignette.texture.destroy(true);
  }

  /** Затемнение и виньетка камеры над фоном (под постоянным затемнением, если оно есть); до наезда прозрачны. */
  #rig(shot: CameraShot): CameraRig {
    const shade = new Graphics().rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT).fill(SHADE_COLOR);
    const vignette = createVignette(shot.at);
    shade.alpha = 0;
    vignette.alpha = 0;
    this.view.addChild(shade, vignette);
    const focus = shot.mirror ? { x: LOGICAL_WIDTH - shot.focus.x, y: shot.focus.y } : shot.focus;
    return { shot, focus, shade, vignette };
  }

  #layout(): void {
    const camera = this.#camera;
    let zoom = this.#baseZoom;
    let x = CENTER_X;
    let y = CENTER_Y;
    if (camera !== null) {
      const { shot, focus, shade, vignette } = camera;
      const t = this.#shot.progress;
      zoom = this.#baseZoom * (1 + (shot.zoom - 1) * t);
      // Точка фокуса задана в кадре без сдвига (как хотспоты): её смещение от центра растёт с увеличением.
      const focusX = CENTER_X + (focus.x - CENTER_X) * t;
      const focusY = CENTER_Y + (focus.y - CENTER_Y) * t;
      const atX = CENTER_X + (shot.at.x - CENTER_X) * t;
      const atY = CENTER_Y + (shot.at.y - CENTER_Y) * t;
      x = this.#clamp(atX - (focusX - CENTER_X) * zoom, LOGICAL_WIDTH * zoom, LOGICAL_WIDTH);
      y = this.#clamp(atY - (focusY - CENTER_Y) * zoom, LOGICAL_HEIGHT * zoom, LOGICAL_HEIGHT);
      shade.alpha = shot.dim * t;
      vignette.alpha = t;
    }
    this.#content.scale.set(zoom);
    this.#content.position.set(x + this.#offsetX, y + this.#offsetY);
  }

  /** Центр фона так, чтобы с учётом параллакса его край не заходил в кадр. */
  #clamp(center: number, size: number, frame: number): number {
    const half = size / 2;
    const min = frame - half + this.#parallax;
    const max = half - this.#parallax;
    return Math.min(max, Math.max(min, center));
  }
}

/** Затемнение нижней части кадра под окно диалога: от прозрачного к тёмному. */
export function createBottomShade(height: number, alpha: number): Graphics {
  const gradient = new FillGradient({
    type: 'linear',
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
    textureSpace: 'local',
    colorStops: [
      { offset: 0, color: 'rgba(20, 14, 10, 0)' },
      { offset: 0.45, color: `rgba(20, 14, 10, ${alpha * 0.55})` },
      { offset: 1, color: `rgba(20, 14, 10, ${alpha})` },
    ],
  });
  return new Graphics().rect(0, LOGICAL_HEIGHT - height, LOGICAL_WIDTH, height).fill(gradient);
}
