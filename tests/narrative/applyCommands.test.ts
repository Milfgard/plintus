import { describe, expect, it, vi } from 'vitest';
import { EventBus, type GameEvents } from '../../src/core/events';
import { GameStore } from '../../src/core/state';
import { applyCommands } from '../../src/narrative/applyCommands';
import { parseLineTags, type LineCommand } from '../../src/narrative/tags';
import { catalog, FIXTURE_NOTE } from '../fixtures/catalog';

function setup() {
  const store = new GameStore();
  const events = new EventBus<GameEvents>();
  const emitted: { type: string; payload: unknown }[] = [];
  const types: (keyof GameEvents)[] = [
    'conviction:changed',
    'composure:changed',
    'skill:changed',
    'evidence:given',
    'evidence:taken',
    'note:added',
    'flag:set',
    'dispute:started',
    'dispute:ended',
    'ending',
    'sfx',
  ];
  for (const type of types) events.on(type, (payload) => emitted.push({ type, payload }));
  const apply = (...tags: string[]) => {
    const parsed = parseLineTags(tags, catalog);
    expect(parsed.errors).toEqual([]);
    return applyCommands(parsed.commands, { store, events });
  };
  return { store, events, emitted, apply };
}

describe('applyCommands', () => {
  it('диспут: старт, шкалы, эмоция, конец', () => {
    const { store, emitted, apply } = setup();
    expect(apply('dispute:start:seneca')).toEqual([]);
    expect(store.state.dispute).toMatchObject({ opponent: 'seneca', conviction: 100, composure: 3, emotion: 'calm' });
    apply('emotion:shaken', 'conviction:-40', 'composure:-2');
    expect(store.state.dispute).toMatchObject({ conviction: 60, composure: 1, emotion: 'shaken' });
    apply('dispute:end');
    expect(store.state.dispute).toBeNull();
    expect(emitted).toEqual([
      { type: 'dispute:started', payload: { opponent: 'seneca' } },
      { type: 'conviction:changed', payload: { value: 60, delta: -40 } },
      { type: 'composure:changed', payload: { value: 1, delta: -2 } },
      { type: 'dispute:ended', payload: { opponent: 'seneca', outcome: null } },
    ]);
  });

  it('шкалы: событие несёт фактический сдвиг; упёршаяся в край шкала события не даёт', () => {
    const { emitted, apply } = setup();
    apply('dispute:start:seneca');
    apply('conviction:-70');
    apply('conviction:-70');
    apply('conviction:-5');
    apply('composure:1');
    expect(emitted.slice(1)).toEqual([
      { type: 'conviction:changed', payload: { value: 30, delta: -70 } },
      { type: 'conviction:changed', payload: { value: 0, delta: -30 } },
    ]);
  });

  it('параметры: событие несёт фактический сдвиг и новое значение, отрицательный сдвиг разрешён', () => {
    const { store, emitted, apply } = setup();
    apply('xp:logic:10');
    apply('xp:rhetoric:-5');
    expect(store.state.skills).toEqual({ logic: 25, rhetoric: 10 });
    expect(emitted).toEqual([
      { type: 'skill:changed', payload: { skill: 'logic', delta: 10, value: 25 } },
      { type: 'skill:changed', payload: { skill: 'rhetoric', delta: -5, value: 10 } },
    ]);
  });

  it('параметры ограничены 0–100; упёршийся в край параметр события не даёт', () => {
    const { store, emitted, apply } = setup();
    apply('xp:rhetoric:-20');
    apply('xp:rhetoric:-5');
    apply('xp:logic:90');
    apply('xp:logic:5');
    expect(store.state.skills).toEqual({ logic: 100, rhetoric: 0 });
    expect(emitted).toEqual([
      { type: 'skill:changed', payload: { skill: 'rhetoric', delta: -15, value: 0 } },
      { type: 'skill:changed', payload: { skill: 'logic', delta: 85, value: 100 } },
    ]);
  });

  it('улики, флаги, блокнот, концовка и звук', () => {
    const { store, emitted, apply } = setup();
    apply('give:slipper', 'flag:met_seneca', `note:${FIXTURE_NOTE}`, 'ending:coexist', 'sfx:drip');
    apply('take:house_register');
    expect(store.state.inventory).toEqual(['slipper']);
    expect(store.state.flags).toEqual(['met_seneca']);
    expect(store.state.notebook).toEqual([FIXTURE_NOTE]);
    // Концовка — факт состояния: он попадает в сохранение.
    expect(store.state.ending).toBe('coexist');
    expect(emitted.map((event) => event.type)).toEqual([
      'evidence:given',
      'flag:set',
      'note:added',
      'ending',
      'sfx',
      'evidence:taken',
    ]);
  });

  it('speaker состояние не меняет', () => {
    const { store, apply } = setup();
    const before = store.state;
    expect(apply('speaker:seneca')).toEqual([]);
    expect(store.state).toBe(before);
  });

  it('теги шкал и эмоции вне диспута — ошибка сценария, остальные команды применяются', () => {
    const { store, apply } = setup();
    const issues = apply('conviction:-10', 'emotion:smug', 'composure:-1', 'flag:still_applied');
    expect(issues.map((issue) => issue.code)).toEqual([
      'tag_outside_dispute',
      'tag_outside_dispute',
      'tag_outside_dispute',
    ]);
    expect(store.state.flags).toEqual(['still_applied']);
  });

  it('повторная выдача и изъятие отсутствующей улики — предупреждения', () => {
    const { apply } = setup();
    expect(apply('give:house_register')).toMatchObject([{ severity: 'warning', code: 'evidence_duplicate' }]);
    expect(apply('take:slipper')).toMatchObject([{ severity: 'warning', code: 'evidence_missing' }]);
  });

  it('dispute:start поверх идущего диспута и dispute:end без диспута — ошибки', () => {
    const { store, apply } = setup();
    apply('dispute:start:seneca');
    expect(apply('dispute:start:ryzhiy')).toMatchObject([{ code: 'dispute_already_active' }]);
    expect(store.state.dispute?.opponent).toBe('ryzhiy');
    apply('dispute:end');
    expect(apply('dispute:end')).toMatchObject([{ code: 'no_active_dispute' }]);
  });

  it('подписчики хранилища получают одно уведомление на строку, события — после изменений', () => {
    const { store, events } = setup();
    const listener = vi.fn();
    store.subscribe(listener);
    let inventoryAtEvent: readonly string[] = [];
    events.on('evidence:given', () => {
      inventoryAtEvent = store.state.inventory;
    });
    const commands: LineCommand[] = [
      { kind: 'give', evidence: 'slipper' },
      { kind: 'give', evidence: 'mirror' },
      { kind: 'flag', flag: 'x' },
    ];
    applyCommands(commands, { store, events });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(inventoryAtEvent).toEqual(['house_register', 'slipper', 'mirror']);
  });
});
