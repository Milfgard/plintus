import { existsSync } from 'node:fs';
import path from 'node:path';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { PLACEHOLDER_SIZES, type ArtEntry } from '../../src/data/art';
import { PROJECT_ROOT } from '../ink/paths.ts';
import { drawBackground } from './backgrounds.ts';
import { drawCharacter } from './characters.ts';
import { drawEnding } from './endings.ts';
import { drawIllustration } from './illustrations.ts';
import { drawItem } from './items.ts';
import { createRandom, seedFrom } from './paint.ts';

/** Шрифт подписей заглушек — тот же, что в интерфейсе (латиница: подписи — это id). */
const LABEL_FONT = 'node_modules/@fontsource/underdog/files/underdog-latin-400-normal.woff2';

let fontsReady = false;

function ensureFonts(): void {
  if (fontsReady) return;
  const file = path.join(PROJECT_ROOT, LABEL_FONT);
  if (!existsSync(file) || GlobalFonts.registerFromPath(file, 'Underdog') === null) {
    throw new Error(`Не удалось подключить шрифт подписей ${LABEL_FONT}: выполните npm install`);
  }
  fontsReady = true;
}

/** Рисует заглушку для записи манифеста и возвращает PNG. */
export async function renderPlaceholder(entry: ArtEntry): Promise<Buffer> {
  ensureFonts();
  const size = PLACEHOLDER_SIZES[entry.kind];
  const canvas = createCanvas(size.width, size.height);
  const ctx = canvas.getContext('2d');
  const random = createRandom(seedFrom(entry.path));
  switch (entry.kind) {
    case 'background':
      drawBackground(ctx, random, entry.background);
      break;
    case 'portrait':
      drawCharacter(ctx, random, entry.philosopher, entry.emotion);
      break;
    case 'item':
      drawItem(ctx, random, entry.evidence);
      break;
    case 'ending':
      drawEnding(ctx, random, entry.ending);
      break;
    case 'illustration':
      drawIllustration(ctx, random, entry.illustration);
      break;
  }
  return canvas.encode('png');
}
