/**
 * Перемешивание порядка реплик: сид на всю игру (GameState.shuffleSeed) и детерминированный хэш.
 * Порядок зависит только от сида и ключей, поэтому в одной игре одна и та же точка выбора всегда
 * показана одинаково (и после загрузки сохранения), а новая игра со своим сидом — по-другому.
 * Сид 0 — порядок сценария: сохранения, сделанные до появления сида, и тесты.
 */

/** Сид — 32-битное целое без знака. */
export const SHUFFLE_SEED_MAX = 0xffff_ffff;

/** Случайный сид новой игры, 1…2³²−1: ноль оставлен за порядком сценария. */
export function randomShuffleSeed(random: () => number = Math.random): number {
  return 1 + Math.floor(random() * SHUFFLE_SEED_MAX);
}

const FNV_OFFSET_BASIS = 0x811c_9dc5;
const FNV_PRIME = 0x0100_0193;
/** Разделитель частей ключа — символ с кодом 0: «ab» + «c» и «a» + «bc» дают разные хэши. */
const PART_SEPARATOR = 0;

/** FNV-1a, 32 бита, по кодам UTF-16 строки; продолжает хэш `hash`. */
function fnv1a(text: string, hash: number): number {
  let result = hash;
  for (let position = 0; position < text.length; position += 1) {
    result = Math.imul(result ^ text.charCodeAt(position), FNV_PRIME) >>> 0;
  }
  return result;
}

/**
 * Финальное перемешивание битов (fmix32 из MurmurHash3): у FNV-1a старшие биты слабо зависят
 * от последних символов, а сортировка идёт как раз по старшим.
 */
function avalanche(hash: number): number {
  let result = hash;
  result = Math.imul(result ^ (result >>> 16), 0x85eb_ca6b);
  result = Math.imul(result ^ (result >>> 13), 0xc2b2_ae35);
  return (result ^ (result >>> 16)) >>> 0;
}

/** Хэш сида и частей ключа: 32-битное целое без знака. */
export function seededHash(seed: number, parts: readonly string[]): number {
  let hash = fnv1a(String(seed), FNV_OFFSET_BASIS);
  for (const part of parts) hash = fnv1a(part, Math.imul(hash ^ PART_SEPARATOR, FNV_PRIME) >>> 0);
  return avalanche(hash);
}

/**
 * Элементы в порядке хэша (сид, части ключа элемента). При сиде 0 — исходный порядок.
 * Элементы с равным хэшем сохраняют исходный порядок между собой.
 */
export function seededOrder<T>(items: readonly T[], seed: number, key: (item: T) => readonly string[]): T[] {
  if (seed === 0) return [...items];
  return items
    .map((item, position) => ({ item, position, rank: seededHash(seed, key(item)) }))
    .sort((a, b) => a.rank - b.rank || a.position - b.position)
    .map(({ item }) => item);
}
