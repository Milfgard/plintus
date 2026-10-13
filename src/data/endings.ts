import { isOneOf } from './ids';

export const ENDING_IDS = ['all_gone', 'coexist', 'hero_leaves'] as const;
export type EndingId = (typeof ENDING_IDS)[number];

export const ENDINGS: { readonly [K in EndingId]: { readonly name: string } } = {
  all_gone: { name: 'Все ушли' },
  coexist: { name: 'Сосуществование' },
  hero_leaves: { name: 'Жилец уходит' },
};

/** Служебный узел концовки (контракт, раздел 6). */
export type EndingKnot = `ending_${EndingId}`;

export function endingKnot(ending: EndingId): EndingKnot {
  return `ending_${ending}`;
}

export function isEndingId(value: string): value is EndingId {
  return isOneOf(ENDING_IDS, value);
}
