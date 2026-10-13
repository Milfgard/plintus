import type { DisputeOutcome, GameState } from '../core/state';
import { ROOM_BACKGROUNDS, ROOM_CAMERAS, type BackgroundId, type CameraShot } from '../data/art';
import { COEXIST_SKILL, DEFEATS_LIMIT } from '../data/balance';
import { PHILOSOPHERS, type PhilosopherId } from '../data/characters';
import { SKILL_IDS } from '../data/skills';
import type { EndingId } from '../data/endings';
import { disputeRoom, isApartmentRoomId, parseLookKnot, type ApartmentRoomId } from '../data/rooms';
import { roomAccess } from './access';

/**
 * Маршрут кампании: титул → вступление → карта квартиры ⇄ комната (осмотр поверх комнаты)
 * ⇄ диспут → … → спор с Сократом → концовка. Здесь — куда идти дальше по состоянию игры;
 * сами переходы и сцены — в Game.
 */

/** Служебный узел вступления (контракт, раздел 6). */
export const INTRO_KNOT = 'intro';

export type Destination =
  /** Сцена сюжета без комнаты и диспута: вступление. */
  | { readonly kind: 'story'; readonly knot: string }
  | { readonly kind: 'map' }
  | { readonly kind: 'room'; readonly room: ApartmentRoomId }
  | { readonly kind: 'dispute'; readonly opponent: PhilosopherId }
  /** Поражение в диспуте: жилец ушёл пить чай. */
  | { readonly kind: 'defeat'; readonly opponent: PhilosopherId }
  | { readonly kind: 'ending'; readonly ending: EndingId };

/**
 * Куда идти между сценами: после вступления и при «Продолжить». Сюжет не начат — вступление;
 * концовка достигнута — её экран; иначе — туда, где игрок был (запертая комната — на карту).
 */
export function nextDestination(state: GameState): Destination {
  if (state.ink === null) return { kind: 'story', knot: INTRO_KNOT };
  if (state.ending !== null) return { kind: 'ending', ending: state.ending };
  const { location } = state;
  if (location === 'map' || !roomAccess(location, state).open) return { kind: 'map' };
  return { kind: 'room', room: location };
}

/**
 * Куда идти после диспута: концовка — её экран (так кончается спор с Сократом), поражение —
 * экран чая, иначе — обратно в комнату, где живёт (жил) таракан.
 */
export function destinationAfterDispute(
  opponent: PhilosopherId,
  outcome: DisputeOutcome | null,
  state: GameState,
): Destination {
  if (state.ending !== null) return { kind: 'ending', ending: state.ending };
  if (outcome === 'lose') return { kind: 'defeat', opponent };
  const room = disputeRoom(opponent);
  return room === null ? { kind: 'map' } : { kind: 'room', room };
}

/**
 * Возврат к спору с Сократом с экрана концовки:
 * - `last_dispute` — с концовки «Жилец уходит», пока не выпиты все чашки чая (после третьего поражения уход окончательный);
 * - `socrates_again` — с концовки «Все ушли», если Логика и Риторика дотягивают до «Сосуществования»:
 *   переиграть нужно только последний диспут, а не всю игру.
 */
export type FinaleRetry = 'last_dispute' | 'socrates_again';

export function finaleRetry(state: GameState): FinaleRetry | null {
  if (state.ending === 'hero_leaves') return state.defeats < DEFEATS_LIMIT ? 'last_dispute' : null;
  if (state.ending === 'all_gone') {
    return SKILL_IDS.every((skill) => state.skills[skill] >= COEXIST_SKILL) ? 'socrates_again' : null;
  }
  return null;
}

/**
 * Сцена, в которой продолжить сохранение, сделанное посреди сцены: диспут, осмотр
 * в своей комнате или сцена сюжета.
 */
export function resumedDestination(state: GameState, knot: string | null): Destination {
  if (state.dispute !== null) return { kind: 'dispute', opponent: state.dispute.opponent };
  const room = knot === null ? null : parseLookKnot(knot)?.room;
  if (room != null && isApartmentRoomId(room)) return { kind: 'room', room };
  return { kind: 'story', knot: knot ?? INTRO_KNOT };
}

/** Оформление диспута: фон комнаты таракана и, для сцены за плинтусом, наезд камеры. */
export interface DisputeStage {
  readonly background: BackgroundId;
  readonly camera: CameraShot | null;
}

export function disputeStage(opponent: PhilosopherId): DisputeStage {
  const room = PHILOSOPHERS[opponent].room;
  return { background: ROOM_BACKGROUNDS[room], camera: ROOM_CAMERAS[room] };
}
