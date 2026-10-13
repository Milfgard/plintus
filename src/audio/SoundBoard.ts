import type { GameEventBus } from '../core/events';
import type { KeyValueStorage } from '../core/save';

/** Сигналы интерфейса; синтез — в cues.ts, вывод в Web Audio — в WebAudioOutput.ts. */
export const CUE_IDS = ['choice', 'conviction_hit', 'composure_loss', 'evidence', 'departure', 'note'] as const;
export type CueId = (typeof CUE_IDS)[number];

/** Сила сигнала 0–1: например, насколько сильно упала Убеждённость. */
export type CueStrength = number;

/** Ключ настройки звука в localStorage. */
export const SOUND_SETTING_KEY = 'plintus:sound';

/** Куда уходят сигналы: Web Audio в игре, запись в тестах. */
export interface CueOutput {
  play(cue: CueId, strength: CueStrength): void;
  /** Звук выключен или включён: можно освободить или вернуть аудиоустройство. */
  setActive(active: boolean): void;
}

/** Переключатель звука для интерфейса: состояние, смена и подписка. */
export interface SoundSwitch {
  readonly enabled: boolean;
  setEnabled(enabled: boolean): void;
  subscribe(listener: (enabled: boolean) => void): () => void;
}

/** Удар по Убеждённости, при котором сигнал звучит в полную силу: самые сильные ходы сценария — 45–50. */
const FULL_HIT = 50;

/** Сила удара по шкале: доля от полного удара. */
function hitStrength(delta: number): CueStrength {
  return Math.min(1, Math.max(0, -delta / FULL_HIT));
}

/**
 * Звуки игры по событиям шины: выбор реплики, удар по шкале Убеждённости, потеря Самообладания,
 * получение улики, уход таракана, запись в блокнот. Теги `# sfx` сценарий не использует.
 * Звук можно выключить; выбор хранится в localStorage и переживает перезагрузку.
 */
export class SoundBoard implements SoundSwitch {
  readonly #output: CueOutput;
  readonly #storage: KeyValueStorage;
  readonly #listeners = new Set<(enabled: boolean) => void>();
  readonly #unsubscribe: (() => void)[];
  #enabled: boolean;

  constructor(options: { readonly events: GameEventBus; readonly storage: KeyValueStorage; readonly output: CueOutput }) {
    this.#output = options.output;
    this.#storage = options.storage;
    this.#enabled = this.#readSetting();
    this.#output.setActive(this.#enabled);
    const { events } = options;
    this.#unsubscribe = [
      events.on('choice:made', () => this.#play('choice')),
      events.on('conviction:changed', ({ delta }) => {
        if (delta < 0) this.#play('conviction_hit', hitStrength(delta));
      }),
      events.on('composure:changed', ({ delta }) => {
        if (delta < 0) this.#play('composure_loss');
      }),
      events.on('evidence:given', () => this.#play('evidence')),
      events.on('dispute:ended', ({ outcome }) => {
        if (outcome === 'win') this.#play('departure');
      }),
      events.on('note:added', () => this.#play('note')),
    ];
  }

  get enabled(): boolean {
    return this.#enabled;
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.#enabled) return;
    this.#enabled = enabled;
    this.#output.setActive(enabled);
    try {
      this.#storage.setItem(SOUND_SETTING_KEY, enabled ? 'on' : 'off');
    } catch (error) {
      console.warn('Настройка звука не сохранилась', error);
    }
    for (const listener of [...this.#listeners]) listener(enabled);
  }

  subscribe(listener: (enabled: boolean) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  dispose(): void {
    for (const unsubscribe of this.#unsubscribe) unsubscribe();
    this.#unsubscribe.length = 0;
    this.#listeners.clear();
  }

  #play(cue: CueId, strength: CueStrength = 1): void {
    if (this.#enabled) this.#output.play(cue, strength);
  }

  /** По умолчанию звук включён; выключенным он остаётся, только если игрок сам его выключил. */
  #readSetting(): boolean {
    try {
      return this.#storage.getItem(SOUND_SETTING_KEY) !== 'off';
    } catch {
      return true;
    }
  }
}
