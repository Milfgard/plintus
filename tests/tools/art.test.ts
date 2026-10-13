import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ART_DIR,
  ART_MANIFEST,
  BACKGROUND_IDS,
  ILLUSTRATION_IDS,
  PLACEHOLDER_SIZES,
  PORTRAIT_CANVAS,
  PORTRAIT_FLOOR,
  PORTRAIT_STAGING,
  PORTRAIT_SWAY,
  portraitPath,
  type ArtEntry,
  type ArtKind,
} from '../../src/data/art';
import { EMOTION_IDS, PHILOSOPHER_IDS } from '../../src/data/characters';
import { ENDING_IDS } from '../../src/data/endings';
import { EVIDENCE_IDS } from '../../src/data/evidence';
import { selectEntries, writePlaceholders } from '../../tools/art/placeholders';
import { renderPlaceholder } from '../../tools/art/render';
import { PROJECT_ROOT } from '../../tools/ink/paths';

interface PngHeader {
  readonly width: number;
  readonly height: number;
  /** 6 — RGBA (есть прозрачность). */
  readonly colorType: number;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngHeader(data: Buffer): PngHeader {
  expect(data.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  expect(data.toString('ascii', 12, 16)).toBe('IHDR');
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), colorType: data.readUInt8(25) };
}

function firstOfEachKind(): ArtEntry[] {
  const kinds: ArtKind[] = ['background', 'portrait', 'item', 'ending', 'illustration'];
  return kinds.map((kind) => {
    const entry = ART_MANIFEST.find((candidate) => candidate.kind === kind);
    if (entry === undefined) throw new Error(`В манифесте нет записей вида ${kind}`);
    return entry;
  });
}

describe('манифест арта', () => {
  it('покрывает фоны, все эмоции всех тараканов, все улики, концовки и иллюстрации', () => {
    const count = (kind: ArtKind) => ART_MANIFEST.filter((entry) => entry.kind === kind).length;
    expect(count('background')).toBe(BACKGROUND_IDS.length);
    expect(BACKGROUND_IDS).toContain('plinth');
    expect(count('illustration')).toBe(ILLUSTRATION_IDS.length);
    expect(count('portrait')).toBe(PHILOSOPHER_IDS.length * EMOTION_IDS.length);
    expect(count('item')).toBe(EVIDENCE_IDS.length);
    expect(count('ending')).toBe(ENDING_IDS.length);
    expect(new Set(ART_MANIFEST.map((entry) => entry.path)).size).toBe(ART_MANIFEST.length);
  });

  it('имена файлов по арт-библии', () => {
    const paths = ART_MANIFEST.map((entry) => entry.path);
    expect(paths).toContain('bg/kitchen.png');
    expect(paths).toContain('chars/seneca_defeated.png');
    expect(paths).toContain('items/house_register.png');
    expect(paths).toContain('endings/hero_leaves.png');
    expect(paths).toContain('bg/plinth.png');
    expect(paths).toContain('illustrations/tea.png');
  });
});

function artHeader(entryPath: string): PngHeader {
  const file = path.join(PROJECT_ROOT, ART_DIR, entryPath);
  expect(existsSync(file), `нет ${ART_DIR}/${entryPath}: npm run art:placeholders`).toBe(true);
  return pngHeader(readFileSync(file));
}

describe('набор арта в репозитории', () => {
  it.each(ART_MANIFEST.map((entry) => [entry.path, entry] as const))('%s: есть, PNG ожидаемого размера', (_, entry) => {
    const header = artHeader(entry.path);
    const expected = PLACEHOLDER_SIZES[entry.kind];
    if (entry.kind === 'portrait') {
      // Размер из манифеста — наименьший холст: HD-нарезка растит его под фигуры в родном разрешении.
      expect(header.height).toBeGreaterThanOrEqual(expected.height);
      expect(header.width).toBeGreaterThanOrEqual(expected.width);
    } else {
      expect({ width: header.width, height: header.height }).toEqual({ width: expected.width, height: expected.height });
    }
    if (entry.kind === 'portrait' || entry.kind === 'item') {
      // Спрайты кладутся поверх фона — нужна прозрачность.
      expect(header.colorType).toBe(6);
    }
  });

  it.each(PHILOSOPHER_IDS)('%s: все эмоции на одном холсте — смена эмоции не меняет рост и положение', (philosopher) => {
    const sizes = EMOTION_IDS.map((emotion) => {
      const { width, height } = artHeader(portraitPath(philosopher, emotion));
      return `${width}×${height}`;
    });
    expect(new Set(sizes).size).toBe(1);
  });
});

interface AlphaBounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/** Описанный прямоугольник непрозрачных пикселей спрайта. */
async function alphaBounds(entryPath: string): Promise<AlphaBounds> {
  const image = await loadImage(readFileSync(path.join(PROJECT_ROOT, ART_DIR, entryPath)));
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  let left = image.width;
  let top = image.height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if ((data[(y * image.width + x) * 4 + 3] ?? 0) <= 8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { left, top, right: right + 1, bottom: bottom + 1, width: image.width, height: image.height };
}

/** Правый край колонки реплик и окна диалога в диспуте: .narrative--dispute (left 48 + width 1180), src/styles/dialog.css. */
const CHOICES_RIGHT = 48 + 1180;
/** Нижний край шкалы Убеждённости (замер в tests/e2e/portraits.spec.ts). */
const GAUGE_BOTTOM = 196;
/** Дыхание и покачивание портрета (src/render/Portrait.ts): масштаб по вертикали и наклон от ног. */
const BREATH = 0.015;
const SWAY_ANGLE = 0.008;

describe('постановка портретов в диспуте (PORTRAIT_STAGING)', () => {
  it.each(PHILOSOPHER_IDS)('%s: на полу сцены, не заходит под реплики и шкалу, не выходит за кадр', async (philosopher) => {
    const staging = PORTRAIT_STAGING[philosopher];
    for (const emotion of EMOTION_IDS) {
      const bounds = await alphaBounds(portraitPath(philosopher, emotion));
      const figure = bounds.height * (1 - PORTRAIT_CANVAS.top - PORTRAIT_CANVAS.feet);
      const scale = staging.height / figure;
      const feet = bounds.height * (1 - PORTRAIT_CANVAS.feet);
      const toScreenX = (x: number): number => staging.x + (x - bounds.width / 2) * scale;
      const tilt = staging.height * SWAY_ANGLE;
      const where = `${philosopher}_${emotion}`;
      // Ноги — на линии пола: нижний непрозрачный пиксель лежит на линии ног холста.
      expect(Math.abs(bounds.bottom - feet), where).toBeLessThanOrEqual(2);
      expect(toScreenX(bounds.left) - PORTRAIT_SWAY - tilt, where).toBeGreaterThanOrEqual(CHOICES_RIGHT + 8);
      expect(toScreenX(bounds.right) + PORTRAIT_SWAY + tilt, where).toBeLessThanOrEqual(1920);
      const top = PORTRAIT_FLOOR - (feet - bounds.top) * scale * (1 + BREATH);
      expect(top, where).toBeGreaterThanOrEqual(GAUGE_BOTTOM + 8);
    }
  });
});

describe('генератор заглушек', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'plintus-art-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it.each(firstOfEachKind().map((entry) => [entry.kind, entry] as const))(
    '%s: размер по манифесту, RGBA',
    async (kind, entry) => {
      const header = pngHeader(await renderPlaceholder(entry));
      expect({ width: header.width, height: header.height }).toEqual(PLACEHOLDER_SIZES[kind]);
      expect(header.colorType).toBe(6);
    },
  );

  it('не перезаписывает существующий файл без --force', async () => {
    const only = ['items/crumbs'];
    expect(await writePlaceholders({ root, only })).toEqual([{ path: 'items/crumbs.png', status: 'written' }]);
    const file = path.join(root, ART_DIR, 'items/crumbs.png');
    const written = statSync(file).mtimeMs;
    expect(await writePlaceholders({ root, only })).toEqual([{ path: 'items/crumbs.png', status: 'skipped' }]);
    expect(statSync(file).mtimeMs).toBe(written);
    expect(await writePlaceholders({ root, only, force: true })).toEqual([{ path: 'items/crumbs.png', status: 'written' }]);
  });

  it('создаёт только недостающие файлы: существующий фон остаётся как был, новая иллюстрация появляется', async () => {
    const existing = path.join(root, ART_DIR, 'bg/plinth.png');
    mkdirSync(path.dirname(existing), { recursive: true });
    writeFileSync(existing, 'финальный арт');
    expect(await writePlaceholders({ root, only: ['bg/plinth', 'illustrations/'] })).toEqual([
      { path: 'bg/plinth.png', status: 'skipped' },
      { path: 'illustrations/tea.png', status: 'written' },
    ]);
    expect(readFileSync(existing, 'utf8')).toBe('финальный арт');
    const header = pngHeader(readFileSync(path.join(root, ART_DIR, 'illustrations/tea.png')));
    expect({ width: header.width, height: header.height }).toEqual(PLACEHOLDER_SIZES.illustration);
  });

  it('фильтр --only по префиксу пути', () => {
    expect(selectEntries(['chars/seneca']).map((entry) => entry.path)).toEqual([
      'chars/seneca_calm.png',
      'chars/seneca_smug.png',
      'chars/seneca_shaken.png',
      'chars/seneca_defeated.png',
    ]);
    expect(selectEntries()).toHaveLength(ART_MANIFEST.length);
  });
});
