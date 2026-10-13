import { describe, expect, it } from 'vitest';
import { PHILOSOPHER_IDS, ROOM_PHILOSOPHERS } from '../../src/data/characters';
import { parseChoiceTags, parseLineTags, parseTag, type TagParseResult } from '../../src/narrative/tags';
import { catalog, FIXTURE_NOTE } from '../fixtures/catalog';

function ok(result: TagParseResult) {
  if (!result.ok) throw new Error(`Ожидался разбор без ошибки: ${result.error.message}`);
  return result.tag;
}

function error(result: TagParseResult) {
  if (result.ok) throw new Error('Ожидалась ошибка разбора');
  return result.error;
}

describe('parseTag: теги строк', () => {
  it.each([
    ['speaker:seneca', { kind: 'speaker', speaker: 'seneca' }],
    ['speaker:voice_logic', { kind: 'speaker', speaker: 'voice_logic' }],
    ['emotion:shaken', { kind: 'emotion', emotion: 'shaken' }],
    ['conviction:-40', { kind: 'conviction', delta: -40 }],
    ['conviction:+10', { kind: 'conviction', delta: 10 }],
    ['composure:-1', { kind: 'composure', delta: -1 }],
    ['xp:logic:10', { kind: 'xp', skill: 'logic', delta: 10 }],
    ['xp:rhetoric:+5', { kind: 'xp', skill: 'rhetoric', delta: 5 }],
    ['xp:rhetoric:-5', { kind: 'xp', skill: 'rhetoric', delta: -5 }],
    ['give:slipper', { kind: 'give', evidence: 'slipper' }],
    ['take:crumbs', { kind: 'take', evidence: 'crumbs' }],
    ['flag:seneca_gone', { kind: 'flag', flag: 'seneca_gone' }],
    ['dispute:start:seneca', { kind: 'disputeStart', opponent: 'seneca' }],
    ['dispute:end', { kind: 'disputeEnd' }],
    ['ending:coexist', { kind: 'ending', ending: 'coexist' }],
    ['sfx:drip', { kind: 'sfx', sound: 'drip' }],
  ] as const)('«%s»', (tag, command) => {
    expect(ok(parseTag(tag))).toEqual({ context: 'line', command });
  });

  it('обрезает пробелы вокруг тега', () => {
    expect(ok(parseTag('  speaker:hero '))).toEqual({ context: 'line', command: { kind: 'speaker', speaker: 'hero' } });
  });

  it('note сверяется с реестром блокнота', () => {
    expect(ok(parseTag(`note:${FIXTURE_NOTE}`, catalog))).toEqual({
      context: 'line',
      command: { kind: 'note', note: FIXTURE_NOTE },
    });
    const failure = error(parseTag('note:no_such_note'));
    expect(failure.code).toBe('unknown_id');
    expect(failure.message).toContain('Допустимые');
  });

  it('записи всех тараканов есть в реестре блокнота: <id>_won и <id>_school, у жильцов комнат — <id>_lost', () => {
    const notes = [
      ...PHILOSOPHER_IDS.flatMap((id) => [`${id}_won`, `${id}_school`]),
      ...ROOM_PHILOSOPHERS.map((id) => `${id}_lost`),
    ];
    for (const note of notes) expect(ok(parseTag(`note:${note}`)), note).toEqual({ context: 'line', command: { kind: 'note', note } });
  });
});

describe('parseTag: теги реплик', () => {
  it('req: порог от 5 до 100, кратно 5', () => {
    expect(ok(parseTag('req:rhetoric:40'))).toEqual({
      context: 'choice',
      command: { kind: 'req', requirement: { skill: 'rhetoric', value: 40 } },
    });
    expect(ok(parseTag('req:logic:5'))).toMatchObject({ command: { requirement: { value: 5 } } });
    expect(ok(parseTag('req:logic:100'))).toMatchObject({ command: { requirement: { value: 100 } } });
  });

  it('req: порог не кратный 5 или вне 5–100 — понятная ошибка', () => {
    for (const tag of ['req:logic:7', 'req:logic:0', 'req:logic:105', 'req:logic:-5', 'req:logic:2']) {
      const failure = error(parseTag(tag));
      expect(failure.code, tag).toBe('invalid_value');
      expect(failure.message, tag).toContain('от 5 до 100, кратно 5');
      expect(failure.message, tag).toContain(`«# ${tag}»`);
    }
  });

  it('present:<улика> и present:*', () => {
    expect(ok(parseTag('present:slipper'))).toEqual({
      context: 'choice',
      command: { kind: 'present', target: { kind: 'evidence', evidence: 'slipper' } },
    });
    expect(ok(parseTag('present:*'))).toEqual({ context: 'choice', command: { kind: 'present', target: { kind: 'any' } } });
  });
});

describe('parseTag: ошибки', () => {
  it('неизвестный ключ', () => {
    const failure = error(parseTag('mood:happy'));
    expect(failure.code).toBe('unknown_key');
    expect(failure.message).toContain('«mood»');
    expect(failure.message).toContain('speaker');
  });

  it('ключ чувствителен к регистру', () => {
    expect(error(parseTag('Speaker:seneca')).code).toBe('unknown_key');
  });

  it('пустой тег', () => {
    expect(error(parseTag('   ')).code).toBe('empty');
  });

  it.each([
    ['speaker', 'speaker'],
    ['speaker:seneca:extra', 'speaker'],
    ['xp:logic', 'xp'],
    ['xp:logic:10:5', 'xp'],
    ['req:logic', 'req'],
    ['dispute:start', 'dispute'],
    ['dispute:end:now', 'dispute'],
    ['present', 'present'],
  ])('неверное число аргументов: «%s»', (tag, key) => {
    const failure = error(parseTag(tag));
    expect(failure.code).toBe('arity');
    expect(failure.message).toContain(`«${key}»`);
  });

  it.each([
    ['speaker:plato', 'персонаж'],
    ['emotion:angry', 'эмоция'],
    ['xp:charisma:10', 'параметр'],
    ['xp:erudition:5', 'параметр'],
    ['give:sock', 'улика'],
    ['take:sock', 'улика'],
    ['present:sock', 'улика'],
    ['dispute:start:hero', 'философ'],
    ['ending:happy', 'концовка'],
    ['req:charisma:25', 'параметр'],
    ['req:empathy:40', 'параметр'],
  ])('неизвестный id: «%s»', (tag, what) => {
    const failure = error(parseTag(tag));
    expect(failure.code).toBe('unknown_id');
    expect(failure.message).toContain(what);
    expect(failure.message).toContain('Допустимые');
  });

  it.each([
    'conviction:0',
    'conviction:abc',
    'conviction:-1.5',
    'composure:--1',
    'xp:logic:0',
    'xp:logic:+0',
    'xp:logic:1.5',
    'xp:logic:five',
    'req:logic:1',
    'req:logic:7',
    'req:logic:+25',
    'flag:SenecaGone',
    'sfx:drip-drop',
    'dispute:pause',
  ])('недопустимое значение: «%s»', (tag) => {
    expect(error(parseTag(tag)).code).toBe('invalid_value');
  });
});

describe('parseLineTags', () => {
  it('без тега speaker говорит рассказчик', () => {
    const result = parseLineTags(['conviction:-40', 'xp:logic:10']);
    expect(result.speaker).toBe('narrator');
    expect(result.commands).toHaveLength(2);
    expect(result.errors).toEqual([]);
  });

  it('пропускает ошибочные теги и сохраняет корректные', () => {
    const result = parseLineTags(['speaker:seneca', 'mood:happy', 'conviction:-20']);
    expect(result.speaker).toBe('seneca');
    expect(result.commands.map((command) => command.kind)).toEqual(['speaker', 'conviction']);
    expect(result.errors.map((failure) => failure.code)).toEqual(['unknown_key']);
  });

  it('тег реплики на строке — ошибка контекста', () => {
    const result = parseLineTags(['req:logic:25']);
    expect(result.commands).toEqual([]);
    expect(result.errors[0]?.code).toBe('wrong_context');
    expect(result.errors[0]?.message).toContain('квадратных скобок');
  });

  it('два speaker или две emotion на строке — конфликт', () => {
    expect(parseLineTags(['speaker:seneca', 'speaker:hero']).errors[0]?.code).toBe('conflict');
    expect(parseLineTags(['emotion:calm', 'emotion:smug']).errors[0]?.code).toBe('conflict');
  });
});

describe('parseChoiceTags', () => {
  it('несколько req — нужны все', () => {
    const result = parseChoiceTags(['req:rhetoric:30', 'req:logic:25']);
    expect(result.requirements).toEqual([
      { skill: 'rhetoric', value: 30 },
      { skill: 'logic', value: 25 },
    ]);
    expect(result.present).toBeNull();
    expect(result.errors).toEqual([]);
  });

  it('теги строки пропускаются: они приходят из текста до скобок и применяются к строке ответа', () => {
    const result = parseChoiceTags(['speaker:hero', 'req:logic:30']);
    expect(result.requirements).toEqual([{ skill: 'logic', value: 30 }]);
    expect(result.errors).toEqual([]);
  });

  it('конфликты: два present, present с req, два req одного параметра', () => {
    expect(parseChoiceTags(['present:slipper', 'present:*']).errors[0]?.code).toBe('conflict');
    expect(parseChoiceTags(['present:slipper', 'req:logic:25']).errors[0]?.code).toBe('conflict');
    const twice = parseChoiceTags(['req:logic:25', 'req:logic:30']);
    expect(twice.errors[0]?.code).toBe('conflict');
    expect(twice.errors[0]?.message).toContain('«logic»');
    expect(twice.requirements).toEqual([{ skill: 'logic', value: 25 }]);
  });

  it('ошибка разбора попадает в errors', () => {
    expect(parseChoiceTags(['present:sock']).errors[0]?.code).toBe('unknown_id');
  });
});
