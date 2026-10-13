import { describe, expect, it } from 'vitest';
import { SOUND_SETTING_KEY, SoundBoard, type CueId, type CueOutput } from '../../src/audio/SoundBoard';
import { EventBus, type GameEvents } from '../../src/core/events';
import { MemoryStorage } from '../../src/core/save';

class RecordingOutput implements CueOutput {
  readonly played: { cue: CueId; strength: number }[] = [];
  active: boolean | null = null;

  play(cue: CueId, strength: number): void {
    this.played.push({ cue, strength });
  }

  setActive(active: boolean): void {
    this.active = active;
  }
}

function setup(stored?: string) {
  const events = new EventBus<GameEvents>();
  const storage = new MemoryStorage();
  if (stored !== undefined) storage.setItem(SOUND_SETTING_KEY, stored);
  const output = new RecordingOutput();
  const board = new SoundBoard({ events, storage, output });
  return { events, storage, output, board };
}

describe('звук по событиям шины', () => {
  it('каждое событие — свой сигнал', () => {
    const { events, output } = setup();
    events.emit('choice:made', { evidence: null });
    events.emit('choice:made', { evidence: 'slipper' });
    events.emit('conviction:changed', { value: 75, delta: -25 });
    events.emit('composure:changed', { value: 4, delta: -1 });
    events.emit('evidence:given', { evidence: 'crumbs' });
    events.emit('note:added', { note: 'seneca_won' });
    events.emit('dispute:ended', { opponent: 'seneca', outcome: 'win' });
    expect(output.played).toEqual([
      { cue: 'choice', strength: 1 },
      { cue: 'choice', strength: 1 },
      { cue: 'conviction_hit', strength: 0.5 },
      { cue: 'composure_loss', strength: 1 },
      { cue: 'evidence', strength: 1 },
      { cue: 'note', strength: 1 },
      { cue: 'departure', strength: 1 },
    ]);
  });

  it('рост шкал, поражение и диспут без исхода не звучат', () => {
    const { events, output } = setup();
    events.emit('conviction:changed', { value: 100, delta: 10 });
    events.emit('composure:changed', { value: 6, delta: 1 });
    events.emit('dispute:ended', { opponent: 'seneca', outcome: 'lose' });
    events.emit('dispute:ended', { opponent: 'sokrat', outcome: null });
    expect(output.played).toEqual([]);
  });

  it('сильный удар звучит в полную силу, не громче', () => {
    const { events, output } = setup();
    events.emit('conviction:changed', { value: 0, delta: -80 });
    expect(output.played).toEqual([{ cue: 'conviction_hit', strength: 1 }]);
  });
});

describe('переключатель звука', () => {
  it('по умолчанию включён; выключение глушит сигналы и сохраняется', () => {
    const { events, storage, output, board } = setup();
    expect(board.enabled).toBe(true);
    expect(output.active).toBe(true);
    const seen: boolean[] = [];
    board.subscribe((enabled) => seen.push(enabled));

    board.setEnabled(false);
    events.emit('choice:made', { evidence: null });
    expect(output.played).toEqual([]);
    expect(output.active).toBe(false);
    expect(storage.getItem(SOUND_SETTING_KEY)).toBe('off');

    board.setEnabled(true);
    events.emit('choice:made', { evidence: null });
    expect(output.played).toHaveLength(1);
    expect(storage.getItem(SOUND_SETTING_KEY)).toBe('on');
    expect(seen).toEqual([false, true]);
  });

  it('выбор игрока переживает перезагрузку', () => {
    const { board, output } = setup('off');
    expect(board.enabled).toBe(false);
    expect(output.active).toBe(false);
  });

  it('после dispose событий не слушает', () => {
    const { events, output, board } = setup();
    board.dispose();
    events.emit('evidence:given', { evidence: 'crumbs' });
    expect(output.played).toEqual([]);
  });
});
