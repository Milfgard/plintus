import { Container, FillGradient, Graphics, Particle, ParticleContainer, Texture } from 'pixi.js';
import type { LightShaft } from '../data/art';
import type { Point } from '../data/rooms';

/** Пылинок в луче. */
const MOTE_COUNT = 70;
/** Цвет света и пылинок: тёплый белый. */
const LIGHT_COLOR = 0xfff0d2;

interface Mote {
  readonly particle: Particle;
  /** Положение в луче: поперёк (0 — левая кромка, 1 — правая) и вдоль (0 — у источника, 1 — дальняя кромка). */
  across: number;
  along: number;
  /** Медленное оседание вдоль луча, доля длины в секунду. */
  readonly fall: number;
  /** Покачивание поперёк луча: амплитуда (доля ширины), частота и фаза. */
  readonly drift: number;
  readonly sway: number;
  readonly phase: number;
  /** Мерцание: частота и наибольшая непрозрачность. */
  readonly twinkle: number;
  readonly brightness: number;
}

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Мягкая круглая точка: одна текстура на все пылинки луча. */
function createMoteTexture(): Texture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Canvas 2D недоступен: не нарисовать пылинку');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.35, 'rgba(255, 255, 255, 0.55)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

/** Сам луч: едва заметное свечение, гаснущее к дальней кромке. */
function createGlow(shaft: LightShaft): Graphics {
  const [sourceLeft, sourceRight] = shaft.source;
  const [endLeft, endRight] = shaft.end;
  const gradient = new FillGradient({
    type: 'linear',
    start: { x: 0.5, y: 0 },
    end: { x: 0.5, y: 1 },
    textureSpace: 'local',
    colorStops: [
      { offset: 0, color: 'rgba(255, 236, 196, 0.16)' },
      { offset: 0.55, color: 'rgba(255, 236, 196, 0.06)' },
      { offset: 1, color: 'rgba(255, 236, 196, 0)' },
    ],
  });
  const glow = new Graphics()
    .poly([sourceLeft.x, sourceLeft.y, sourceRight.x, sourceRight.y, endRight.x, endRight.y, endLeft.x, endLeft.y])
    .fill(gradient);
  glow.blendMode = 'add';
  return glow;
}

/**
 * Пылинки в луче света (арт-библия, «Анимация кодом»): слабое свечение луча и несколько десятков
 * частиц Pixi, которые медленно оседают, покачиваются и мерцают. Координаты — кадра без сдвига:
 * слой кладётся на фон через `Backdrop.addOverlay` и движется вместе с ним. Одна текстура,
 * один ParticleContainer, обновляются только позиция и цвет — дёшево при 60 к/с.
 */
export class DustMotes {
  readonly view = new Container();
  readonly #shaft: LightShaft;
  readonly #texture: Texture;
  readonly #particles = new ParticleContainer({
    dynamicProperties: { position: true, color: true, vertex: false, rotation: false, uvs: false },
  });
  readonly #motes: Mote[];
  #time = 0;

  constructor(shaft: LightShaft) {
    this.#shaft = shaft;
    this.#texture = createMoteTexture();
    this.#particles.blendMode = 'add';
    this.#motes = Array.from({ length: MOTE_COUNT }, () => this.#createMote());
    this.view.addChild(createGlow(shaft), this.#particles);
    this.update(0);
  }

  update(deltaSeconds: number): void {
    this.#time += deltaSeconds;
    const [sourceLeft, sourceRight] = this.#shaft.source;
    const [endLeft, endRight] = this.#shaft.end;
    for (const mote of this.#motes) {
      mote.along += mote.fall * deltaSeconds;
      if (mote.along > 1) mote.along -= 1;
      const swing = Math.sin(this.#time * mote.sway + mote.phase) * mote.drift;
      const across = Math.min(1, Math.max(0, mote.across + swing));
      const point = lerp(lerp(sourceLeft, endLeft, mote.along), lerp(sourceRight, endRight, mote.along), across);
      // Гаснут у кромок луча, поэтому переход от дальней кромки к источнику не виден.
      const edges = Math.sin(Math.PI * across) * Math.sin(Math.PI * mote.along);
      const flicker = 0.55 + 0.45 * Math.sin(this.#time * mote.twinkle + mote.phase * 2);
      mote.particle.x = point.x;
      mote.particle.y = point.y;
      mote.particle.alpha = mote.brightness * edges * flicker;
    }
  }

  destroy(): void {
    this.view.destroy({ children: true });
    this.#texture.destroy(true);
  }

  #createMote(): Mote {
    const size = 0.12 + Math.random() * 0.2;
    const particle = new Particle({
      texture: this.#texture,
      anchorX: 0.5,
      anchorY: 0.5,
      scaleX: size,
      scaleY: size,
      tint: LIGHT_COLOR,
      alpha: 0,
    });
    this.#particles.addParticle(particle);
    return {
      particle,
      across: 0.1 + Math.random() * 0.8,
      along: Math.random(),
      fall: 0.006 + Math.random() * 0.014,
      drift: 0.03 + Math.random() * 0.06,
      sway: 0.2 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2,
      twinkle: 0.8 + Math.random() * 1.6,
      brightness: 0.35 + Math.random() * 0.5,
    };
  }
}
