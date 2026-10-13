import { describe, expect, it, vi } from 'vitest';
import { pendingOutcome } from '../../src/core/dispute';
import { EventBus, type GameEvents } from '../../src/core/events';
import { createInitialState, GameStore, type DisputeState } from '../../src/core/state';

describe('GameStore', () => {
  it('начальное состояние: параметры по 15, поражений нет, выписка из домовой книги в инвентаре, диспута нет', () => {
    const store = new GameStore();
    expect(store.state.skills).toEqual({ logic: 15, rhetoric: 15 });
    expect(store.state.defeats).toBe(0);
    expect(store.state.inventory).toEqual(['house_register']);
    expect(store.state.dispute).toBeNull();
    expect(store.state.ink).toBeNull();
  });

  it('изменения неизменяемы: старый снимок не меняется', () => {
    const store = new GameStore();
    const before = store.state;
    store.giveEvidence('slipper');
    expect(before.inventory).toEqual(['house_register']);
    expect(store.state.inventory).toEqual(['house_register', 'slipper']);
  });

  it('подписчик получает новое и прежнее состояние; отписка работает', () => {
    const store = new GameStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.setFlag('seneca_gone');
    expect(listener).toHaveBeenCalledTimes(1);
    const [next, previous] = listener.mock.calls[0] ?? [];
    expect(next.flags).toEqual(['seneca_gone']);
    expect(previous.flags).toEqual([]);
    unsubscribe();
    store.setFlag('other');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('batch уведомляет один раз', () => {
    const store = new GameStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.batch(() => {
      store.giveEvidence('slipper');
      store.setFlag('a');
      store.changeSkill('logic', 5);
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('повторная выдача, флаг и запись возвращают false и не уведомляют', () => {
    const store = new GameStore();
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.giveEvidence('house_register')).toBe(false);
    expect(store.takeEvidence('slipper')).toBe(false);
    expect(listener).not.toHaveBeenCalled();
  });

  it('changeSkill: сдвиг в пределах 0–100, отрицательный разрешён, нулевой и дробный — ошибка', () => {
    const store = new GameStore();
    expect(store.changeSkill('logic', 10)).toEqual({ skill: 'logic', delta: 10, value: 25 });
    expect(store.changeSkill('rhetoric', -5)).toEqual({ skill: 'rhetoric', delta: -5, value: 10 });
    expect(store.skillValue('logic')).toBe(25);
    expect(store.skillValue('rhetoric')).toBe(10);
    expect(() => store.changeSkill('logic', 0)).toThrow(RangeError);
    expect(() => store.changeSkill('logic', 2.5)).toThrow(RangeError);
  });

  it('changeSkill на краю шкалы: фактический сдвиг, а упёршийся параметр не меняется и не уведомляет', () => {
    const store = new GameStore();
    expect(store.changeSkill('logic', 200)).toEqual({ skill: 'logic', delta: 85, value: 100 });
    expect(store.changeSkill('rhetoric', -40)).toEqual({ skill: 'rhetoric', delta: -15, value: 0 });
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.state;
    expect(store.changeSkill('logic', 5)).toEqual({ skill: 'logic', delta: 0, value: 100 });
    expect(store.changeSkill('rhetoric', -5)).toEqual({ skill: 'rhetoric', delta: 0, value: 0 });
    expect(store.state).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it('диспут: старт с полными шкалами (Самообладание 3), шкалы ограничены 0..максимум', () => {
    const store = new GameStore();
    const dispute = store.startDispute('seneca');
    expect(dispute).toEqual({ opponent: 'seneca', conviction: 100, composure: 3, emotion: 'calm', outcome: null });
    store.changeConviction(-150);
    store.changeComposure(+5);
    expect(store.state.dispute).toMatchObject({ conviction: 0, composure: 3 });
    store.changeComposure(-20);
    expect(store.state.dispute?.composure).toBe(0);
  });

  it('изменения диспута без диспута — ошибка вызывающего кода', () => {
    const store = new GameStore();
    expect(() => store.changeConviction(-10)).toThrow(/диспут не идёт/);
    expect(() => store.endDispute()).toThrow();
  });

  it('исход фиксируется один раз', () => {
    const store = new GameStore();
    store.startDispute('seneca');
    store.resolveDispute('win');
    expect(() => store.resolveDispute('lose')).toThrow();
  });

  it('поражение засчитывается при фиксации исхода, победа — нет: три поражения — три чашки', () => {
    const store = new GameStore();
    store.startDispute('seneca');
    store.resolveDispute('win');
    expect(store.state.defeats).toBe(0);
    for (const opponent of ['seneca', 'ryzhiy', 'diogen'] as const) {
      store.startDispute(opponent);
      store.resolveDispute('lose');
      expect(store.state.dispute?.outcome).toBe('lose');
      store.endDispute();
    }
    expect(store.state.defeats).toBe(3);
  });

  it('место игрока: в начале — карта; повторный переход в то же место ничего не меняет', () => {
    const store = new GameStore();
    expect(store.state.location).toBe('map');
    expect(store.setLocation('kitchen')).toBe(true);
    const before = store.state;
    expect(store.setLocation('kitchen')).toBe(false);
    expect(store.state).toBe(before);
  });

  it('концовка: в начале её нет; достигнутая фиксируется в состоянии', () => {
    const store = new GameStore();
    expect(store.state.ending).toBeNull();
    expect(store.reachEnding('all_gone')).toBe(true);
    expect(store.reachEnding('all_gone')).toBe(false);
    expect(store.state.ending).toBe('all_gone');
  });

  it('возврат к последнему спору снимает концовку, остальное состояние не трогает', () => {
    const store = new GameStore();
    store.changeSkill('logic', 5);
    store.startDispute('sokrat');
    store.resolveDispute('lose');
    store.endDispute();
    store.reachEnding('hero_leaves');
    expect(store.clearEnding()).toBe(true);
    expect(store.state.ending).toBeNull();
    expect(store.state.skills.logic).toBe(20);
    expect(store.state.defeats).toBe(1);
    expect(store.clearEnding()).toBe(false);
  });
});

describe('pendingOutcome', () => {
  const dispute = (patch: Partial<DisputeState>): DisputeState => ({
    opponent: 'seneca',
    conviction: 50,
    composure: 3,
    emotion: 'calm',
    outcome: null,
    ...patch,
  });

  it('победа при Убеждённости ≤ 0, поражение при Самообладании ≤ 0', () => {
    expect(pendingOutcome(dispute({ conviction: 0 }))).toBe('win');
    expect(pendingOutcome(dispute({ composure: 0 }))).toBe('lose');
    expect(pendingOutcome(dispute({}))).toBeNull();
  });

  it('обе шкалы на нуле — побеждает игрок', () => {
    expect(pendingOutcome(dispute({ conviction: 0, composure: 0 }))).toBe('win');
  });

  it('зафиксированный исход повторно не срабатывает; без диспута исхода нет', () => {
    expect(pendingOutcome(dispute({ conviction: 0, outcome: 'win' }))).toBeNull();
    expect(pendingOutcome(null)).toBeNull();
  });
});

describe('EventBus', () => {
  it('рассылает события подписчикам нужного типа и отписывает', () => {
    const bus = new EventBus<GameEvents>();
    const sfx = vi.fn();
    const ending = vi.fn();
    const off = bus.on('sfx', sfx);
    bus.on('ending', ending);
    bus.emit('sfx', { sound: 'drip' });
    expect(sfx).toHaveBeenCalledWith({ sound: 'drip' });
    expect(ending).not.toHaveBeenCalled();
    off();
    bus.emit('sfx', { sound: 'drip' });
    expect(sfx).toHaveBeenCalledTimes(1);
  });

  it('createInitialState каждый раз отдаёт новый объект', () => {
    expect(createInitialState()).not.toBe(createInitialState());
  });
});
