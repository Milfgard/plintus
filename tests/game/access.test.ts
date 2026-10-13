import { describe, expect, it } from 'vitest';
import { createInitialState, type GameState } from '../../src/core/state';
import { ROOM_PHILOSOPHERS } from '../../src/data/characters';
import { hotspotOf } from '../../src/data/rooms';
import {
  canDispute,
  departures,
  hotspotAction,
  isBossUnlocked,
  residentStatus,
  roomAccess,
} from '../../src/game/access';

function withGone(...ids: string[]): GameState {
  return { ...createInitialState(), ink: '{}', flags: ['met_seneca', ...ids.map((id) => `${id}_gone`)] };
}

/** Жильцы комнат: все, кроме Сократа. */
const EIGHT = ['seneca', 'ryzhiy', 'diogen', 'berkeley', 'sartrakan', 'epikur', 'wittgenstein', 'nietzsche'];

describe('доступ к комнатам', () => {
  it('кухня и ванная открыты сразу, комната заперта до ухода двоих', () => {
    const start = withGone();
    expect(roomAccess('kitchen', start)).toEqual({ open: true });
    expect(roomAccess('bathroom', start)).toEqual({ open: true });
    expect(roomAccess('room', start)).toEqual({ open: false, needed: 2, gone: 0 });
    expect(roomAccess('room', withGone('seneca'))).toEqual({ open: false, needed: 2, gone: 1 });
    expect(roomAccess('room', withGone('seneca', 'diogen'))).toEqual({ open: true });
  });

  it('считаются только восемь жильцов комнат; прочие флаги не в счёт', () => {
    expect([...ROOM_PHILOSOPHERS].sort()).toEqual([...EIGHT].sort());
    expect(departures(withGone())).toBe(0);
    expect(departures(withGone('ryzhiy', 'berkeley'))).toBe(2);
    expect(departures(withGone('sokrat'))).toBe(0);
    expect(departures(withGone(...EIGHT, 'sokrat'))).toBe(8);
  });

  it('комнату открывают уходы любых двоих, в том числе слабых полемистов', () => {
    expect(roomAccess('room', withGone('epikur', 'wittgenstein'))).toEqual({ open: true });
    expect(roomAccess('room', withGone('nietzsche'))).toEqual({ open: false, needed: 2, gone: 1 });
  });

  it('плинтус открывается после ухода всех восьми', () => {
    for (const missing of EIGHT) {
      expect(isBossUnlocked(withGone(...EIGHT.filter((id) => id !== missing))), missing).toBe(false);
    }
    expect(isBossUnlocked(withGone(...EIGHT))).toBe(true);
  });
});

describe('с кем можно спорить', () => {
  it('таракан на месте — да, убыл — нет', () => {
    expect(canDispute(withGone(), 'seneca')).toBe(true);
    expect(canDispute(withGone('seneca'), 'seneca')).toBe(false);
  });

  it('Сократ — только после ухода восьмерых', () => {
    expect(canDispute(withGone(...EIGHT.slice(0, 5)), 'sokrat')).toBe(false);
    expect(canDispute(withGone(...EIGHT.slice(0, 7)), 'sokrat')).toBe(false);
    expect(canDispute(withGone(...EIGHT), 'sokrat')).toBe(true);
  });

  it('на плане: на месте, убыл; Сократа не видно, пока щель закрыта', () => {
    expect(residentStatus(withGone(), 'diogen')).toBe('present');
    expect(residentStatus(withGone('diogen'), 'diogen')).toBe('gone');
    expect(residentStatus(withGone(), 'sokrat')).toBe('hidden');
    expect(residentStatus(withGone(...EIGHT.slice(0, 7)), 'sokrat')).toBe('hidden');
    expect(residentStatus(withGone(...EIGHT), 'sokrat')).toBe('present');
  });
});

describe('узел хотспота по флагам', () => {
  it('место философа: пока он на месте — диспут, после ухода — осмотр опустевшего места', () => {
    const sink = hotspotOf('kitchen', 'sink');
    expect(hotspotAction(sink, withGone())).toEqual({ kind: 'dispute', opponent: 'seneca' });
    expect(hotspotAction(sink, withGone('seneca'))).toEqual({ kind: 'look', knot: 'look_kitchen_sink' });

    const mirror = hotspotOf('bathroom', 'mirror');
    expect(hotspotAction(mirror, withGone('seneca'))).toEqual({ kind: 'dispute', opponent: 'berkeley' });
    expect(hotspotAction(mirror, withGone('berkeley'))).toEqual({ kind: 'look', knot: 'look_bathroom_mirror' });
  });

  it('плинтус: пока не ушли восемь — осмотр, после — диспут с Сократом', () => {
    const plinth = hotspotOf('room', 'plinth');
    expect(hotspotAction(plinth, withGone('seneca', 'diogen'))).toEqual({ kind: 'look', knot: 'look_room_plinth' });
    expect(hotspotAction(plinth, withGone(...EIGHT))).toEqual({ kind: 'dispute', opponent: 'sokrat' });
  });

  it('логова слабых полемистов: диспут, после ухода — осмотр опустевшего места', () => {
    const lairs = [
      ['kitchen', 'breadbox', 'epikur', 'look_kitchen_breadbox'],
      ['bathroom', 'tile', 'wittgenstein', 'look_bathroom_tile'],
      ['room', 'cupboard', 'nietzsche', 'look_room_cupboard'],
    ] as const;
    for (const [room, id, opponent, knot] of lairs) {
      const hotspot = hotspotOf(room, id);
      expect(hotspotAction(hotspot, withGone())).toEqual({ kind: 'dispute', opponent });
      expect(hotspotAction(hotspot, withGone(opponent))).toEqual({ kind: 'look', knot });
    }
  });

  it('обычный предмет — всегда осмотр', () => {
    expect(hotspotAction(hotspotOf('kitchen', 'fridge'), withGone())).toEqual({ kind: 'look', knot: 'look_kitchen_fridge' });
    expect(hotspotAction(hotspotOf('room', 'wardrobe'), withGone(...EIGHT))).toEqual({
      kind: 'look',
      knot: 'look_room_wardrobe',
    });
  });

  it('выход — всегда на карту, при любом состоянии', () => {
    for (const [room, id] of [['kitchen', 'door'], ['bathroom', 'exit'], ['room', 'exit']] as const) {
      expect(hotspotAction(hotspotOf(room, id), withGone())).toEqual({ kind: 'exit' });
      expect(hotspotAction(hotspotOf(room, id), withGone(...EIGHT))).toEqual({ kind: 'exit' });
    }
  });
});
