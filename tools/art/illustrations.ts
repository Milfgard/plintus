import type { IllustrationId } from '../../src/data/art';
import {
  curve,
  ellipse,
  line,
  PALETTE,
  paint,
  paperGrain,
  rect,
  roundRect,
  tag,
  type Box,
  type Ctx,
  type Random,
} from './paint.ts';

/**
 * Заглушки иллюстраций экранов сюжета 600×900 — вертикальные панели в манере концовок (endings.ts):
 * `tea` — стакан чая в подстаканнике на кухонном столе, экран «Вы ушли пить чай».
 */

const W = 600;
const H = 900;
const ALL: Box = { x: 0, y: 0, width: W, height: H };

function frame(ctx: Ctx, random: Random, id: IllustrationId): void {
  paperGrain(ctx, random, ALL, 0.3);
  ctx.save();
  ctx.strokeStyle = PALETTE.brownDark;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, W - 8, H - 8);
  ctx.restore();
  tag(ctx, `illustration · ${id}`, W / 2, 850, 28);
}

const PAINTERS: { readonly [K in IllustrationId]: (ctx: Ctx, random: Random) => void } = {
  tea(ctx, random) {
    paint(ctx, random, rect(0, 0, W, 560), '#e6cf9f', ALL, { outline: 0, shade: 0 });
    paint(ctx, random, rect(0, 560, W, 340), PALETTE.creamLight, ALL, { outline: 0, shade: 0 });
    line(ctx, [[0, 560], [W, 560]], 5, PALETTE.brownDark, 0.6);
    // Клеёнка в клетку.
    for (let x = 0; x < W; x += 60) paint(ctx, random, rect(x, 560, 30, 340), PALETTE.blueLight, ALL, { outline: 0, brush: false });
    // Блюдце, стакан в подстаканнике, пар.
    paint(ctx, random, ellipse(300, 640, 170, 34), PALETTE.white, ALL, { outline: 4 });
    paint(ctx, random, roundRect(220, 380, 160, 250, [10, 10, 24, 24]), '#9a4a22', ALL, { outline: 5 });
    paint(ctx, random, rect(206, 520, 188, 110), PALETTE.chrome, ALL, { outline: 5 });
    curve(ctx, [[394, 540], [460, 548], [456, 610], [394, 614]], 12, PALETTE.brownDark, 0.85);
    for (const x of [262, 300, 338]) curve(ctx, [[x, 360], [x - 18, 300], [x + 14, 250], [x - 6, 190]], 5, PALETTE.white, 0.7);
    paint(ctx, random, ellipse(300, 382, 80, 14), '#6e3015', ALL, { outline: 3, brush: false });
    frame(ctx, random, 'tea');
  },
};

export function drawIllustration(ctx: Ctx, random: Random, illustration: IllustrationId): void {
  PAINTERS[illustration](ctx, random);
}
