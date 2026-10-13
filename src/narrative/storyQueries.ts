import type { GameStore } from '../core/state';
import { COMPOSURE_MAX } from '../data/balance';
import type { StoryQueries } from './InkRunner';

/**
 * Внешние функции Ink читают хранилище. Вне диспута `conviction()` возвращает 0,
 * а `composure()` — максимум Самообладания (герой спокоен).
 */
export function createStoryQueries(store: GameStore): StoryQueries {
  return {
    skillValue: (skill) => store.skillValue(skill),
    hasEvidence: (evidence) => store.hasEvidence(evidence),
    hasFlag: (flag) => store.hasFlag(flag),
    conviction: () => store.state.dispute?.conviction ?? 0,
    composure: () => store.state.dispute?.composure ?? COMPOSURE_MAX,
    defeats: () => store.state.defeats,
  };
}
