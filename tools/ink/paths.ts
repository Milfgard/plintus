import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Корень проекта plintus. */
export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Корневой файл сюжета (контракт, раздел 1). */
export const DEFAULT_ENTRY = 'ink/main.ink';

/** Скомпилированный сюжет, который загружает игра. */
export const STORY_OUTPUT = 'src/generated/story.json';

/**
 * Путь из командной строки: явный аргумент — относительно текущей папки,
 * значение по умолчанию — относительно корня проекта. Результат — относительно корня, через «/».
 */
export function projectPath(argument: string | undefined, fallback: string): string {
  const absolute = argument === undefined ? path.join(PROJECT_ROOT, fallback) : path.resolve(argument);
  return path.relative(PROJECT_ROOT, absolute).replace(/\\/g, '/');
}
