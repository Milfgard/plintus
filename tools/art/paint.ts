import { Path2D, type SKRSContext2D } from '@napi-rs/canvas';

/**
 * Кисти генератора заглушек: палитра арт-библии, детерминированный случай,
 * заливка «гуашью» (основной цвет плюс короткие полупрозрачные мазки) и мягкий тёмный контур.
 */

export type Ctx = SKRSContext2D;
export type Random = () => number;

/** Палитра арт-библии: охра, терракота, тёплый коричневый, оливковый, пыльно-голубой, сливочный, акцент — красный кадмий. */
export const PALETTE = {
  cream: '#f2e6c9',
  creamLight: '#f8efdc',
  creamShade: '#ddcaa3',
  ochre: '#c8902e',
  ochreLight: '#e2b968',
  ochreDark: '#8f6210',
  terracotta: '#b4553a',
  terracottaLight: '#cf7d5e',
  terracottaDark: '#8a3d27',
  brown: '#6b4a32',
  brownLight: '#93694a',
  brownDark: '#3b2a1e',
  olive: '#77803d',
  oliveLight: '#a6ab6c',
  oliveDark: '#4f5626',
  blue: '#7d9bb0',
  blueLight: '#b3c6d1',
  blueDark: '#4a6a80',
  cadmium: '#d0321f',
  ink: '#2e2219',
  white: '#fbf6ea',
  chrome: '#c9c6bb',
} as const;

/** Детерминированный генератор (mulberry32): заглушки одинаковы от запуска к запуску. */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Зерно из строки (FNV-1a): у каждого файла свой, но постоянный узор мазков. */
export function seedFrom(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function between(random: Random, min: number, max: number): number {
  return min + (max - min) * random();
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

// ---- Фигуры ----

export function ellipse(cx: number, cy: number, rx: number, ry: number, rotation = 0): Path2D {
  const path = new Path2D();
  path.ellipse(cx, cy, rx, ry, rotation, 0, Math.PI * 2);
  return path;
}

export function rect(x: number, y: number, width: number, height: number): Path2D {
  const path = new Path2D();
  path.rect(x, y, width, height);
  return path;
}

export function roundRect(x: number, y: number, width: number, height: number, radius: number | number[]): Path2D {
  const path = new Path2D();
  path.roundRect(x, y, width, height, radius);
  return path;
}

export function polygon(points: readonly (readonly [number, number])[]): Path2D {
  const path = new Path2D();
  points.forEach(([x, y], index) => {
    if (index === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  path.closePath();
  return path;
}

/** Замкнутая сглаженная фигура через середины отрезков: мягкие «рисованные» формы. */
export function blob(points: readonly (readonly [number, number])[]): Path2D {
  const path = new Path2D();
  const count = points.length;
  const at = (index: number): readonly [number, number] => points[((index % count) + count) % count] ?? [0, 0];
  const mid = (a: readonly [number, number], b: readonly [number, number]): [number, number] => [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
  ];
  const start = mid(at(-1), at(0));
  path.moveTo(start[0], start[1]);
  for (let i = 0; i < count; i += 1) {
    const control = at(i);
    const end = mid(control, at(i + 1));
    path.quadraticCurveTo(control[0], control[1], end[0], end[1]);
  }
  path.closePath();
  return path;
}

// ---- Живопись ----

export interface BrushOptions {
  /** Мазков на 10 000 пикселей площади. */
  readonly density?: number;
  readonly length?: readonly [number, number];
  readonly width?: readonly [number, number];
  readonly alpha?: readonly [number, number];
  /** Цвета мазков; по умолчанию светлый и тёмный. */
  readonly colors?: readonly string[];
  /** Преобладающий наклон мазков, радианы. */
  readonly angle?: number;
}

/** Мазки гуаши внутри прямоугольника (рисуются в текущем клипе). */
export function brushStrokes(ctx: Ctx, random: Random, box: Box, options: BrushOptions = {}): void {
  const density = options.density ?? 6;
  const [minLength, maxLength] = options.length ?? [10, 34];
  const [minWidth, maxWidth] = options.width ?? [2, 6];
  const [minAlpha, maxAlpha] = options.alpha ?? [0.04, 0.1];
  const colors = options.colors ?? ['#ffffff', PALETTE.brownDark];
  const angle = options.angle ?? -0.35;
  const count = Math.round((box.width * box.height * density) / 10_000);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i += 1) {
    const x = box.x + random() * box.width;
    const y = box.y + random() * box.height;
    const length = between(random, minLength, maxLength);
    const direction = angle + between(random, -0.5, 0.5);
    ctx.globalAlpha = between(random, minAlpha, maxAlpha);
    ctx.strokeStyle = colors[Math.floor(random() * colors.length)] ?? PALETTE.brownDark;
    ctx.lineWidth = between(random, minWidth, maxWidth);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(direction) * length * 0.5 + between(random, -3, 3),
      y + Math.sin(direction) * length * 0.5 + between(random, -3, 3),
      x + Math.cos(direction) * length,
      y + Math.sin(direction) * length,
    );
    ctx.stroke();
  }
  ctx.restore();
}

export interface PaintOptions {
  /** Толщина контура; 0 — без контура. */
  readonly outline?: number;
  readonly outlineColor?: string;
  /** Мазки поверх заливки. */
  readonly brush?: BrushOptions | false;
  /** Затенение снизу-справа: доля тёмного, 0 — без тени. */
  readonly shade?: number;
}

/** Залить фигуру «гуашью»: цвет, мазки, лёгкая тень, мягкий контур. */
export function paint(ctx: Ctx, random: Random, path: Path2D, color: string, box: Box, options: PaintOptions = {}): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.fill(path);
  ctx.clip(path);
  const shade = options.shade ?? 0.12;
  if (shade > 0) {
    const gradient = ctx.createLinearGradient(box.x, box.y, box.x + box.width, box.y + box.height);
    gradient.addColorStop(0, 'rgba(255, 250, 235, 0.10)');
    gradient.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
    gradient.addColorStop(1, `rgba(40, 24, 12, ${shade})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(box.x, box.y, box.width, box.height);
  }
  if (options.brush !== false) brushStrokes(ctx, random, box, options.brush ?? {});
  ctx.restore();
  const outline = options.outline ?? 4;
  if (outline > 0) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = options.outlineColor ?? PALETTE.brownDark;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = outline;
    ctx.stroke(path);
    ctx.restore();
  }
}

/** Линия «кистью»: тёмная, с круглыми концами. */
export function line(
  ctx: Ctx,
  points: readonly (readonly [number, number])[],
  width: number,
  color: string = PALETTE.brownDark,
  alpha = 0.9,
): void {
  if (points.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.restore();
}

/** Плавная кривая через точки (квадратичные сегменты через середины). */
export function curve(
  ctx: Ctx,
  points: readonly (readonly [number, number])[],
  width: number,
  color: string = PALETTE.brownDark,
  alpha = 0.9,
): void {
  const first = points[0];
  if (first === undefined || points.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(first[0], first[1]);
  for (let i = 1; i < points.length - 1; i += 1) {
    const control = points[i];
    const next = points[i + 1];
    if (control === undefined || next === undefined) continue;
    const endX = i === points.length - 2 ? next[0] : (control[0] + next[0]) / 2;
    const endY = i === points.length - 2 ? next[1] : (control[1] + next[1]) / 2;
    ctx.quadraticCurveTo(control[0], control[1], endX, endY);
  }
  if (points.length === 2) {
    const last = points[1];
    if (last !== undefined) ctx.lineTo(last[0], last[1]);
  }
  ctx.stroke();
  ctx.restore();
}

/** «Неразборчивые мазки» вместо текста (арт-библия: никаких букв на картинках). */
export function scribbles(ctx: Ctx, random: Random, box: Box, rows: number, color: string, width = 3): void {
  const step = box.height / rows;
  for (let row = 0; row < rows; row += 1) {
    const y = box.y + step * (row + 0.5);
    let x = box.x;
    const end = box.x + box.width * between(random, 0.6, 1);
    while (x < end) {
      const word = between(random, 10, 34);
      line(ctx, [
        [x, y + between(random, -1, 1)],
        [Math.min(x + word, end), y + between(random, -1, 1)],
      ], width, color, 0.55);
      x += word + between(random, 6, 12);
    }
  }
}

/** Бумажное зерно и виньетка поверх всего кадра. */
export function paperGrain(ctx: Ctx, random: Random, box: Box, vignette = 0.28): void {
  brushStrokes(ctx, random, box, {
    density: 3,
    length: [2, 6],
    width: [1, 2.5],
    alpha: [0.03, 0.08],
    colors: ['#ffffff', PALETTE.brownDark, PALETTE.ochre],
  });
  if (vignette <= 0) return;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const radius = Math.hypot(box.width, box.height) / 2;
  const gradient = ctx.createRadialGradient(cx, cy, radius * 0.45, cx, cy, radius);
  gradient.addColorStop(0, 'rgba(30, 18, 10, 0)');
  gradient.addColorStop(1, `rgba(30, 18, 10, ${vignette})`);
  ctx.save();
  ctx.fillStyle = gradient;
  ctx.fillRect(box.x, box.y, box.width, box.height);
  ctx.restore();
}

/** Подпись заглушки на бумажном ярлычке. */
export function tag(ctx: Ctx, text: string, cx: number, cy: number, fontSize = 30): void {
  ctx.save();
  ctx.font = `${fontSize}px Underdog`;
  const width = ctx.measureText(text).width + fontSize * 1.2;
  const height = fontSize * 1.5;
  const x = cx - width / 2;
  const y = cy - height / 2;
  ctx.fillStyle = PALETTE.creamLight;
  ctx.globalAlpha = 0.95;
  ctx.fillRect(x, y, width, height);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PALETTE.brown;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
  ctx.fillStyle = PALETTE.brownDark;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + fontSize * 0.04);
  ctx.restore();
}

/** Рисование в локальных координатах: поворот и сдвиг вокруг опорной точки. */
export function withTransform(
  ctx: Ctx,
  transform: { readonly x?: number; readonly y?: number; readonly rotate?: number; readonly pivot?: readonly [number, number] },
  draw: () => void,
): void {
  ctx.save();
  const [px, py] = transform.pivot ?? [0, 0];
  ctx.translate(px + (transform.x ?? 0), py + (transform.y ?? 0));
  ctx.rotate(transform.rotate ?? 0);
  ctx.translate(-px, -py);
  draw();
  ctx.restore();
}
