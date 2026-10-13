import type { EndingId } from '../../src/data/endings';
import {
  blob,
  curve,
  ellipse,
  line,
  PALETTE,
  paint,
  paperGrain,
  polygon,
  rect,
  roundRect,
  tag,
  type Box,
  type Ctx,
  type Random,
} from './paint.ts';

/**
 * Заглушки концовок 600×1000 — вертикальные панели (арт-библия, лист `sheets/endings.png`):
 * пустая тихая квартира; чаепитие жильца с обществом; жилец с чемоданом на лестнице.
 */

const W = 600;
const H = 1000;
const ALL: Box = { x: 0, y: 0, width: W, height: H };

function backdrop(ctx: Ctx, random: Random, wall: string, lower: string, floor: string): void {
  paint(ctx, random, rect(0, 0, W, 520), wall, ALL, { outline: 0, shade: 0 });
  paint(ctx, random, rect(0, 520, W, 260), lower, ALL, { outline: 0, shade: 0 });
  paint(ctx, random, rect(0, 780, W, 220), floor, ALL, { outline: 0, shade: 0 });
  line(ctx, [[0, 520], [W, 520]], 5, PALETTE.oliveDark, 0.6);
  line(ctx, [[0, 780], [W, 780]], 5, PALETTE.brownDark, 0.6);
}

function frame(ctx: Ctx, random: Random, id: EndingId): void {
  paperGrain(ctx, random, ALL, 0.3);
  ctx.save();
  ctx.strokeStyle = PALETTE.brownDark;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, W - 8, H - 8);
  ctx.restore();
  tag(ctx, `ending · ${id}`, W / 2, 950, 28);
}

/** Маленький таракан-силуэт для сцены чаепития. */
function tinyRoach(ctx: Ctx, random: Random, x: number, y: number, flip: boolean): void {
  const dir = flip ? -1 : 1;
  curve(ctx, [[x, y - 30], [x + 18 * dir, y - 60], [x + 34 * dir, y - 64]], 3);
  curve(ctx, [[x + 6 * dir, y - 30], [x + 26 * dir, y - 52], [x + 44 * dir, y - 50]], 3);
  paint(ctx, random, ellipse(x, y, 20, 30), '#8a5a36', { x: x - 20, y: y - 30, width: 40, height: 60 }, { outline: 3 });
  paint(ctx, random, ellipse(x, y - 32, 14, 12), '#a87449', { x: x - 14, y: y - 44, width: 28, height: 24 }, { outline: 3, brush: false });
}

const PAINTERS: { readonly [K in EndingId]: (ctx: Ctx, random: Random) => void } = {
  all_gone(ctx, random) {
    backdrop(ctx, random, '#ecdcb5', '#a9ad78', '#8a6448');
    paint(ctx, random, rect(330, 100, 200, 240), '#d7e3e6', ALL, { outline: 5 });
    line(ctx, [[430, 100], [430, 340]], 8, PALETTE.creamLight, 1);
    paint(ctx, random, rect(110, 600, 300, 180), '#b98b55', ALL, { outline: 5 });
    paint(ctx, random, rect(90, 560, 340, 44), '#f1ead9', ALL, { outline: 5 });
    line(ctx, [[260, 420], [260, 480], [220, 480], [220, 548]], 12, PALETTE.chrome, 1);
    paint(ctx, random, ellipse(260, 412, 18, 11), PALETTE.cadmium, ALL, { outline: 3 });
    paint(ctx, random, blob([[220, 640], [230, 660], [220, 670], [210, 660]]), PALETTE.blueLight, ALL, {
      outline: 2,
      outlineColor: PALETTE.blueDark,
    });
    frame(ctx, random, 'all_gone');
  },
  coexist(ctx, random) {
    backdrop(ctx, random, '#e6cf9f', '#c9a777', '#9a6b45');
    const glow = ctx.createRadialGradient(300, 120, 0, 300, 120, 520);
    glow.addColorStop(0, 'rgba(255, 236, 180, 0.55)');
    glow.addColorStop(1, 'rgba(255, 236, 180, 0)');
    ctx.save();
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    line(ctx, [[300, 0], [300, 70]], 4);
    paint(ctx, random, polygon([[230, 120], [370, 120], [330, 70], [270, 70]]), PALETTE.ochre, ALL, { outline: 4 });
    paint(ctx, random, rect(40, 560, 520, 40), PALETTE.creamLight, ALL, { outline: 4 });
    paint(ctx, random, ellipse(300, 556, 120, 22), PALETTE.white, ALL, { outline: 3 });
    paint(ctx, random, roundRect(240, 460, 120, 96, [6, 6, 40, 40]), PALETTE.white, ALL, { outline: 4 });
    paint(ctx, random, ellipse(300, 462, 60, 12), '#7a4a26', ALL, { outline: 3, brush: false });
    curve(ctx, [[360, 480], [400, 490], [396, 530], [356, 534]], 8, PALETTE.brownDark, 0.85);
    paint(ctx, random, ellipse(170, 548, 12, 8), PALETTE.ochreLight, ALL, { outline: 2 });
    tinyRoach(ctx, random, 120, 530, false);
    tinyRoach(ctx, random, 470, 530, true);
    tinyRoach(ctx, random, 410, 528, true);
    frame(ctx, random, 'coexist');
  },
  hero_leaves(ctx, random) {
    backdrop(ctx, random, '#ece3cf', '#8fa7a0', '#b88c64');
    for (let step = 0; step < 8; step += 1) {
      const y = 400 + step * 60;
      const x = 120 + step * 50;
      paint(ctx, random, rect(x, y, W - x, 60), step % 2 === 0 ? '#b88c64' : '#a97d57', ALL, { outline: 3 });
    }
    // Перила позади, жилец с чемоданом стоит на четвёртой ступени.
    line(ctx, [[90, 300], [600, 740]], 8, PALETTE.brownDark, 0.8);
    paint(ctx, random, blob([[270, 410], [326, 410], [346, 556], [252, 556]]), PALETTE.brown, ALL, { outline: 4 });
    paint(ctx, random, ellipse(298, 382, 28, 32), '#e2c3a0', ALL, { outline: 4 });
    paint(ctx, random, polygon([[262, 364], [334, 364], [322, 334], [274, 334]]), PALETTE.brownDark, ALL, { outline: 3 });
    line(ctx, [[280, 554], [276, 582]], 14);
    line(ctx, [[318, 554], [314, 582]], 14);
    line(ctx, [[332, 440], [356, 500]], 10);
    paint(ctx, random, rect(326, 500, 92, 64), PALETTE.ochre, ALL, { outline: 4 });
    frame(ctx, random, 'hero_leaves');
  },
};

export function drawEnding(ctx: Ctx, random: Random, ending: EndingId): void {
  PAINTERS[ending](ctx, random);
}
