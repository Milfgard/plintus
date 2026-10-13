import type { EvidenceId } from '../../src/data/evidence';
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
  scribbles,
  withTransform,
  type Box,
  type Ctx,
  type Random,
} from './paint.ts';

/**
 * Заглушки улик 256×256 на прозрачном фоне: каждый предмет отдельно,
 * под лёгким углом, как вещь на странице детской энциклопедии.
 */

const S = 256;
const C = S / 2;
const ALL: Box = { x: 0, y: 0, width: S, height: S };

function shadow(ctx: Ctx, cx: number, cy: number, rx: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(30, 18, 10, 0.18)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, rx * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const PAINTERS: { readonly [K in EvidenceId]: (ctx: Ctx, random: Random) => void } = {
  house_register(ctx, random) {
    shadow(ctx, C, 222, 80);
    withTransform(ctx, { pivot: [C, C], rotate: -0.1 }, () => {
      paint(ctx, random, rect(66, 34, 124, 176), PALETTE.white, ALL, { outline: 4 });
      line(ctx, [[82, 58], [174, 58]], 6, PALETTE.brownLight, 0.7);
      scribbles(ctx, random, { x: 82, y: 72, width: 92, height: 100 }, 7, PALETTE.brownLight, 3);
      ctx.save();
      ctx.strokeStyle = PALETTE.blueDark;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(150, 180, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(150, 180, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      curve(ctx, [[86, 190], [100, 176], [112, 194], [126, 180]], 3, PALETTE.ink, 0.8);
    });
  },
  slipper(ctx, random) {
    shadow(ctx, C, 214, 70);
    withTransform(ctx, { pivot: [C, C], rotate: 0.35 }, () => {
      const sole = blob([[128, 26], [176, 52], [182, 130], [170, 216], [128, 232], [86, 216], [74, 130], [80, 52]]);
      paint(ctx, random, sole, PALETTE.terracotta, ALL, { outline: 4, brush: false });
      ctx.save();
      ctx.clip(sole);
      for (let x = 70; x < 190; x += 22) line(ctx, [[x, 20], [x, 236]], 8, PALETTE.ochreLight, 0.55);
      for (let y = 24; y < 236; y += 22) line(ctx, [[70, y], [190, y]], 8, PALETTE.terracottaDark, 0.5);
      ctx.restore();
      paint(ctx, random, ellipse(128, 168, 40, 52), PALETTE.brownDark, ALL, { outline: 3, brush: false });
      ctx.save();
      ctx.lineWidth = 4;
      ctx.strokeStyle = PALETTE.brownDark;
      ctx.stroke(sole);
      ctx.restore();
    });
  },
  zhkh_receipt(ctx, random) {
    shadow(ctx, C, 226, 60);
    withTransform(ctx, { pivot: [C, C], rotate: 0.12 }, () => {
      const edge: [number, number][] = [[86, 30], [170, 30], [170, 212]];
      for (let x = 170; x > 86; x -= 12) edge.push([x - 6, x % 24 === 0 ? 222 : 212]);
      edge.push([86, 212]);
      paint(ctx, random, polygon(edge), PALETTE.creamLight, ALL, { outline: 3 });
      paint(ctx, random, rect(96, 42, 64, 20), PALETTE.blueLight, ALL, { outline: 2, brush: false });
      scribbles(ctx, random, { x: 96, y: 74, width: 64, height: 120 }, 9, PALETTE.brownLight, 3);
      line(ctx, [[128, 72], [128, 196]], 2, PALETTE.brownLight, 0.4);
    });
  },
  crumbs(ctx, random) {
    shadow(ctx, C, 200, 84);
    const colors = [PALETTE.ochre, PALETTE.ochreLight, PALETTE.brownLight];
    for (let i = 0; i < 11; i += 1) {
      const x = between(random, 60, 196);
      const y = between(random, 96, 190);
      const r = between(random, 9, 22);
      const points: [number, number][] = [];
      for (let k = 0; k < 6; k += 1) {
        const angle = (k / 6) * Math.PI * 2;
        const radius = r * between(random, 0.7, 1.15);
        points.push([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius]);
      }
      paint(ctx, random, blob(points), colors[i % colors.length] ?? PALETTE.ochre, ALL, { outline: 3 });
    }
  },
  boric_acid(ctx, random) {
    shadow(ctx, C, 216, 60);
    paint(ctx, random, roundRect(80, 80, 96, 132, [10, 10, 18, 18]), '#9a6a3a', ALL, { outline: 4, shade: 0.3 });
    paint(ctx, random, roundRect(86, 50, 84, 36, 6), PALETTE.creamLight, ALL, { outline: 4 });
    paint(ctx, random, rect(92, 116, 72, 64), PALETTE.white, ALL, { outline: 3, brush: false });
    line(ctx, [[128, 126], [128, 150]], 6, PALETTE.blueDark, 0.8);
    line(ctx, [[116, 138], [140, 138]], 6, PALETTE.blueDark, 0.8);
    scribbles(ctx, random, { x: 100, y: 156, width: 56, height: 18 }, 2, PALETTE.brownLight, 2);
    line(ctx, [[92, 96], [92, 196]], 5, '#ffffff', 0.25);
  },
  lightbulb(ctx, random) {
    shadow(ctx, C, 226, 46);
    withTransform(ctx, { pivot: [C, C], rotate: -0.25 }, () => {
      const glass = blob([[128, 28], [184, 60], [190, 112], [160, 150], [152, 172], [104, 172], [96, 150], [66, 112], [72, 60]]);
      paint(ctx, random, glass, '#f7efcf', ALL, { outline: 4, shade: 0.12 });
      curve(ctx, [[112, 168], [110, 120], [128, 104], [146, 120], [144, 168]], 3, PALETTE.ochreDark, 0.8);
      paint(ctx, random, rect(104, 170, 48, 40), PALETTE.chrome, ALL, { outline: 3 });
      for (let y = 180; y < 208; y += 9) line(ctx, [[104, y], [152, y + 4]], 3, '#8e877b', 0.8);
      paint(ctx, random, ellipse(128, 214, 12, 8), PALETTE.ink, ALL, { outline: 2, brush: false });
      line(ctx, [[96, 76], [86, 110]], 6, '#ffffff', 0.6);
    });
  },
  mirror(ctx, random) {
    shadow(ctx, C, 222, 70);
    paint(ctx, random, ellipse(C, 122, 88, 88), PALETTE.ochre, ALL, { outline: 4 });
    paint(ctx, random, ellipse(C, 122, 70, 70), '#cfe0e6', ALL, { outline: 3, brush: false });
    for (const offset of [-18, 10]) line(ctx, [[96 + offset, 160], [150 + offset, 84]], 9, '#ffffff', 0.55);
  },
  hegel(ctx, random) {
    shadow(ctx, C, 222, 90);
    withTransform(ctx, { pivot: [C, C], rotate: -0.08 }, () => {
      paint(ctx, random, polygon([[60, 70], [176, 54], [208, 70], [92, 86]]), PALETTE.creamLight, ALL, { outline: 3 });
      paint(ctx, random, polygon([[92, 86], [208, 70], [208, 196], [92, 212]]), PALETTE.creamShade, ALL, { outline: 3 });
      for (let y = 96; y < 206; y += 10) line(ctx, [[94, y], [206, y - 16]], 1.5, PALETTE.brownLight, 0.5);
      paint(ctx, random, polygon([[60, 70], [92, 86], [92, 212], [60, 196]]), PALETTE.oliveDark, ALL, { outline: 4 });
      for (const y of [100, 176]) line(ctx, [[60, y], [92, y + 14]], 5, PALETTE.ochreLight, 0.9);
      paint(ctx, random, polygon([[60, 70], [176, 54], [176, 60], [66, 76]]), PALETTE.olive, ALL, { outline: 0, brush: false });
    });
  },
  alarm_clock(ctx, random) {
    shadow(ctx, C, 226, 72);
    line(ctx, [[86, 194], [70, 218]], 8);
    line(ctx, [[170, 194], [186, 218]], 8);
    paint(ctx, random, ellipse(80, 64, 32, 24, -0.5), PALETTE.chrome, ALL, { outline: 4 });
    paint(ctx, random, ellipse(176, 64, 32, 24, 0.5), PALETTE.chrome, ALL, { outline: 4 });
    line(ctx, [[128, 56], [128, 72]], 6);
    paint(ctx, random, ellipse(C, 136, 76, 76), PALETTE.blue, ALL, { outline: 4 });
    paint(ctx, random, ellipse(C, 136, 58, 58), PALETTE.creamLight, ALL, { outline: 3, brush: false });
    for (let k = 0; k < 12; k += 1) {
      const angle = (k / 12) * Math.PI * 2;
      line(ctx, [[C + Math.cos(angle) * 46, 136 + Math.sin(angle) * 46], [C + Math.cos(angle) * 52, 136 + Math.sin(angle) * 52]], 3);
    }
    line(ctx, [[C, 136], [C, 98]], 5);
    line(ctx, [[C, 136], [156, 150]], 4);
  },
  seneca_letters(ctx, random) {
    shadow(ctx, C, 222, 78);
    withTransform(ctx, { pivot: [C, C], rotate: 0.07 }, () => {
      paint(ctx, random, rect(70, 40, 120, 170), '#d9dcc0', ALL, { outline: 4 });
      paint(ctx, random, rect(88, 70, 84, 46), PALETTE.creamLight, ALL, { outline: 2, brush: false });
      scribbles(ctx, random, { x: 96, y: 78, width: 68, height: 30 }, 2, PALETTE.brownLight, 3);
      line(ctx, [[80, 40], [80, 210]], 2, PALETTE.oliveDark, 0.5);
    });
  },
  party_card(ctx, random) {
    shadow(ctx, C, 216, 66);
    withTransform(ctx, { pivot: [C, C], rotate: -0.14 }, () => {
      paint(ctx, random, rect(78, 54, 100, 140), PALETTE.cadmium, ALL, { outline: 4, shade: 0.25 });
      paint(ctx, random, rect(104, 84, 48, 30), PALETTE.ochreLight, ALL, { outline: 2, brush: false });
      scribbles(ctx, random, { x: 96, y: 136, width: 64, height: 32 }, 2, PALETTE.ochreLight, 3);
      line(ctx, [[86, 54], [86, 194]], 2, PALETTE.terracottaDark, 0.6);
    });
  },
  soap_dish(ctx, random) {
    shadow(ctx, C, 196, 104);
    paint(ctx, random, ellipse(C, 150, 104, 50), PALETTE.blueLight, ALL, { outline: 4 });
    paint(ctx, random, ellipse(C, 142, 82, 32), PALETTE.blue, ALL, { outline: 3, brush: false });
    for (let x = 70; x <= 186; x += 16) line(ctx, [[x, 128], [x + 2, 156]], 3, PALETTE.blueDark, 0.45);
    line(ctx, [[60, 134], [96, 112]], 5, '#ffffff', 0.5);
  },
};

export function drawItem(ctx: Ctx, random: Random, evidence: EvidenceId): void {
  PAINTERS[evidence](ctx, random);
}
