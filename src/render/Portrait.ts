// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import { Container, FillGradient, Graphics, Sprite, type Texture } from 'pixi.js';
import { PORTRAIT_CANVAS, PORTRAIT_EXIT, PORTRAIT_SWAY } from '../data/art';
import { EMOTION_IDS, type EmotionId } from '../data/characters';
import { approach, type PointerTracker } from './pointer';

export interface PortraitLayout {
  /** Центр холста по горизонтали, логические пиксели. */
  readonly x: number;
  /** Линия ног: пол сцены. */
  readonly floor: number;
  /** Рост — высота самой высокой позы на экране; спрайт любого размера масштабируется под него. */
  readonly height: number;
}

/** Длительность смены эмоции, секунды. */
const EMOTION_FADE = 0.28;
/** Насколько далеко за край уходит таракан при входе и уходе, логические пиксели. */
const OFFSTAGE = 760;

/** Мягкая тень под ногами: фигура стоит на полу, а не висит над ним. */
function createFloorShadow(height: number): Graphics {
  const gradient = new FillGradient({
    type: 'radial',
    center: { x: 0.5, y: 0.5 },
    innerRadius: 0,
    outerCenter: { x: 0.5, y: 0.5 },
    outerRadius: 0.5,
    textureSpace: 'local',
    colorStops: [
      { offset: 0, color: 'rgba(20, 12, 6, 0.42)' },
      { offset: 1, color: 'rgba(20, 12, 6, 0)' },
    ],
  });
  const width = height * 0.5;
  const depth = height * 0.06;
  return new Graphics().ellipse(0, 0, width / 2, depth / 2).fill(gradient);
}

/**
 * Крупный портрет таракана (арт-библия, «Анимация кодом»): дыхание — масштаб по вертикали
 * на 1,5 %, покачивание всего спрайта, смена эмоции через короткое затухание,
 * вход и уход сдвигом, лёгкий параллакс от указателя (ближний план — сильнее фона).
 *
 * Все эмоции персонажа нарезаны на общий холст с общей линией ног (src/data/art.ts, PORTRAIT_CANVAS):
 * спрайт ставится якорем на линию ног и масштабируется по росту, поэтому смена эмоции
 * не меняет ни рост, ни положение. Дыхание и покачивание идут от ног.
 *
 * Слои: `view` (параллакс) → `#stagePosition` (вход и уход, тень) → `#body` (дыхание, покачивание) → спрайты эмоций.
 */
export class Portrait {
  readonly view = new Container();
  readonly #stagePosition = new Container();
  readonly #body = new Container();
  readonly #sprites: Record<EmotionId, Sprite>;
  readonly #layout: PortraitLayout;
  #emotion: EmotionId | null = null;
  #offsetX = 0;
  readonly #idle: gsap.core.Tween[] = [];
  #exit: gsap.core.Timeline | null = null;

  constructor(textures: Record<EmotionId, Texture>, layout: PortraitLayout) {
    this.#layout = layout;
    this.view.position.set(layout.x, layout.floor);
    this.#stagePosition.x = OFFSTAGE;
    this.#stagePosition.alpha = 0;
    this.view.addChild(this.#stagePosition);
    this.#stagePosition.addChild(createFloorShadow(layout.height), this.#body);
    const figure = 1 - PORTRAIT_CANVAS.top - PORTRAIT_CANVAS.feet;
    const entries = EMOTION_IDS.map((emotion) => {
      const texture = textures[emotion];
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5, 1 - PORTRAIT_CANVAS.feet);
      sprite.scale.set(layout.height / (texture.height * figure));
      sprite.alpha = 0;
      this.#body.addChild(sprite);
      return [emotion, sprite] as const;
    });
    this.#sprites = Object.fromEntries(entries) as Record<EmotionId, Sprite>;
  }

  /** Показать эмоцию; с `animate` — через короткое затухание. */
  setEmotion(emotion: EmotionId, animate = true): void {
    if (emotion === this.#emotion) return;
    const previous = this.#emotion;
    this.#emotion = emotion;
    for (const id of EMOTION_IDS) {
      const sprite = this.#sprites[id];
      gsap.killTweensOf(sprite);
      const visible = id === emotion;
      if (!animate || previous === null) {
        sprite.alpha = visible ? 1 : 0;
      } else if (visible || id === previous) {
        gsap.to(sprite, { alpha: visible ? 1 : 0, duration: EMOTION_FADE, ease: 'sine.inOut' });
      } else {
        sprite.alpha = 0;
      }
    }
    if (animate && previous !== null) {
      // Лёгкий «вздрог» при смене эмоции.
      gsap.fromTo(this.#body.scale, { x: 1.02 }, { x: 1, duration: 0.35, ease: 'sine.out' });
    }
  }

  /** Вход сдвигом справа. */
  enter(emotion: EmotionId): Promise<void> {
    this.setEmotion(emotion, false);
    this.#startIdle();
    gsap.killTweensOf(this.#stagePosition);
    return new Promise((resolve) => {
      gsap.to(this.#stagePosition, { x: 0, alpha: 1, duration: 0.9, ease: 'power3.out', onComplete: resolve });
    });
  }

  /** Сразу на месте, без входа: восстановление посреди диспута. */
  place(emotion: EmotionId): void {
    this.setEmotion(emotion, false);
    this.#startIdle();
    gsap.killTweensOf(this.#stagePosition);
    this.#stagePosition.x = 0;
    this.#stagePosition.alpha = 1;
  }

  /**
   * Уход после победы: сражённый таракан берёт чемоданчик (эмоция `defeated`), отступает
   * на полшага и уходит вправо вприпрыжку, растворяясь у края кадра.
   */
  leave(): Promise<void> {
    this.setEmotion('defeated');
    gsap.killTweensOf(this.#stagePosition);
    this.#exit?.kill();
    const stage = this.#stagePosition;
    const { walkStart, steps, stepSeconds } = PORTRAIT_EXIT;
    const walk = steps * stepSeconds;
    return new Promise((resolve) => {
      this.#exit = gsap
        .timeline({ onComplete: resolve })
        .to(stage, { x: -24, duration: walkStart - EMOTION_FADE, ease: 'sine.out' }, EMOTION_FADE)
        .to(stage, { x: OFFSTAGE, duration: walk, ease: 'power1.in' }, walkStart)
        .to(stage, { y: -9, duration: stepSeconds / 2, ease: 'sine.out', yoyo: true, repeat: steps * 2 - 1 }, walkStart)
        .to(stage, { alpha: 0, duration: walk * 0.4, ease: 'sine.in' }, walkStart + walk * 0.6);
    });
  }

  update(pointer: PointerTracker, deltaSeconds: number): void {
    this.#offsetX = approach(this.#offsetX, -pointer.x * PORTRAIT_SWAY, deltaSeconds, 3);
    this.view.x = this.#layout.x + this.#offsetX;
  }

  destroy(): void {
    this.#stopIdle();
    this.#exit?.kill();
    gsap.killTweensOf([this.#stagePosition, this.#body.scale, ...EMOTION_IDS.map((id) => this.#sprites[id])]);
    this.view.destroy({ children: true });
  }

  #startIdle(): void {
    if (this.#idle.length > 0) return;
    this.#idle.push(
      gsap.to(this.#body.scale, { y: 1.015, duration: 1.9, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
      gsap.fromTo(this.#body, { rotation: -0.008 }, { rotation: 0.008, duration: 3.3, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
    );
  }

  #stopIdle(): void {
    for (const tween of this.#idle) tween.kill();
    this.#idle.length = 0;
  }
}
