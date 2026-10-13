import { describe, expect, it } from 'vitest';
import {
  MemoryStorage,
  migrateSaveData,
  SAVE_MIGRATIONS,
  SAVE_SCHEMA_VERSION,
  SaveError,
  SaveSlot,
  validateGameState,
  type MigrationTable,
} from '../../src/core/save';
import { createInitialState, GameStore, type GameState } from '../../src/core/state';

function sampleState(): GameState {
  const store = new GameStore(createInitialState(2_718_281_828));
  store.changeSkill('rhetoric', 10);
  store.giveEvidence('slipper');
  store.startDispute('seneca');
  store.resolveDispute('lose');
  store.endDispute();
  store.setFlag('seneca_gone');
  store.startDispute('ryzhiy');
  store.changeConviction(-35);
  store.changeComposure(-1);
  store.setEmotion('shaken');
  store.setLocation('kitchen');
  store.setInkState('{"flows":{}}');
  return store.state;
}

/** Состояние схемы 2: опыт пяти навыков, Самообладание до 5 + уровень Эмпатии, поражения не считались. */
function v2State() {
  return {
    xp: { logic: 20, rhetoric: 0, erudition: 15, empathy: 50, demagogy: 0 },
    inventory: ['house_register', 'slipper'],
    flags: ['seneca_gone'],
    notebook: [],
    dispute: { opponent: 'ryzhiy', conviction: 65, composure: 7, emotion: 'shaken', outcome: null },
    location: 'kitchen',
    ending: null,
    ink: '{"flows":{}}',
  };
}

function slotWith(raw: unknown): SaveSlot {
  const storage = new MemoryStorage();
  storage.setItem('plintus:save', typeof raw === 'string' ? raw : JSON.stringify(raw));
  return new SaveSlot(storage);
}

function loadError(raw: unknown): SaveError {
  const result = slotWith(raw).load();
  if (result.status !== 'error') throw new Error(`Ожидалась ошибка загрузки, получено ${result.status}`);
  return result.error;
}

describe('SaveSlot', () => {
  it('сохраняет и загружает состояние без потерь', () => {
    const storage = new MemoryStorage();
    const slot = new SaveSlot(storage);
    const state = sampleState();
    const file = slot.save(state, new Date('2026-10-02T12:00:00Z'));
    expect(file).toMatchObject({ version: SAVE_SCHEMA_VERSION, savedAt: '2026-10-02T12:00:00.000Z' });
    const result = slot.load();
    expect(result).toEqual({ status: 'ok', save: { version: SAVE_SCHEMA_VERSION, savedAt: file.savedAt, state } });
  });

  it('пустой слот, удаление и проверка наличия', () => {
    const slot = new SaveSlot(new MemoryStorage(), { key: 'other' });
    expect(slot.load()).toEqual({ status: 'empty' });
    slot.save(createInitialState());
    expect(slot.exists()).toBe(true);
    slot.clear();
    expect(slot.exists()).toBe(false);
  });

  it('не JSON — corrupt_json', () => {
    expect(loadError('{не json').code).toBe('corrupt_json');
  });

  it('нет версии — missing_version; версия из будущего — future_version', () => {
    expect(loadError({ savedAt: '2026-10-02T12:00:00Z', state: createInitialState() }).code).toBe('missing_version');
    expect(loadError({ version: SAVE_SCHEMA_VERSION + 1, savedAt: '', state: {} }).code).toBe('future_version');
  });

  it.each<[string, (state: Record<string, unknown>) => void]>([
    ['неизвестная улика', (state) => (state['inventory'] = ['sock'])],
    ['повтор улики', (state) => (state['inventory'] = ['slipper', 'slipper'])],
    ['параметр ниже 0', (state) => (state['skills'] = { ...createInitialState().skills, logic: -1 })],
    ['параметр выше 100', (state) => (state['skills'] = { ...createInitialState().skills, logic: 101 })],
    ['дробный параметр', (state) => (state['skills'] = { ...createInitialState().skills, rhetoric: 2.5 })],
    ['неизвестный параметр', (state) => (state['skills'] = { ...createInitialState().skills, charisma: 5 })],
    ['нет параметра', (state) => (state['skills'] = { logic: 15 })],
    ['опыт вместо параметров', (state) => (state['skills'] = undefined)],
    ['отрицательные поражения', (state) => (state['defeats'] = -1)],
    ['дробные поражения', (state) => (state['defeats'] = 1.5)],
    ['нет счётчика поражений', (state) => (state['defeats'] = undefined)],
    ['флаг не в snake_case', (state) => (state['flags'] = ['Seneca Gone'])],
    ['неизвестная запись блокнота', (state) => (state['notebook'] = ['no_such_note'])],
    ['Самообладание выше максимума', (state) => (state['dispute'] = { ...sampleState().dispute, composure: 4 })],
    ['неизвестный оппонент', (state) => (state['dispute'] = { ...sampleState().dispute, opponent: 'plato' })],
    ['ink не строка', (state) => (state['ink'] = 42)],
    ['неизвестное место', (state) => (state['location'] = 'balcony')],
    ['плинтус — не место на карте', (state) => (state['location'] = 'plinth')],
    ['неизвестная концовка', (state) => (state['ending'] = 'happy_end')],
    ['нет сида порядка реплик', (state) => (state['shuffleSeed'] = undefined)],
    ['отрицательный сид', (state) => (state['shuffleSeed'] = -1)],
    ['дробный сид', (state) => (state['shuffleSeed'] = 0.5)],
    ['сид больше 32 бит', (state) => (state['shuffleSeed'] = 2 ** 32)],
    ['сид строкой', (state) => (state['shuffleSeed'] = '7')],
  ])('повреждённые данные: %s', (_, corrupt) => {
    const state: Record<string, unknown> = { ...sampleState() };
    corrupt(state);
    const failure = loadError({ version: SAVE_SCHEMA_VERSION, savedAt: '2026-10-02T12:00:00Z', state });
    expect(failure.code).toBe('invalid_data');
    expect(failure.message).toMatch(/^Повреждённое сохранение: state\./);
  });
});

describe('migrateSaveData', () => {
  it('текущая схема — 4; файл текущей версии не меняется', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(4);
    expect(Object.keys(SAVE_MIGRATIONS).map(Number)).toEqual([1, 2, 3]);
    const raw = { version: 4, savedAt: 'x', state: { a: 1 } };
    expect(migrateSaveData(raw)).toEqual(raw);
  });

  it('1 → 2: сохранение среза продолжается с карты квартиры, концовки нет', () => {
    const { location: _location, ending: _ending, ...sliceState } = { ...v2State(), dispute: null };
    const v1 = { version: 1, savedAt: '2026-10-02T12:00:00.000Z', state: sliceState };
    expect(migrateSaveData(v1, SAVE_MIGRATIONS, 2)).toEqual({
      version: 2,
      savedAt: v1.savedAt,
      state: { ...sliceState, location: 'map', ending: null },
    });
  });

  it('2 → 3: опыт заменён параметрами со стартовым значением, поражений 0, Самообладание — не выше 3', () => {
    const v2 = { version: 2, savedAt: '2026-10-02T12:00:00.000Z', state: v2State() };
    const { xp: _xp, ...rest } = v2State();
    const expected = {
      ...rest,
      skills: { logic: 15, rhetoric: 15 },
      defeats: 0,
      dispute: { opponent: 'ryzhiy', conviction: 65, composure: 3, emotion: 'shaken', outcome: null },
    };
    expect(migrateSaveData(v2, SAVE_MIGRATIONS, 3)).toEqual({ version: 3, savedAt: v2.savedAt, state: expected });
    // Через слот: файл версии 2 проходит и следующую миграцию, загружается и проходит проверку новой схемы.
    expect(slotWith(v2).load()).toEqual({
      status: 'ok',
      save: { version: SAVE_SCHEMA_VERSION, savedAt: v2.savedAt, state: { ...expected, shuffleSeed: 0 } },
    });
  });

  it('2 → 3: Самообладание в пределах нового максимума и сохранение без диспута не меняются', () => {
    const calm = { ...v2State(), dispute: { opponent: 'seneca', conviction: 100, composure: 2, emotion: 'calm', outcome: null } };
    expect(migrateSaveData({ version: 2, state: calm })['state']).toMatchObject({ dispute: calm.dispute });
    expect(migrateSaveData({ version: 2, state: { ...v2State(), dispute: null } })['state']).toMatchObject({ dispute: null });
  });

  it('3 → 4: начатая игра продолжается в порядке реплик сценария — сид 0', () => {
    const { shuffleSeed: _seed, ...v3State } = JSON.parse(JSON.stringify(sampleState())) as Record<string, unknown>;
    const v3 = { version: 3, savedAt: '2026-10-02T12:00:00.000Z', state: v3State };
    expect(migrateSaveData(v3)).toEqual({ version: 4, savedAt: v3.savedAt, state: { ...v3State, shuffleSeed: 0 } });
    expect(slotWith(v3).load()).toEqual({
      status: 'ok',
      save: { version: 4, savedAt: v3.savedAt, state: { ...sampleState(), shuffleSeed: 0 } },
    });
  });

  it('1 → 4 через слот: сохранение среза проходит все миграции и проверку', () => {
    const { location: _location, ending: _ending, ...sliceState } = { ...v2State(), dispute: null };
    const v1 = { version: 1, savedAt: '2026-10-02T12:00:00.000Z', state: sliceState };
    const { xp: _xp, ...rest } = sliceState;
    expect(slotWith(v1).load()).toEqual({
      status: 'ok',
      save: {
        version: 4,
        savedAt: v1.savedAt,
        state: { ...rest, location: 'map', ending: null, skills: { logic: 15, rhetoric: 15 }, defeats: 0, shuffleSeed: 0 },
      },
    });
  });

  it('применяет миграции цепочкой по порядку и проставляет версию', () => {
    const migrations: MigrationTable = {
      1: (data) => ({ ...data, state: { ...(data['state'] as object), renamed: true } }),
      2: (data) => ({ ...data, steps: [...((data['steps'] as string[] | undefined) ?? []), '2→3'] }),
    };
    expect(migrateSaveData({ version: 1, state: {} }, migrations, 3)).toEqual({
      version: 3,
      state: { renamed: true },
      steps: ['2→3'],
    });
    expect(migrateSaveData({ version: 2, state: {} }, migrations, 3)).toEqual({ version: 3, state: {}, steps: ['2→3'] });
  });

  it('пропущенная миграция — missing_migration', () => {
    expect(() => migrateSaveData({ version: 1 }, { 2: (data) => data }, 3)).toThrow(
      expect.objectContaining({ code: 'missing_migration' }),
    );
  });

  it('не объект — invalid_data', () => {
    expect(() => migrateSaveData([1, 2])).toThrow(SaveError);
  });
});

describe('validateGameState', () => {
  it('принимает начальное состояние', () => {
    const initial = createInitialState();
    expect(validateGameState(JSON.parse(JSON.stringify(initial)))).toEqual(initial);
  });

  it('сид порядка реплик сохраняется как есть: 0 и 2³²−1 — допустимые края', () => {
    for (const shuffleSeed of [0, 1, 0xffff_ffff]) {
      expect(validateGameState(JSON.parse(JSON.stringify(createInitialState(shuffleSeed)))).shuffleSeed).toBe(shuffleSeed);
    }
  });
});
