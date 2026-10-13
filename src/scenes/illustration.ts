import type { ArtPath } from '../data/art';
import { artUrl } from '../render/assets';
import { el } from '../ui/dom';

/**
 * Иллюстрация экрана в рамке, как в книге: вертикальная панель (концовки, «Вы ушли пить чай»)
 * на бумажном паспарту, с медленным наездом внутри рамки. Ждёт декодирования картинки,
 * чтобы экран открылся уже с ней. Рядом ставится лист с текстом — оба в контейнере `.illustrated`.
 */
export async function framedIllustration(path: ArtPath, testId: string): Promise<HTMLElement> {
  const image = el('img', { className: 'illustrated-image', attrs: { src: artUrl(path), alt: '', 'data-testid': testId } });
  await image.decode().catch(() => undefined);
  return el('figure', { className: 'illustrated-figure framed' }, [el('div', { className: 'illustrated-picture' }, [image])]);
}
