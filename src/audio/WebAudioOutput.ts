import type { CueId, CueOutput, CueStrength } from './SoundBoard';
import { playCue } from './cues';

/** Общая громкость сигналов. */
const MASTER_VOLUME = 0.55;

/**
 * Вывод в Web Audio. Браузер разрешает звук только после действия игрока, поэтому контекст
 * создаётся при первом нажатии клавиши или кнопки мыши; сигналы до этого молча пропускаются
 * (а не копятся, чтобы не прозвучать разом позже).
 */
export class WebAudioOutput implements CueOutput {
  readonly #target: Window;
  #context: AudioContext | null = null;
  #master: GainNode | null = null;
  #active = true;
  readonly #unlock = (): void => {
    this.#ensureContext();
    this.#detachUnlock();
  };

  constructor(target: Window) {
    this.#target = target;
    target.addEventListener('pointerdown', this.#unlock, { capture: true });
    target.addEventListener('keydown', this.#unlock, { capture: true });
  }

  play(cue: CueId, strength: CueStrength): void {
    const context = this.#context;
    const master = this.#master;
    if (context === null || master === null || !this.#active) return;
    playCue(context, master, cue, context.currentTime + 0.01, strength);
  }

  setActive(active: boolean): void {
    this.#active = active;
    const context = this.#context;
    if (context === null) return;
    if (active) void context.resume();
    else void context.suspend();
  }

  #ensureContext(): void {
    if (this.#context !== null) return;
    if (typeof AudioContext !== 'function') {
      console.warn('Web Audio недоступен: игра пойдёт без звука');
      return;
    }
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = MASTER_VOLUME;
    master.connect(context.destination);
    this.#context = context;
    this.#master = master;
    if (!this.#active) void context.suspend();
  }

  #detachUnlock(): void {
    this.#target.removeEventListener('pointerdown', this.#unlock, { capture: true });
    this.#target.removeEventListener('keydown', this.#unlock, { capture: true });
  }
}
