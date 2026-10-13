import type { EmotionId, PhilosopherId } from '../../src/data/characters';
import {
  between,
  blob,
  curve,
  ellipse,
  line,
  PALETTE,
  paint,
  polygon,
  rect,
  roundRect,
  tag,
  withTransform,
  type Box,
  type Ctx,
  type Random,
} from './paint.ts';

/**
 * Заглушки портретов: антропоморфный таракан на задних лапках, четыре руки, длинные усы,
 * крупные глаза с бликом (арт-библия, «Персонажи»). Эмоции различаются позой, лицом
 * и усами; `defeated` — с чемоданчиком. Холст 760×1020, фон прозрачный.
 */

type Point = readonly [number, number];

interface Look {
  readonly chitin: string;
  readonly chitinLight: string;
}

const LOOKS: { readonly [K in PhilosopherId]: Look } = {
  seneca: { chitin: '#8a5a36', chitinLight: '#a87449' },
  ryzhiy: { chitin: '#c46a2a', chitinLight: '#dd8a45' },
  diogen: { chitin: '#7f5434', chitinLight: '#9d6c45' },
  berkeley: { chitin: '#87603f', chitinLight: '#a57b54' },
  sartrakan: { chitin: '#6f4a31', chitinLight: '#8c6142' },
  sokrat: { chitin: '#7d6650', chitinLight: '#988069' },
  epikur: { chitin: '#b07a32', chitinLight: '#cf9a4e' },
  wittgenstein: { chitin: '#5f6b54', chitinLight: '#7d8a70' },
  nietzsche: { chitin: '#5a3424', chitinLight: '#774634' },
};

type Eyes = 'open' | 'lidded' | 'wide' | 'downcast';
type Mouth = 'neutral' | 'smirk' | 'open' | 'sad' | 'smile';
type Brows = 'none' | 'raised' | 'sad' | 'smug';
type Antennae = 'relaxed' | 'curled' | 'zigzag' | 'droop' | 'wavy';
type UpperArms = 'down' | 'crossed' | 'raised' | 'limp';
type LowerArms = 'down' | 'hips' | 'out' | 'suitcase';

interface Pose {
  /** Наклон всей фигуры вокруг лапок, радианы. */
  readonly lean: number;
  /** Наклон головы вокруг шеи. */
  readonly headTilt: number;
  /** Сдвиг головы вниз, пиксели. */
  readonly headDrop: number;
  readonly eyes: Eyes;
  readonly gaze: Point;
  readonly mouth: Mouth;
  readonly brows: Brows;
  readonly antennae: Antennae;
  readonly upperArms: UpperArms;
  readonly lowerArms: LowerArms;
  readonly sweat: boolean;
}

const POSES: { readonly [K in EmotionId]: Pose } = {
  calm: {
    lean: 0,
    headTilt: 0,
    headDrop: 0,
    eyes: 'open',
    gaze: [0, 2],
    mouth: 'neutral',
    brows: 'none',
    antennae: 'relaxed',
    upperArms: 'down',
    lowerArms: 'down',
    sweat: false,
  },
  smug: {
    lean: -0.035,
    headTilt: -0.13,
    headDrop: -6,
    eyes: 'lidded',
    gaze: [9, 3],
    mouth: 'smirk',
    brows: 'smug',
    antennae: 'curled',
    upperArms: 'crossed',
    lowerArms: 'hips',
    sweat: false,
  },
  shaken: {
    lean: 0.06,
    headTilt: 0.09,
    headDrop: 0,
    eyes: 'wide',
    gaze: [0, 0],
    mouth: 'open',
    brows: 'raised',
    antennae: 'zigzag',
    upperArms: 'raised',
    lowerArms: 'out',
    sweat: true,
  },
  defeated: {
    lean: 0.025,
    headTilt: 0.2,
    headDrop: 30,
    eyes: 'downcast',
    gaze: [0, 9],
    mouth: 'sad',
    brows: 'sad',
    antennae: 'droop',
    upperArms: 'limp',
    lowerArms: 'suitcase',
    sweat: false,
  },
};

/** Особенности характера поверх общей позы эмоции. */
function poseFor(philosopher: PhilosopherId, emotion: EmotionId): Pose {
  const pose = POSES[emotion];
  switch (philosopher) {
    case 'berkeley':
      // Сонные полуприкрытые глаза, пока его не поколебали.
      return emotion === 'calm' || emotion === 'smug' ? { ...pose, eyes: 'lidded' } : pose;
    case 'sokrat':
      // Смотрит снизу вверх с улыбкой.
      return emotion === 'calm' ? { ...pose, gaze: [0, -9], mouth: 'smile', headTilt: -0.08 } : pose;
    case 'diogen': {
      // Взъерошенный: усы волнистые, кроме поражения. Руки не скрещивает: в правой спичка.
      const upperArms = pose.upperArms === 'crossed' ? 'down' : pose.upperArms;
      if (emotion === 'defeated') return { ...pose, upperArms };
      return { ...pose, upperArms, antennae: emotion === 'shaken' ? 'zigzag' : 'wavy' };
    }
    default:
      return pose;
  }
}

// ---- Анатомия ----

const CX = 380;
const FEET_Y = 932;
const ABDOMEN = { cx: CX, cy: 640, rx: 135, ry: 190 };
const THORAX = { cx: CX, cy: 440, rx: 118, ry: 62 };
const HEAD = { cx: CX, cy: 318, rx: 92, ry: 80 };
const NECK: Point = [CX, 400];
const EYE_L: Point = [345, 312];
const EYE_R: Point = [415, 312];
const LEG: readonly Point[] = [[336, 800], [318, 872], [304, FEET_Y]];

/** Зеркальное отражение точек левой стороны на правую. */
function mirror(points: readonly Point[]): Point[] {
  return points.map(([x, y]) => [CX * 2 - x, y]);
}

const UPPER_ARMS: { readonly [K in UpperArms]: readonly [readonly Point[], readonly Point[]] } = {
  down: [
    [[272, 440], [228, 520], [244, 602]],
    mirror([[272, 440], [228, 520], [244, 602]]),
  ],
  crossed: [
    [[272, 440], [296, 528], [424, 500]],
    [[488, 440], [462, 534], [336, 512]],
  ],
  raised: [
    [[272, 440], [184, 392], [212, 298]],
    mirror([[272, 440], [184, 392], [212, 298]]),
  ],
  limp: [
    [[272, 448], [246, 548], [262, 650]],
    mirror([[272, 448], [246, 548], [262, 650]]),
  ],
};

const LOWER_ARMS: { readonly [K in LowerArms]: readonly [readonly Point[], readonly Point[]] } = {
  down: [
    [[258, 600], [206, 684], [226, 766]],
    mirror([[258, 600], [206, 684], [226, 766]]),
  ],
  hips: [
    [[258, 600], [180, 616], [252, 672]],
    mirror([[258, 600], [180, 616], [252, 672]]),
  ],
  out: [
    [[258, 600], [176, 626], [128, 576]],
    mirror([[258, 600], [176, 626], [128, 576]]),
  ],
  suitcase: [
    [[258, 600], [214, 690], [232, 772]],
    [[502, 600], [552, 680], [556, 764]],
  ],
};

const ANTENNAE: { readonly [K in Antennae]: readonly Point[] } = {
  relaxed: [[352, 250], [306, 150], [232, 92], [150, 72]],
  curled: [[352, 250], [296, 142], [214, 104], [180, 150], [222, 170], [236, 140]],
  zigzag: [[352, 250], [318, 198], [268, 186], [258, 132], [206, 120], [190, 72]],
  droop: [[352, 250], [282, 214], [206, 252], [158, 330], [146, 404]],
  wavy: [[352, 250], [316, 176], [258, 172], [248, 112], [188, 104], [164, 48]],
};

function last(points: readonly Point[]): Point {
  return points[points.length - 1] ?? [CX, FEET_Y];
}

function limb(ctx: Ctx, points: readonly Point[], look: Look): void {
  line(ctx, points, 17, PALETTE.brownDark, 0.95);
  line(ctx, points, 9, look.chitin, 1);
}

function hand(ctx: Ctx, random: Random, [x, y]: Point, look: Look): void {
  paint(ctx, random, ellipse(x, y, 14, 12), look.chitinLight, { x: x - 14, y: y - 12, width: 28, height: 24 }, {
    outline: 3,
    brush: false,
  });
}

function antennae(ctx: Ctx, kind: Antennae): void {
  const left = ANTENNAE[kind];
  const straight = kind === 'zigzag';
  for (const side of [left, mirror(left)]) {
    if (straight) line(ctx, side, 6);
    else curve(ctx, side, 6);
  }
}

function abdomenSegments(ctx: Ctx): void {
  for (const y of [560, 628, 696, 764]) {
    const t = (y - ABDOMEN.cy) / ABDOMEN.ry;
    const half = ABDOMEN.rx * Math.sqrt(Math.max(0, 1 - t * t)) - 10;
    curve(ctx, [[CX - half, y], [CX, y + 14], [CX + half, y]], 3, PALETTE.brownDark, 0.35);
  }
}

function eye(ctx: Ctx, random: Random, center: Point, pose: Pose, look: Look): void {
  const [x, y] = center;
  const wide = pose.eyes === 'wide';
  const rx = wide ? 31 : 25;
  const ry = wide ? 34 : 28;
  const eyePath = ellipse(x, y, rx, ry);
  paint(ctx, random, eyePath, PALETTE.white, { x: x - rx, y: y - ry, width: rx * 2, height: ry * 2 }, {
    outline: 3,
    brush: false,
    shade: 0.08,
  });
  const pupil = wide ? 7 : 12;
  const [gx, gy] = pose.gaze;
  const px = x + gx * (wide ? 0.4 : 1);
  const py = y + gy * (wide ? 0.4 : 1);
  ctx.save();
  ctx.clip(eyePath);
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.arc(px, py, pupil, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px - pupil * 0.35, py - pupil * 0.4, Math.max(2.5, pupil * 0.38), 0, Math.PI * 2);
  ctx.fill();
  if (pose.eyes === 'lidded' || pose.eyes === 'downcast') {
    // Веко: верхняя часть глаза закрыта хитином.
    const lidBottom = pose.eyes === 'lidded' ? y - 2 : y + 4;
    ctx.fillStyle = look.chitin;
    ctx.fillRect(x - rx - 2, y - ry - 2, rx * 2 + 4, lidBottom - (y - ry - 2));
    ctx.restore();
    curve(ctx, [[x - rx, lidBottom + 2], [x, lidBottom + 7], [x + rx, lidBottom + 2]], 4);
    return;
  }
  ctx.restore();
}

function brows(ctx: Ctx, kind: Brows): void {
  switch (kind) {
    case 'raised':
      curve(ctx, [[320, 270], [345, 254], [370, 268]], 5);
      curve(ctx, mirror([[320, 270], [345, 254], [370, 268]]), 5);
      break;
    case 'sad':
      line(ctx, [[322, 292], [366, 276]], 5);
      line(ctx, mirror([[322, 292], [366, 276]]), 5);
      break;
    case 'smug':
      line(ctx, [[322, 282], [366, 284]], 5);
      curve(ctx, [[394, 276], [416, 262], [440, 270]], 5);
      break;
    case 'none':
      break;
  }
}

function mouth(ctx: Ctx, kind: Mouth): void {
  switch (kind) {
    case 'neutral':
      curve(ctx, [[364, 366], [380, 369], [396, 366]], 4);
      break;
    case 'smirk':
      curve(ctx, [[360, 370], [384, 372], [404, 356]], 4);
      break;
    case 'open':
      ctx.save();
      ctx.fillStyle = PALETTE.ink;
      ctx.beginPath();
      ctx.ellipse(380, 372, 10, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    case 'sad':
      curve(ctx, [[362, 376], [380, 364], [398, 376]], 4);
      break;
    case 'smile':
      curve(ctx, [[358, 360], [380, 378], [402, 360]], 4);
      break;
  }
}

function sweat(ctx: Ctx, random: Random): void {
  for (const [x, y, size] of [[478, 250, 1], [496, 296, 0.8], [270, 262, 0.7]] as const) {
    const drop = blob([
      [x, y - 22 * size],
      [x + 11 * size, y],
      [x, y + 12 * size],
      [x - 11 * size, y],
    ]);
    paint(ctx, random, drop, PALETTE.blueLight, { x: x - 12, y: y - 24, width: 24, height: 38 }, {
      outline: 2.5,
      outlineColor: PALETTE.blueDark,
      brush: false,
    });
  }
}

function suitcase(ctx: Ctx, random: Random, handle: Point): void {
  const [hx, hy] = handle;
  const x = hx - 72;
  const y = hy + 14;
  curve(ctx, [[hx - 20, y + 2], [hx, hy - 10], [hx + 20, y + 2]], 6);
  paint(ctx, random, rect(x, y, 150, 98), PALETTE.ochre, { x, y, width: 150, height: 98 }, { outline: 4 });
  for (const sx of [x + 34, x + 108]) {
    paint(ctx, random, rect(sx, y, 10, 98), PALETTE.brown, { x: sx, y, width: 10, height: 98 }, {
      outline: 0,
      brush: false,
    });
  }
  for (const [cx, cy] of [[x, y], [x + 150, y], [x, y + 98], [x + 150, y + 98]] as const) {
    paint(ctx, random, ellipse(cx, cy, 8, 8), PALETTE.chrome, { x: cx - 8, y: cy - 8, width: 16, height: 16 }, {
      outline: 2,
      brush: false,
    });
  }
}

// ---- Костюмы ----

interface Parts {
  readonly ctx: Ctx;
  readonly random: Random;
  readonly look: Look;
  readonly pose: Pose;
  readonly upper: readonly [readonly Point[], readonly Point[]];
  readonly lower: readonly [readonly Point[], readonly Point[]];
}

const BODY_BOX: Box = { x: 230, y: 380, width: 300, height: 470 };

/** Слои костюма: позади фигуры, поверх туловища, на голове, предметы в лапках. */
interface Costume {
  behind?(parts: Parts): void;
  body?(parts: Parts): void;
  head?(parts: Parts): void;
  props?(parts: Parts): void;
  /** Ноги скрыты (Диоген сидит в мыльнице). */
  readonly hideLegs?: boolean;
}

const COSTUMES: { readonly [K in PhilosopherId]: Costume } = {
  seneca: {
    body({ ctx, random }) {
      // Обрывок белой простыни как тога, через левое плечо.
      const toga = blob([
        [258, 408], [334, 392], [426, 468], [506, 566], [514, 690], [492, 792],
        [400, 838], [298, 820], [256, 736], [248, 600], [252, 480],
      ]);
      paint(ctx, random, toga, PALETTE.white, BODY_BOX, { shade: 0.18 });
      curve(ctx, [[296, 430], [410, 560], [470, 730]], 3, PALETTE.creamShade, 0.9);
      curve(ctx, [[272, 520], [356, 650], [384, 806]], 3, PALETTE.creamShade, 0.9);
      curve(ctx, [[330, 420], [470, 520], [500, 640]], 3, PALETTE.creamShade, 0.9);
    },
    head({ ctx, random }) {
      // Венок из лаврового листа из супа.
      for (let angle = 200; angle <= 340; angle += 13) {
        const rad = (angle * Math.PI) / 180;
        const x = HEAD.cx + (HEAD.rx - 4) * Math.cos(rad);
        const y = HEAD.cy - 6 + (HEAD.ry - 4) * Math.sin(rad);
        const leaf = ellipse(x, y, 19, 9, rad + Math.PI / 2 + 0.5);
        const color = angle % 2 === 0 ? PALETTE.olive : PALETTE.oliveLight;
        paint(ctx, random, leaf, color, { x: x - 19, y: y - 19, width: 38, height: 38 }, {
          outline: 2,
          outlineColor: PALETTE.oliveDark,
          brush: false,
        });
      }
    },
  },
  ryzhiy: {
    body({ ctx, random }) {
      // Кожаная тужурка, красный бант.
      const jacket = blob([
        [262, 406], [498, 406], [528, 560], [516, 728], [380, 748], [244, 728], [232, 560],
      ]);
      paint(ctx, random, jacket, '#4a3426', BODY_BOX, { shade: 0.25 });
      paint(ctx, random, polygon([[380, 410], [318, 420], [356, 520]]), '#5e4433', BODY_BOX, { outline: 3 });
      paint(ctx, random, polygon([[380, 410], [442, 420], [404, 520]]), '#5e4433', BODY_BOX, { outline: 3 });
      for (const y of [566, 626, 686]) {
        paint(ctx, random, ellipse(398, y, 8, 8), PALETTE.ochre, BODY_BOX, { outline: 2, brush: false });
      }
      const bowLeft = polygon([[380, 444], [334, 420], [338, 474]]);
      const bowRight = polygon([[380, 444], [426, 420], [422, 474]]);
      paint(ctx, random, bowLeft, PALETTE.cadmium, BODY_BOX, { outline: 3 });
      paint(ctx, random, bowRight, PALETTE.cadmium, BODY_BOX, { outline: 3 });
      paint(ctx, random, ellipse(380, 446, 12, 12), PALETTE.cadmium, BODY_BOX, { outline: 3 });
    },
    head({ ctx, random }) {
      // Кепка.
      paint(ctx, random, ellipse(372, 262, 106, 40), '#4b4038', { x: 266, y: 222, width: 212, height: 80 });
      paint(ctx, random, ellipse(354, 286, 74, 15, -0.08), '#3a312b', { x: 280, y: 270, width: 148, height: 32 });
      ctx.save();
      ctx.fillStyle = PALETTE.ochreDark;
      ctx.beginPath();
      ctx.arc(386, 236, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
    behind({ ctx, random }) {
      // Свёрнутая газета под мышкой, за туловищем: при любой позе не закрывает лицо.
      const [hx, hy] = [236, 548];
      withTransform(ctx, { pivot: [hx, hy], rotate: -0.75 }, () => {
        const box = { x: hx - 20, y: hy - 90, width: 40, height: 170 };
        paint(ctx, random, roundRect(box.x, box.y, box.width, box.height, 8), PALETTE.creamLight, box, { outline: 3 });
        for (let y = box.y + 22; y < box.y + box.height - 10; y += 24) {
          line(ctx, [[box.x + 6, y], [box.x + 34, y]], 3, PALETTE.brownLight, 0.6);
        }
      });
    },
  },
  diogen: {
    hideLegs: true,
    behind({ ctx, random }) {
      // Мыльница: внутренняя часть позади туловища.
      paint(ctx, random, ellipse(CX, 812, 226, 62), PALETTE.blueDark, { x: 154, y: 750, width: 452, height: 124 }, {
        outline: 4,
      });
    },
    body({ ctx, random }) {
      // Передний борт мыльницы закрывает лапки.
      const rim = blob([
        [148, 812], [230, 846], [380, 862], [530, 846], [612, 812], [600, 880], [500, 930], [380, 942], [260, 930], [160, 880],
      ]);
      paint(ctx, random, rim, PALETTE.blueLight, { x: 148, y: 812, width: 464, height: 130 }, { shade: 0.2 });
      for (let x = 210; x <= 550; x += 34) curve(ctx, [[x, 862], [x + 6, 900], [x + 2, 926]], 3, PALETTE.blueDark, 0.45);
    },
    head({ ctx }) {
      // Взъерошенный хохолок.
      for (const [x, angle] of [[350, -2.2], [372, -1.7], [396, -1.3], [414, -1.0]] as const) {
        line(ctx, [[x, 244], [x + Math.cos(angle) * 30, 244 + Math.sin(angle) * 30]], 5);
      }
    },
    props({ ctx, random, upper }) {
      // Горелая спичка вместо фонаря.
      const [hx, hy] = last(upper[1]);
      line(ctx, [[hx, hy + 8], [hx + 22, hy - 176]], 13, PALETTE.brownDark, 0.9);
      line(ctx, [[hx, hy + 8], [hx + 22, hy - 176]], 8, PALETTE.ochreLight, 1);
      paint(ctx, random, ellipse(hx + 23, hy - 186, 13, 18, 0.12), PALETTE.ink, {
        x: hx + 8,
        y: hy - 206,
        width: 30,
        height: 40,
      });
    },
  },
  berkeley: {
    body({ ctx, random }) {
      // Полосатый халат с поясом.
      const robe = blob([
        [262, 404], [498, 404], [532, 560], [526, 800], [380, 846], [234, 800], [228, 560],
      ]);
      paint(ctx, random, robe, PALETTE.blueLight, BODY_BOX, { shade: 0.18, brush: false });
      ctx.save();
      ctx.clip(robe);
      for (let x = 236; x < 530; x += 30) line(ctx, [[x, 400], [x + 8, 850]], 9, PALETTE.blueDark, 0.55);
      ctx.restore();
      paint(ctx, random, roundRect(250, 628, 260, 22, 6), PALETTE.ochre, BODY_BOX, { outline: 3, brush: false });
      paint(ctx, random, polygon([[380, 410], [314, 418], [372, 560]]), PALETTE.creamLight, BODY_BOX, { outline: 3 });
      paint(ctx, random, polygon([[380, 410], [446, 418], [388, 560]]), PALETTE.creamLight, BODY_BOX, { outline: 3 });
    },
    head({ ctx, random }) {
      // Ночной колпак с кисточкой, свисает набок.
      const cap = blob([[292, 268], [330, 226], [420, 214], [500, 236], [566, 306], [560, 330], [470, 266]]);
      const box = { x: 286, y: 210, width: 290, height: 130 };
      paint(ctx, random, cap, PALETTE.creamLight, box, { brush: false });
      ctx.save();
      ctx.clip(cap);
      for (let x = 300; x < 580; x += 36) line(ctx, [[x, 200], [x + 50, 340]], 14, PALETTE.blue, 0.75);
      ctx.restore();
      ctx.save();
      ctx.lineWidth = 4;
      ctx.strokeStyle = PALETTE.brownDark;
      ctx.globalAlpha = 0.85;
      ctx.stroke(cap);
      ctx.restore();
      paint(ctx, random, roundRect(286, 260, 190, 26, 10), PALETTE.creamShade, box, { outline: 3, brush: false });
      paint(ctx, random, ellipse(570, 342, 18, 18), PALETTE.creamLight, box, { outline: 3 });
    },
  },
  sartrakan: {
    behind({ ctx, random }) {
      // Окурок больше его самого и дым.
      withTransform(ctx, { pivot: [146, 940], rotate: 0.13 }, () => {
        const box = { x: 122, y: 160, width: 50, height: 780 };
        paint(ctx, random, rect(box.x, 160, 50, 590), PALETTE.creamLight, box, { outline: 4 });
        paint(ctx, random, rect(box.x, 750, 50, 190), PALETTE.ochre, box, { outline: 4 });
        paint(ctx, random, rect(box.x, 140, 50, 26), '#8e877b', box, { outline: 4 });
        curve(ctx, [[146, 130], [120, 90], [160, 50], [130, 6]], 5, '#a9a296', 0.7);
      });
    },
    body({ ctx, random }) {
      // Чёрная водолазка.
      const sweater = blob([
        [262, 400], [498, 400], [530, 560], [520, 780], [380, 840], [240, 780], [230, 560],
      ]);
      paint(ctx, random, sweater, '#2c2622', BODY_BOX, { shade: 0.1, brush: { colors: ['#ffffff'], alpha: [0.03, 0.07] } });
      paint(ctx, random, roundRect(318, 386, 124, 40, 16), '#3a332e', BODY_BOX, { outline: 3, brush: false });
      for (let x = 328; x < 440; x += 14) line(ctx, [[x, 392], [x, 420]], 2, '#57504a', 0.9);
    },
    head({ ctx }) {
      // Круглые очки.
      for (const [x, y] of [EYE_L, EYE_R]) {
        ctx.save();
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(x, y, 36, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      line(ctx, [[EYE_L[0] + 36, 306], [EYE_R[0] - 36, 306]], 5, PALETTE.ink);
      line(ctx, [[EYE_L[0] - 36, 304], [292, 296]], 4, PALETTE.ink);
      line(ctx, [[EYE_R[0] + 36, 304], [468, 296]], 4, PALETTE.ink);
    },
    props({ ctx, random, lower }) {
      // Напёрсток кофе.
      const [hx, hy] = last(lower[1]);
      const box = { x: hx - 24, y: hy - 52, width: 48, height: 56 };
      paint(ctx, random, roundRect(hx - 22, hy - 48, 44, 50, [6, 6, 14, 14]), PALETTE.chrome, box, { outline: 3 });
      paint(ctx, random, ellipse(hx, hy - 48, 22, 7), '#3b2414', box, { outline: 2, brush: false });
      curve(ctx, [[hx - 6, hy - 60], [hx - 14, hy - 80], [hx - 2, hy - 98]], 3, '#a9a296', 0.6);
    },
  },
  sokrat: {
    body({ ctx, random }) {
      // Простая туника, пояс верёвкой.
      const tunic = blob([
        [282, 404], [470, 404], [522, 560], [520, 820], [380, 850], [240, 820], [250, 560],
      ]);
      paint(ctx, random, tunic, '#e9dfc8', BODY_BOX, { shade: 0.16 });
      curve(ctx, [[252, 636], [380, 650], [512, 636]], 7, PALETTE.ochreDark, 0.9);
      curve(ctx, [[300, 660], [330, 760], [318, 830]], 3, PALETTE.creamShade, 0.9);
      curve(ctx, [[450, 660], [430, 760], [446, 830]], 3, PALETTE.creamShade, 0.9);
    },
    head({ ctx, random }) {
      // Бородка.
      const beard = blob([[334, 376], [426, 376], [442, 420], [412, 470], [380, 498], [348, 470], [318, 420]]);
      paint(ctx, random, beard, '#ddd6c6', { x: 318, y: 376, width: 124, height: 122 }, { outline: 3 });
    },
  },
  epikur: {
    body({ ctx, random }) {
      // Короткая туника с поясом.
      const tunic = blob([
        [276, 404], [484, 404], [530, 560], [524, 770], [380, 806], [236, 770], [230, 560],
      ]);
      paint(ctx, random, tunic, PALETTE.creamLight, BODY_BOX, { shade: 0.16 });
      curve(ctx, [[244, 610], [380, 626], [516, 610]], 7, PALETTE.ochre, 0.95);
      curve(ctx, [[306, 640], [326, 730], [318, 790]], 3, PALETTE.creamShade, 0.9);
      curve(ctx, [[454, 640], [434, 730], [442, 790]], 3, PALETTE.creamShade, 0.9);
    },
    head({ ctx, random }) {
      // Венок из колосьев.
      for (let angle = 200; angle <= 340; angle += 14) {
        const rad = (angle * Math.PI) / 180;
        const x = HEAD.cx + (HEAD.rx - 4) * Math.cos(rad);
        const y = HEAD.cy - 6 + (HEAD.ry - 4) * Math.sin(rad);
        const ear = ellipse(x, y, 17, 8, rad + Math.PI / 2 + 0.5);
        const color = angle % 28 === 4 ? PALETTE.ochreLight : PALETTE.ochre;
        paint(ctx, random, ear, color, { x: x - 17, y: y - 17, width: 34, height: 34 }, {
          outline: 2,
          outlineColor: PALETTE.ochreDark,
          brush: false,
        });
      }
    },
    props({ ctx, random, upper, lower }) {
      // Сухарь в верхней лапке, чашка в нижней.
      const [sx, sy] = last(upper[1]);
      const rusk = { x: sx - 26, y: sy - 50, width: 52, height: 44 };
      paint(ctx, random, roundRect(rusk.x, rusk.y, rusk.width, rusk.height, 10), PALETTE.ochreLight, rusk, { outline: 3 });
      for (const [dx, dy] of [[-10, -32], [6, -24], [14, -38]] as const) {
        paint(ctx, random, ellipse(sx + dx, sy + dy, 3, 3), PALETTE.ochreDark, rusk, { outline: 0, brush: false });
      }
      const [cx, cy] = last(lower[1]);
      const cup = { x: cx - 26, y: cy - 46, width: 52, height: 48 };
      paint(ctx, random, roundRect(cx - 22, cy - 42, 44, 40, [4, 4, 16, 16]), PALETTE.white, cup, { outline: 3 });
      paint(ctx, random, ellipse(cx, cy - 42, 22, 7), '#6b4426', cup, { outline: 2, brush: false });
      curve(ctx, [[cx + 22, cy - 34], [cx + 36, cy - 26], [cx + 22, cy - 14]], 4, PALETTE.brownDark, 0.9);
    },
  },
  wittgenstein: {
    behind({ ctx, random, lower }) {
      // Кочерга вместо трости: от нижней левой лапки до пола, крюк сверху.
      const [hx, hy] = last(lower[0]);
      const box = { x: hx - 40, y: hy - 70, width: 80, height: FEET_Y - hy + 80 };
      line(ctx, [[hx + 6, FEET_Y + 4], [hx, hy - 40]], 12, PALETTE.ink, 0.95);
      line(ctx, [[hx + 6, FEET_Y + 4], [hx, hy - 40]], 6, '#55524c', 1);
      curve(ctx, [[hx, hy - 40], [hx - 6, hy - 66], [hx - 30, hy - 60], [hx - 26, hy - 40]], 7, PALETTE.ink, 0.95);
      paint(ctx, random, ellipse(hx + 6, FEET_Y + 4, 9, 5), PALETTE.ink, box, { outline: 0, brush: false });
    },
    body({ ctx, random }) {
      // Твидовый пиджак с заплатами на локтях.
      const jacket = blob([
        [262, 404], [498, 404], [532, 560], [522, 760], [380, 790], [238, 760], [228, 560],
      ]);
      paint(ctx, random, jacket, '#7c7258', BODY_BOX, { shade: 0.2 });
      ctx.save();
      ctx.clip(jacket);
      for (let y = 420; y < 790; y += 22) line(ctx, [[220, y], [540, y + 10]], 2, '#5c5442', 0.35);
      for (let x = 236; x < 530; x += 26) line(ctx, [[x, 400], [x + 6, 790]], 2, '#948a6c', 0.3);
      ctx.restore();
      paint(ctx, random, polygon([[380, 410], [320, 420], [360, 540]]), '#8b8166', BODY_BOX, { outline: 3 });
      paint(ctx, random, polygon([[380, 410], [440, 420], [400, 540]]), '#8b8166', BODY_BOX, { outline: 3 });
      for (const [x, y] of [[246, 560], [514, 560]] as const) {
        paint(ctx, random, ellipse(x, y, 20, 30), PALETTE.brown, { x: x - 20, y: y - 30, width: 40, height: 60 }, { outline: 3 });
      }
    },
  },
  nietzsche: {
    body({ ctx, random }) {
      // Длинный сюртук и клетчатый плед на плечах.
      const coat = blob([
        [262, 402], [498, 402], [534, 560], [534, 830], [380, 860], [226, 830], [226, 560],
      ]);
      paint(ctx, random, coat, '#2f2a33', BODY_BOX, { shade: 0.12, brush: { colors: ['#ffffff'], alpha: [0.03, 0.06] } });
      for (const y of [600, 660, 720]) {
        paint(ctx, random, ellipse(392, y, 7, 7), PALETTE.chrome, BODY_BOX, { outline: 2, brush: false });
      }
      const plaid = blob([[246, 404], [514, 404], [540, 470], [470, 520], [380, 500], [290, 520], [220, 470]]);
      paint(ctx, random, plaid, PALETTE.terracotta, BODY_BOX, { shade: 0.1, brush: false });
      ctx.save();
      ctx.clip(plaid);
      for (let x = 226; x < 540; x += 28) line(ctx, [[x, 400], [x, 524]], 6, PALETTE.terracottaDark, 0.6);
      for (let y = 416; y < 524; y += 28) line(ctx, [[220, y], [540, y]], 6, PALETTE.ochreLight, 0.55);
      ctx.restore();
      ctx.save();
      ctx.lineWidth = 4;
      ctx.strokeStyle = PALETTE.brownDark;
      ctx.stroke(plaid);
      ctx.restore();
    },
    head({ ctx, random }) {
      // Огромные усы закрывают рот.
      const moustache = blob([
        [380, 346], [420, 340], [462, 352], [486, 380], [470, 400], [432, 384], [380, 380],
        [328, 384], [290, 400], [274, 380], [298, 352], [340, 340],
      ]);
      paint(ctx, random, moustache, '#3a2418', { x: 274, y: 340, width: 212, height: 60 }, { outline: 3 });
    },
  },
};

// ---- Сборка ----

export function drawCharacter(ctx: Ctx, random: Random, philosopher: PhilosopherId, emotion: EmotionId): void {
  const look = LOOKS[philosopher];
  const pose = poseFor(philosopher, emotion);
  const costume = COSTUMES[philosopher];
  const upper = UPPER_ARMS[pose.upperArms];
  const lower = LOWER_ARMS[pose.lowerArms];
  const parts: Parts = { ctx, random, look, pose, upper, lower };

  // Тень на полу.
  ctx.save();
  ctx.fillStyle = 'rgba(30, 18, 10, 0.22)';
  ctx.beginPath();
  ctx.ellipse(CX, FEET_Y + 8, 190, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  withTransform(ctx, { pivot: [CX, FEET_Y], rotate: pose.lean }, () => {
    costume.behind?.(parts);

    if (costume.hideLegs !== true) {
      for (const leg of [LEG, mirror(LEG)]) {
        limb(ctx, leg, look);
        const [fx, fy] = last(leg);
        paint(ctx, random, ellipse(fx + (fx < CX ? -14 : 14), fy, 28, 11), look.chitin, {
          x: fx - 44,
          y: fy - 11,
          width: 88,
          height: 22,
        }, { outline: 3, brush: false });
      }
    }

    const abdomen = ellipse(ABDOMEN.cx, ABDOMEN.cy, ABDOMEN.rx, ABDOMEN.ry);
    paint(ctx, random, abdomen, look.chitin, BODY_BOX, { outline: 5, shade: 0.2 });
    abdomenSegments(ctx);
    paint(ctx, random, ellipse(THORAX.cx, THORAX.cy, THORAX.rx, THORAX.ry), look.chitinLight, BODY_BOX, { outline: 5 });
    costume.body?.(parts);

    for (const arm of lower) {
      limb(ctx, arm, look);
      hand(ctx, random, last(arm), look);
    }

    withTransform(ctx, { pivot: NECK, rotate: pose.headTilt, y: pose.headDrop }, () => {
      antennae(ctx, pose.antennae);
      const head = ellipse(HEAD.cx, HEAD.cy, HEAD.rx, HEAD.ry);
      paint(ctx, random, head, look.chitinLight, { x: 288, y: 238, width: 184, height: 160 }, { outline: 5 });
      eye(ctx, random, EYE_L, pose, look);
      eye(ctx, random, EYE_R, pose, look);
      brows(ctx, pose.brows);
      mouth(ctx, pose.mouth);
      costume.head?.(parts);
      if (pose.sweat) sweat(ctx, random);
    });

    for (const arm of upper) {
      limb(ctx, arm, look);
      hand(ctx, random, last(arm), look);
    }
    costume.props?.(parts);
    if (pose.lowerArms === 'suitcase') suitcase(ctx, random, last(lower[1]));
  });

  // Лёгкая неровность «гуаши» по всей фигуре без выхода за контур.
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 900; i += 1) {
    const x = between(random, 100, 660);
    const y = between(random, 20, 960);
    ctx.fillStyle = random() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(40,24,12,0.06)';
    ctx.fillRect(x, y, between(random, 2, 7), between(random, 1, 3));
  }
  ctx.restore();

  tag(ctx, `${philosopher} · ${emotion}`, CX, 984, 30);
}
