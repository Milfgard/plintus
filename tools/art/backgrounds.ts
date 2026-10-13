import type { BackgroundId } from '../../src/data/art';
import {
  between,
  blob,
  brushStrokes,
  curve,
  ellipse,
  line,
  PALETTE,
  paint,
  paperGrain,
  polygon,
  rect,
  roundRect,
  scribbles,
  tag,
  type Box,
  type Ctx,
  type Random,
} from './paint.ts';

/**
 * Заглушки фонов 1920×1080. По арт-библии: нижняя треть спокойная (её закрывает окно
 * диалога), правая треть не перегружена (там стоит портрет), предметы-хотспоты читаются
 * силуэтом, людей, тараканов и букв на фонах нет. Один акцент красного кадмия на кадр.
 */

const W = 1920;
const H = 1080;
const FULL: Box = { x: 0, y: 0, width: W, height: H };

function box(x: number, y: number, width: number, height: number): Box {
  return { x, y, width, height };
}

function fillRect(ctx: Ctx, random: Random, area: Box, color: string, brush = true): void {
  paint(ctx, random, rect(area.x, area.y, area.width, area.height), color, area, {
    outline: 0,
    shade: 0,
    brush: brush ? { density: 3, length: [12, 34], width: [8, 18], alpha: [0.02, 0.045] } : false,
  });
}

/** Обои: ряды мелких цветочков со сдвигом через ряд. */
function wallpaper(ctx: Ctx, random: Random, area: Box, base: string, motif: string, accent: string): void {
  fillRect(ctx, random, area, base);
  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  ctx.clip();
  const step = 92;
  for (let row = 0; row * step < area.height + step; row += 1) {
    for (let col = -1; col * step < area.width + step; col += 1) {
      const x = area.x + col * step + (row % 2 === 0 ? 0 : step / 2) + between(random, -2, 2);
      const y = area.y + row * step + between(random, -2, 2);
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = motif;
      for (let petal = 0; petal < 4; petal += 1) {
        const angle = (petal * Math.PI) / 2 + 0.4;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(angle) * 9, y + Math.sin(angle) * 9, 8, 5, angle, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.18;
      ctx.strokeStyle = motif;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + step / 4, y + step / 2 - 10);
      ctx.quadraticCurveTo(x + step / 2, y + step / 2 - 26, x + (step * 3) / 4, y + step / 2 - 10);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Пол: полосы досок или линолеума с едва заметной разницей тона. */
function floor(ctx: Ctx, random: Random, top: number, color: string, seam: string): void {
  fillRect(ctx, random, box(0, top, W, H - top), color);
  for (let y = top + 34; y < H; y += 46 + (y - top) * 0.18) {
    line(ctx, [[0, y], [W, y + between(random, -3, 3)]], 2, seam, 0.25);
  }
}

function plinth(ctx: Ctx, random: Random, y: number, color: string = PALETTE.brown): void {
  paint(ctx, random, rect(0, y, W, 20), color, box(0, y, W, 20), { outline: 0, shade: 0 });
  line(ctx, [[0, y], [W, y]], 3, PALETTE.brownDark, 0.6);
}

/** Луч света: тёплое пятно поверх кадра. */
function glow(ctx: Ctx, cx: number, cy: number, radius: number, strength: number): void {
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  gradient.addColorStop(0, `rgba(255, 240, 200, ${strength})`);
  gradient.addColorStop(1, 'rgba(255, 240, 200, 0)');
  ctx.save();
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function finish(ctx: Ctx, random: Random, id: BackgroundId): void {
  paperGrain(ctx, random, FULL, 0.32);
  tag(ctx, `placeholder · bg/${id}`, 230, 1040, 26);
}

// ---- Кухня ----

function kitchen(ctx: Ctx, random: Random): void {
  wallpaper(ctx, random, box(0, 0, W, 520), '#ecdcb5', PALETTE.blue, PALETTE.olive);
  fillRect(ctx, random, box(0, 520, W, 290), '#a9ad78');
  line(ctx, [[0, 520], [W, 520]], 6, PALETTE.oliveDark, 0.8);
  floor(ctx, random, 810, '#8a6448', PALETTE.brownDark);
  plinth(ctx, random, 798);

  // Окно справа сверху: источник света, правая треть остаётся лёгкой.
  paint(ctx, random, rect(1400, 110, 380, 360), PALETTE.creamLight, box(1400, 110, 380, 360), { outline: 5 });
  const sky = ctx.createLinearGradient(0, 130, 0, 450);
  sky.addColorStop(0, '#c9dae2');
  sky.addColorStop(1, '#eae2c8');
  ctx.save();
  ctx.fillStyle = sky;
  ctx.fillRect(1422, 132, 336, 316);
  ctx.restore();
  line(ctx, [[1590, 132], [1590, 448]], 10, PALETTE.creamLight, 1);
  line(ctx, [[1422, 280], [1758, 280]], 10, PALETTE.creamLight, 1);
  paint(ctx, random, rect(1380, 466, 420, 22), PALETTE.creamShade, box(1380, 466, 420, 22), { outline: 3 });
  for (const x of [1400, 1700]) {
    paint(ctx, random, blob([[x, 100], [x + 80, 100], [x + 90, 300], [x + 60, 330], [x + 10, 320]]), PALETTE.ochreLight, box(x, 100, 90, 230), { outline: 3 });
  }

  // Холодильник «ЗиЛ».
  paint(ctx, random, roundRect(90, 230, 270, 580, [70, 70, 10, 10]), '#f1ead9', box(90, 230, 270, 580), { outline: 5, shade: 0.22 });
  line(ctx, [[96, 520], [354, 520]], 3, PALETTE.creamShade, 1);
  paint(ctx, random, roundRect(300, 400, 26, 110, 10), PALETTE.chrome, box(300, 400, 26, 110), { outline: 3 });
  scribbles(ctx, random, box(160, 300, 90, 18), 1, PALETTE.chrome, 4);

  // Плита с кастрюлей.
  paint(ctx, random, rect(420, 520, 280, 290), '#efe8d8', box(420, 520, 280, 290), { outline: 5, shade: 0.2 });
  paint(ctx, random, rect(410, 500, 300, 26), '#ddd5c2', box(410, 500, 300, 26), { outline: 4 });
  paint(ctx, random, rect(460, 600, 200, 150), '#c9c1ae', box(460, 600, 200, 150), { outline: 4 });
  for (const x of [470, 520, 600, 650]) {
    paint(ctx, random, ellipse(x, 570, 14, 14), PALETTE.brownDark, box(x - 14, 556, 28, 28), { outline: 2, brush: false });
  }
  paint(ctx, random, roundRect(450, 400, 130, 100, [6, 6, 20, 20]), PALETTE.terracotta, box(450, 400, 130, 100), { outline: 4 });
  paint(ctx, random, ellipse(515, 400, 70, 14), PALETTE.terracottaDark, box(445, 386, 140, 28), { outline: 4 });

  // Отрывной календарь.
  paint(ctx, random, rect(520, 250, 100, 120), PALETTE.creamLight, box(520, 250, 100, 120), { outline: 4 });
  paint(ctx, random, rect(520, 250, 100, 30), PALETTE.blue, box(520, 250, 100, 30), { outline: 4 });
  scribbles(ctx, random, box(536, 296, 70, 60), 3, PALETTE.brownLight, 4);

  // Раковина со шкафчиком, дверца открыта; кран с красным вентилем — акцент кадра.
  paint(ctx, random, rect(780, 590, 280, 220), '#b98b55', box(780, 590, 280, 220), { outline: 5 });
  paint(ctx, random, rect(790, 600, 130, 200), '#2f2219', box(790, 600, 130, 200), { outline: 3, brush: false });
  curve(ctx, [[850, 600], [850, 680], [880, 700], [880, 740]], 14, PALETTE.chrome, 0.9);
  paint(ctx, random, polygon([[790, 600], [720, 630], [720, 830], [790, 800]]), '#c99c64', box(720, 600, 70, 230), { outline: 4 });
  paint(ctx, random, rect(930, 610, 120, 190), '#c39558', box(930, 610, 120, 190), { outline: 3 });
  paint(ctx, random, rect(760, 552, 320, 44), '#f1ead9', box(760, 552, 320, 44), { outline: 5 });
  paint(ctx, random, ellipse(920, 560, 120, 18), '#cfc8b6', box(800, 542, 240, 36), { outline: 3, brush: false });
  line(ctx, [[920, 460], [920, 510], [880, 510], [880, 540]], 12, PALETTE.chrome, 1);
  paint(ctx, random, ellipse(920, 452, 20, 12), PALETTE.cadmium, box(900, 440, 40, 24), { outline: 3 });
  paint(ctx, random, blob([[880, 556], [888, 572], [880, 580], [872, 572]]), PALETTE.blueLight, box(870, 552, 20, 30), { outline: 2, outlineColor: PALETTE.blueDark });

  // Радиоточка.
  paint(ctx, random, roundRect(1140, 340, 110, 90, 10), '#7a5638', box(1140, 340, 110, 90), { outline: 4 });
  for (let y = 360; y < 420; y += 12) line(ctx, [[1158, y], [1232, y]], 3, PALETTE.ochreLight, 0.6);
  curve(ctx, [[1195, 430], [1205, 520], [1180, 600], [1200, 800]], 3, PALETTE.brownDark, 0.6);

  // Стол под клеёнкой в клетку.
  const cloth = polygon([[1090, 640], [1360, 640], [1376, 730], [1074, 730]]);
  paint(ctx, random, cloth, PALETTE.creamLight, box(1074, 640, 302, 90), { outline: 4 });
  ctx.save();
  ctx.clip(cloth);
  for (let x = 1074; x < 1380; x += 30) line(ctx, [[x, 640], [x, 730]], 12, PALETTE.blue, 0.35);
  for (let y = 648; y < 730; y += 30) line(ctx, [[1070, y], [1380, y]], 12, PALETTE.blue, 0.35);
  ctx.restore();
  for (const x of [1104, 1336]) paint(ctx, random, rect(x, 730, 18, 80), PALETTE.brown, box(x, 730, 18, 80), { outline: 3 });
  paint(ctx, random, roundRect(1190, 596, 56, 48, [4, 4, 16, 16]), PALETTE.white, box(1190, 596, 56, 48), { outline: 3 });

  // Тапок у двери.
  paint(ctx, random, blob([[200, 846], [300, 838], [328, 856], [300, 874], [200, 870]]), PALETTE.terracotta, box(196, 836, 134, 40), { outline: 3 });

  glow(ctx, 1590, 280, 900, 0.22);
  finish(ctx, random, 'kitchen');
}

// ---- Ванная ----

function bathroom(ctx: Ctx, random: Random): void {
  fillRect(ctx, random, box(0, 0, W, 380), '#efe3c4');
  fillRect(ctx, random, box(0, 380, W, 420), '#b9cbd3');
  for (let x = 0; x < W; x += 64) line(ctx, [[x, 380], [x, 800]], 2, '#8fa6b2', 0.6);
  for (let y = 380; y < 800; y += 64) line(ctx, [[0, y], [W, y]], 2, '#8fa6b2', 0.6);
  line(ctx, [[0, 380], [W, 380]], 6, PALETTE.blueDark, 0.7);
  fillRect(ctx, random, box(0, 800, W, 280), '#c99a73');
  for (let x = 0; x < W; x += 80) line(ctx, [[x, 800], [x - 40, H]], 2, PALETTE.brown, 0.18);
  plinth(ctx, random, 792, '#8fa6b2');

  // Маленькое окошко под потолком справа.
  paint(ctx, random, rect(1520, 80, 220, 120), '#f3dc9b', box(1520, 80, 220, 120), { outline: 5 });
  line(ctx, [[1630, 80], [1630, 200]], 8, PALETTE.creamLight, 1);

  // Чугунная ванна на лапах, кран над ней.
  paint(ctx, random, roundRect(60, 540, 720, 230, [10, 10, 90, 90]), '#f3eee3', box(60, 540, 720, 230), { outline: 5, shade: 0.25 });
  paint(ctx, random, roundRect(48, 520, 744, 36, 14), '#e7e0d0', box(48, 520, 744, 36), { outline: 4 });
  for (const x of [130, 690]) paint(ctx, random, blob([[x - 26, 760], [x + 26, 760], [x + 20, 800], [x - 20, 800]]), PALETTE.ochreDark, box(x - 26, 760, 52, 40), { outline: 3 });
  line(ctx, [[120, 400], [120, 470], [170, 470], [170, 500]], 12, PALETTE.chrome, 1);
  paint(ctx, random, blob([[170, 512], [176, 526], [170, 532], [164, 526]]), PALETTE.blueLight, box(160, 508, 20, 28), { outline: 2, outlineColor: PALETTE.blueDark });
  paint(ctx, random, ellipse(640, 512, 46, 12), '#d8b9c4', box(594, 500, 92, 24), { outline: 3 });

  // Полка с лампочкой.
  paint(ctx, random, rect(560, 300, 260, 18), PALETTE.creamShade, box(560, 300, 260, 18), { outline: 3 });
  paint(ctx, random, ellipse(640, 262, 24, 30), '#f7efcf', box(616, 232, 48, 60), { outline: 3 });
  paint(ctx, random, rect(630, 286, 20, 14), PALETTE.chrome, box(630, 286, 20, 14), { outline: 2, brush: false });
  paint(ctx, random, roundRect(720, 240, 50, 60, 6), '#9a6a3a', box(720, 240, 50, 60), { outline: 3 });

  // Раковина и зеркало.
  paint(ctx, random, roundRect(900, 200, 200, 250, 6), PALETTE.brown, box(900, 200, 200, 250), { outline: 5 });
  paint(ctx, random, rect(918, 218, 164, 214), '#cfe0e6', box(918, 218, 164, 214), { outline: 2, brush: false });
  for (const x of [950, 990]) line(ctx, [[x, 400], [x + 70, 240]], 8, '#ffffff', 0.45);
  paint(ctx, random, rect(970, 600, 60, 200), '#ece6d8', box(970, 600, 60, 200), { outline: 4 });
  paint(ctx, random, roundRect(890, 520, 220, 86, [8, 8, 40, 40]), '#f3eee3', box(890, 520, 220, 86), { outline: 5 });
  line(ctx, [[1000, 480], [1000, 520]], 10, PALETTE.chrome, 1);

  // Шкафчик.
  paint(ctx, random, rect(1150, 170, 160, 210), '#a77a4e', box(1150, 170, 160, 210), { outline: 5 });
  paint(ctx, random, ellipse(1290, 280, 6, 6), PALETTE.chrome, box(1284, 274, 12, 12), { outline: 2, brush: false });

  // Труба с газетой; вентиль на трубе — акцент кадра.
  paint(ctx, random, rect(1370, 0, 30, 800), '#c9b48f', box(1370, 0, 30, 800), { outline: 4 });
  paint(ctx, random, polygon([[1352, 420], [1420, 420], [1440, 560], [1336, 560]]), PALETTE.creamLight, box(1336, 420, 104, 140), { outline: 3 });
  scribbles(ctx, random, box(1350, 440, 76, 110), 6, PALETTE.brownLight, 3);
  paint(ctx, random, ellipse(1385, 640, 22, 22), PALETTE.cadmium, box(1363, 618, 44, 44), { outline: 3 });

  glow(ctx, 1630, 140, 700, 0.2);
  finish(ctx, random, 'bathroom');
}

// ---- Комната ----

function room(ctx: Ctx, random: Random): void {
  wallpaper(ctx, random, box(0, 0, W, 800), '#e6cf9f', PALETTE.terracotta, PALETTE.olive);
  floor(ctx, random, 810, '#9a6b45', PALETTE.brownDark);
  plinth(ctx, random, 790);
  paint(ctx, random, rect(1700, 792, 64, 16), '#140d08', box(1700, 792, 64, 16), { outline: 0, brush: false });

  // Ковёр на стене; середина ковра — акцент кадра.
  const carpet = box(380, 110, 600, 380);
  paint(ctx, random, rect(carpet.x, carpet.y, carpet.width, carpet.height), PALETTE.terracottaDark, carpet, { outline: 5 });
  paint(ctx, random, rect(410, 140, 540, 320), PALETTE.terracotta, carpet, { outline: 3 });
  for (let x = 420; x < 960; x += 36) {
    paint(ctx, random, polygon([[x, 126], [x + 14, 116], [x + 28, 126], [x + 14, 136]]), PALETTE.ochreLight, carpet, { outline: 0, brush: false });
    paint(ctx, random, polygon([[x, 474], [x + 14, 464], [x + 28, 474], [x + 14, 484]]), PALETTE.ochreLight, carpet, { outline: 0, brush: false });
  }
  paint(ctx, random, polygon([[680, 180], [860, 300], [680, 420], [500, 300]]), PALETTE.ochre, carpet, { outline: 3 });
  paint(ctx, random, polygon([[680, 240], [770, 300], [680, 360], [590, 300]]), PALETTE.cadmium, carpet, { outline: 3 });
  for (let x = 386; x < 980; x += 14) line(ctx, [[x, 490], [x, 506]], 2, PALETTE.ochreDark, 0.7);

  // Книжная полка.
  paint(ctx, random, rect(70, 180, 240, 620), PALETTE.brown, box(70, 180, 240, 620), { outline: 5 });
  const spines = [PALETTE.olive, PALETTE.ochre, PALETTE.blue, PALETTE.terracotta, PALETTE.oliveLight, PALETTE.blueDark];
  for (let shelf = 0; shelf < 4; shelf += 1) {
    const top = 200 + shelf * 150;
    paint(ctx, random, rect(84, top + 130, 212, 12), PALETTE.brownDark, box(84, top + 130, 212, 12), { outline: 0, brush: false });
    let x = 90;
    while (x < 280) {
      const width = between(random, 18, 32);
      const height = between(random, 90, 124);
      const color = spines[Math.floor(random() * spines.length)] ?? PALETTE.olive;
      paint(ctx, random, rect(x, top + 130 - height, width, height), color, box(x, top, width, 130), { outline: 2, brush: false });
      x += width + 3;
    }
  }

  // Сервант с посудой; под ножкой — том.
  paint(ctx, random, rect(1060, 300, 300, 470), '#8a5d3b', box(1060, 300, 300, 470), { outline: 5 });
  paint(ctx, random, rect(1080, 320, 260, 200), '#d6e0dd', box(1080, 320, 260, 200), { outline: 3, brush: false });
  for (const x of [1110, 1180, 1250]) {
    paint(ctx, random, roundRect(x, 440, 50, 60, [4, 4, 14, 14]), PALETTE.white, box(x, 440, 50, 60), { outline: 3 });
    paint(ctx, random, ellipse(x + 25, 400, 30, 30), PALETTE.creamLight, box(x - 5, 370, 60, 60), { outline: 3 });
  }
  paint(ctx, random, rect(1080, 540, 125, 210), '#9b6c47', box(1080, 540, 125, 210), { outline: 3 });
  paint(ctx, random, rect(1215, 540, 125, 210), '#9b6c47', box(1215, 540, 125, 210), { outline: 3 });
  paint(ctx, random, rect(1070, 770, 20, 18), PALETTE.brownDark, box(1070, 770, 20, 18), { outline: 2, brush: false });
  paint(ctx, random, rect(1312, 770, 70, 22), PALETTE.oliveDark, box(1312, 770, 70, 22), { outline: 3 });
  paint(ctx, random, rect(1330, 752, 20, 18), PALETTE.brownDark, box(1330, 752, 20, 18), { outline: 2, brush: false });

  // Шахматный столик с недоигранной партией.
  paint(ctx, random, rect(540, 660, 280, 22), PALETTE.brown, box(540, 660, 280, 22), { outline: 4 });
  for (const x of [566, 778]) paint(ctx, random, rect(x, 682, 16, 118), PALETTE.brown, box(x, 682, 16, 118), { outline: 3 });
  const board = polygon([[580, 662], [780, 662], [760, 626], [600, 626]]);
  paint(ctx, random, board, PALETTE.creamLight, box(580, 626, 200, 36), { outline: 3, brush: false });
  ctx.save();
  ctx.clip(board);
  for (let i = 0; i < 8; i += 1) {
    for (let j = 0; j < 2; j += 1) {
      if ((i + j) % 2 === 0) continue;
      ctx.fillStyle = PALETTE.brown;
      ctx.fillRect(580 + i * 25, 626 + j * 18, 25, 18);
    }
  }
  ctx.restore();
  for (const [x, color] of [[630, PALETTE.white], [690, PALETTE.ink], [730, PALETTE.white]] as const) {
    paint(ctx, random, blob([[x - 8, 630], [x + 8, 630], [x + 5, 606], [x, 596], [x - 5, 606]]), color, box(x - 8, 596, 16, 34), { outline: 2, brush: false });
  }

  // Тумбочка с будильником.
  paint(ctx, random, rect(1420, 640, 150, 160), PALETTE.brownLight, box(1420, 640, 150, 160), { outline: 4 });
  paint(ctx, random, ellipse(1495, 600, 38, 38), PALETTE.olive, box(1457, 562, 76, 76), { outline: 4 });
  paint(ctx, random, ellipse(1495, 600, 28, 28), PALETTE.creamLight, box(1467, 572, 56, 56), { outline: 2, brush: false });
  line(ctx, [[1495, 600], [1495, 580]], 3);
  line(ctx, [[1495, 600], [1510, 606]], 3);

  glow(ctx, 700, 160, 1000, 0.18);
  finish(ctx, random, 'room');
}

// ---- Титул: дверь квартиры ----

function title(ctx: Ctx, random: Random): void {
  fillRect(ctx, random, box(0, 0, W, 560), '#ece3cf');
  fillRect(ctx, random, box(0, 560, W, 380), '#8fa7a0');
  line(ctx, [[0, 560], [W, 560]], 6, PALETTE.oliveDark, 0.7);
  fillRect(ctx, random, box(0, 940, W, 140), '#b88c64');
  for (let x = 0; x < W; x += 70) line(ctx, [[x, 940], [x, H]], 2, PALETTE.brown, 0.3);

  // Наличник и дверь, обитая дерматином, со шляпками гвоздей.
  paint(ctx, random, rect(940, 110, 480, 840), PALETTE.creamShade, box(940, 110, 480, 840), { outline: 5 });
  const door = box(980, 150, 400, 790);
  paint(ctx, random, rect(door.x, door.y, door.width, door.height), '#7a4632', door, { outline: 5, shade: 0.3 });
  ctx.save();
  ctx.beginPath();
  ctx.rect(door.x, door.y, door.width, door.height);
  ctx.clip();
  for (let k = -800; k < 800; k += 80) {
    line(ctx, [[door.x + k, door.y], [door.x + k + 790, door.y + 790]], 3, '#5d3424', 0.7);
    line(ctx, [[door.x + door.width - k, door.y], [door.x + door.width - k - 790, door.y + 790]], 3, '#5d3424', 0.7);
  }
  ctx.restore();
  for (let row = 0; row <= 10; row += 1) {
    for (let col = 0; col <= 5; col += 1) {
      const x = door.x + col * 80 - (row % 2) * 40;
      const y = door.y + row * 80 - 40 + (row % 2) * 40;
      if (x <= door.x || x >= door.x + door.width || y <= door.y || y >= door.y + door.height) continue;
      ctx.save();
      ctx.fillStyle = PALETTE.ochreLight;
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  // Табличка без текста, глазок, ручка с красной кнопкой звонка рядом.
  paint(ctx, random, roundRect(1120, 230, 120, 56, 8), PALETTE.ochre, box(1120, 230, 120, 56), { outline: 4 });
  scribbles(ctx, random, box(1136, 246, 88, 24), 1, PALETTE.ochreDark, 4);
  paint(ctx, random, ellipse(1180, 360, 12, 12), PALETTE.chrome, box(1168, 348, 24, 24), { outline: 3 });
  paint(ctx, random, roundRect(1020, 520, 70, 22, 10), PALETTE.chrome, box(1020, 520, 70, 22), { outline: 3 });
  paint(ctx, random, roundRect(1460, 480, 50, 70, 6), PALETTE.creamLight, box(1460, 480, 50, 70), { outline: 3 });
  paint(ctx, random, ellipse(1485, 515, 13, 13), PALETTE.cadmium, box(1472, 502, 26, 26), { outline: 3 });

  // Щель под дверью, усы выглядывают на коврик.
  paint(ctx, random, rect(980, 930, 400, 12), '#150d08', box(980, 930, 400, 12), { outline: 0, brush: false });
  paint(ctx, random, rect(1020, 950, 320, 70), PALETTE.olive, box(1020, 950, 320, 70), { outline: 4 });
  for (let x = 1040; x < 1330; x += 28) line(ctx, [[x, 956], [x, 1014]], 3, PALETTE.oliveDark, 0.5);
  curve(ctx, [[1150, 938], [1110, 990], [1040, 1010], [990, 990]], 5, PALETTE.brownDark, 0.95);
  curve(ctx, [[1180, 938], [1210, 996], [1290, 1016], [1350, 992]], 5, PALETTE.brownDark, 0.95);

  // Лампа на площадке.
  brushStrokes(ctx, random, box(1080, 0, 200, 60), { density: 3, alpha: [0.03, 0.06] });
  glow(ctx, 1180, 40, 1100, 0.34);
  finish(ctx, random, 'title');
}

// ---- За плинтусом: плинтус крупно, щель левее центра ----

function plinthCloseUp(ctx: Ctx, random: Random): void {
  wallpaper(ctx, random, box(0, 0, W, 690), '#d9c08c', PALETTE.terracotta, PALETTE.olive);
  floor(ctx, random, 840, '#8a5d3b', PALETTE.brownDark);
  // Широкая доска плинтуса во весь кадр.
  paint(ctx, random, rect(0, 690, W, 150), '#b98b55', box(0, 690, W, 150), { outline: 0, shade: 0 });
  line(ctx, [[0, 690], [W, 690]], 5, PALETTE.brownDark, 0.7);
  line(ctx, [[0, 840], [W, 840]], 6, PALETTE.brownDark, 0.8);
  // Щель: тёмный зазор между плинтусом и стеной, в глубине — шляпка гвоздя.
  const crack = polygon([[748, 690], [792, 690], [786, 760], [796, 840], [742, 840], [752, 760]]);
  paint(ctx, random, crack, '#140d08', box(742, 690, 54, 150), { outline: 3, brush: false });
  paint(ctx, random, ellipse(770, 812, 12, 6), PALETTE.chrome, box(758, 806, 24, 12), { outline: 2, brush: false });
  glow(ctx, 770, 760, 900, 0.16);
  finish(ctx, random, 'plinth');
}

const PAINTERS: { readonly [K in BackgroundId]: (ctx: Ctx, random: Random) => void } = {
  kitchen,
  bathroom,
  room,
  title,
  plinth: plinthCloseUp,
};

export function drawBackground(ctx: Ctx, random: Random, id: BackgroundId): void {
  PAINTERS[id](ctx, random);
}
