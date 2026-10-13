import type { GameState } from '../core/state';
import { BOSS, goneFlag, ROOM_PHILOSOPHERS, type PhilosopherId } from '../data/characters';
import { ROOMS, type ApartmentRoomId, type Hotspot, type LookKnot } from '../data/rooms';

/**
 * Правила доступа кампании (GDD, «Ход игры»): кухня и ванная открыты сразу, комната — после
 * ухода любых двоих философов (ROOMS.room.unlockAfter), плинтус — после ухода всех жильцов комнат
 * (ROOM_PHILOSOPHERS, все, кроме босса). Внутри открытого порядок свободный.
 */

/** Таракан убыл: узел `<id>_win` поставил флаг `<id>_gone`. */
export function isGone(state: GameState, philosopher: PhilosopherId): boolean {
  return state.flags.includes(goneFlag(philosopher));
}

/** Сколько жильцов комнат уже ушло; босс не в счёт. */
export function departures(state: GameState): number {
  return ROOM_PHILOSOPHERS.filter((philosopher) => isGone(state, philosopher)).length;
}

export type RoomAccess =
  | { readonly open: true }
  /** Заперто: откроется, когда уйдут `needed` философов; ушло `gone`. */
  | { readonly open: false; readonly needed: number; readonly gone: number };

export function roomAccess(room: ApartmentRoomId, state: GameState): RoomAccess {
  const needed = ROOMS[room].unlockAfter;
  const gone = departures(state);
  return gone >= needed ? { open: true } : { open: false, needed, gone };
}

/** Щель за плинтусом открыта: ушли все жильцы комнат. */
export function isBossUnlocked(state: GameState): boolean {
  return departures(state) >= ROOM_PHILOSOPHERS.length;
}

/** С тараканом можно спорить: он на месте, а босс — ещё и после ухода остальных. */
export function canDispute(state: GameState, philosopher: PhilosopherId): boolean {
  if (isGone(state, philosopher)) return false;
  return philosopher !== BOSS || isBossUnlocked(state);
}

/** Таракан на плане квартиры: на месте, убыл или ещё не обнаружен (щель за плинтусом закрыта). */
export type ResidentStatus = 'present' | 'gone' | 'hidden';

export function residentStatus(state: GameState, philosopher: PhilosopherId): ResidentStatus {
  if (isGone(state, philosopher)) return 'gone';
  return philosopher === BOSS && !isBossUnlocked(state) ? 'hidden' : 'present';
}

export type HotspotAction =
  | { readonly kind: 'dispute'; readonly opponent: PhilosopherId }
  | { readonly kind: 'look'; readonly knot: LookKnot }
  /** Выход на карту квартиры. */
  | { readonly kind: 'exit' };

/** Что делает щелчок по хотспоту: выход — на карту; диспут с тем, кто здесь живёт и доступен, иначе осмотр. */
export function hotspotAction(hotspot: Hotspot, state: GameState): HotspotAction {
  if (hotspot.exit === true) return { kind: 'exit' };
  const opponent = hotspot.dispute?.opponent;
  if (opponent !== undefined && canDispute(state, opponent)) return { kind: 'dispute', opponent };
  return { kind: 'look', knot: hotspot.look };
}
