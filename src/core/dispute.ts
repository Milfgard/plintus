import type { PhilosopherId } from '../data/characters';
import type { DisputeOutcome, DisputeState } from './state';

export const DISPUTE_OUTCOMES: readonly DisputeOutcome[] = ['win', 'lose'];

/** Узлы исхода диспута: `<id>_win` и `<id>_lose` (контракт, раздел 6). */
export type DisputeOutcomeKnot = `${PhilosopherId}_${DisputeOutcome}`;

/**
 * Наступивший, но ещё не обработанный исход диспута.
 * Победа проверяется первой: если обе шкалы обнулились одновременно, побеждает игрок.
 * Если исход уже зафиксирован (движок перешёл в узел исхода), повторно он не срабатывает.
 */
export function pendingOutcome(dispute: DisputeState | null): DisputeOutcome | null {
  if (dispute === null || dispute.outcome !== null) return null;
  if (dispute.conviction <= 0) return 'win';
  if (dispute.composure <= 0) return 'lose';
  return null;
}

export function outcomeKnot(opponent: PhilosopherId, outcome: DisputeOutcome): DisputeOutcomeKnot {
  return `${opponent}_${outcome}`;
}
