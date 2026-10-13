import { Assets, type Texture } from 'pixi.js';
import { ART_DIR, ART_MANIFEST, type ArtPath } from '../data/art';

/**
 * Адреса арта. Vite собирает файлы `assets/**` через import.meta.glob: в режиме разработки
 * они отдаются как есть, в сборке — с хешем в имени (кэш браузера сбрасывается при замене
 * заглушки финальным артом). Ключ — путь из манифеста (`bg/kitchen.png`).
 */
const ART_URLS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('/assets/**/*.png', { eager: true, query: '?url', import: 'default' }),
  ).map(([file, url]) => [file.slice(`/${ART_DIR}/`.length), url]),
);

/** Файлы манифеста, которых нет в папке `assets/`. */
export function missingArt(): ArtPath[] {
  return ART_MANIFEST.map((entry) => entry.path).filter((path) => ART_URLS[path] === undefined);
}

export function artUrl(path: ArtPath): string {
  const url = ART_URLS[path];
  if (url === undefined) throw new Error(`Нет файла арта ${ART_DIR}/${path}: запустите npm run art:placeholders`);
  return url;
}

/** Загрузить текстуры Pixi; повторная загрузка того же файла берётся из кэша Assets. */
export async function loadTextures<const P extends ArtPath>(paths: readonly P[]): Promise<Record<P, Texture>> {
  const textures = await Promise.all(paths.map((path) => Assets.load<Texture>(artUrl(path))));
  return Object.fromEntries(paths.map((path, index) => [path, textures[index]])) as Record<P, Texture>;
}
