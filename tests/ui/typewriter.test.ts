import { describe, expect, it } from 'vitest';
import { Typewriter } from '../../src/ui/model/typewriter';

const NO_PAUSES = { charsPerSecond: 10, pauses: {} };

describe('Typewriter: побуквенная печать', () => {
  it('первый символ виден сразу, дальше — по скорости печати', () => {
    const typer = new Typewriter('абвгд', NO_PAUSES);
    expect(typer.visibleCount).toBe(1);
    expect(typer.tick(0.1)).toBe(true);
    expect(typer.visibleCount).toBe(2);
    typer.tick(0.25);
    expect(typer.parts).toEqual({ shown: 'абвг', hidden: 'д' });
    expect(typer.done).toBe(false);
  });

  it('остаток строки возвращается целиком: вёрстка не прыгает при переносе', () => {
    const typer = new Typewriter('Мудрецу безразлично.', NO_PAUSES);
    typer.tick(0.3);
    const { shown, hidden } = typer.parts;
    expect(shown + hidden).toBe('Мудрецу безразлично.');
    expect(shown).toBe('Мудр');
  });

  it('complete допечатывает строку, после этого tick ничего не меняет', () => {
    const typer = new Typewriter('Раковина — обстоятельство.');
    typer.complete();
    expect(typer.done).toBe(true);
    expect(typer.parts.hidden).toBe('');
    expect(typer.tick(1)).toBe(false);
  });

  it('пауза после знака препинания только перед пробелом', () => {
    const plain = new Typewriter('аб вг', { charsPerSecond: 10, pauses: { ',': 1 } });
    const comma = new Typewriter('а, вг', { charsPerSecond: 10, pauses: { ',': 1 } });
    const glued = new Typewriter('а,бвг', { charsPerSecond: 10, pauses: { ',': 1 } });
    expect(comma.duration - plain.duration).toBeCloseTo(1);
    expect(glued.duration).toBeCloseTo(plain.duration);
  });

  it('пустая строка сразу допечатана', () => {
    const typer = new Typewriter('');
    expect(typer.done).toBe(true);
    expect(typer.length).toBe(0);
  });

  it('суррогатные пары не разрываются', () => {
    const typer = new Typewriter('a😀b', NO_PAUSES);
    typer.tick(0.1);
    expect(typer.parts.shown).toBe('a😀');
    expect(typer.length).toBe(3);
  });

  it('скорость должна быть положительной', () => {
    expect(() => new Typewriter('a', { charsPerSecond: 0 })).toThrow(RangeError);
  });
});
