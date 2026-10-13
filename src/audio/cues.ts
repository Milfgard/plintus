import { PORTRAIT_EXIT } from '../data/art';
import type { CueId, CueStrength } from './SoundBoard';

/**
 * Звуки интерфейса, синтезированные Web Audio: без файлов, каждый — несколько узлов на долю секунды.
 * Тембр «бумажный и аптечный», в тон книжному интерфейсу: щелчок карандаша, глухой удар,
 * хлопок блистера, колокольчик, шаги, шорох грифеля. Громкость — тихая, под фон.
 */

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Белый шум на секунду: один буфер на контекст, из него нарезаются щелчки и шорохи. */
function noise(context: BaseAudioContext): AudioBuffer {
  const cached = noiseBuffers.get(context);
  if (cached !== undefined) return cached;
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  noiseBuffers.set(context, buffer);
  return buffer;
}

/** Огибающая: быстрая атака до `peak`, экспоненциальный спад за `decay` секунд. */
function envelope(context: BaseAudioContext, output: AudioNode, at: number, peak: number, decay: number, attack = 0.004): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  gain.connect(output);
  return gain;
}

/** Отфильтрованный всплеск шума: щелчок, шаг, хлопок. */
function burst(
  context: BaseAudioContext,
  output: AudioNode,
  at: number,
  options: { readonly type: BiquadFilterType; readonly frequency: number; readonly q?: number; readonly peak: number; readonly decay: number },
): void {
  const source = context.createBufferSource();
  source.buffer = noise(context);
  const filter = context.createBiquadFilter();
  filter.type = options.type;
  filter.frequency.value = options.frequency;
  filter.Q.value = options.q ?? 1;
  source.connect(filter);
  filter.connect(envelope(context, output, at, options.peak, options.decay, 0.002));
  // Случайный отрезок шума: соседние щелчки не звучат одинаково.
  source.start(at, Math.random() * 0.5, options.decay + 0.05);
}

/** Тон с огибающей; `glideTo` — скольжение частоты к концу звука. */
function tone(
  context: BaseAudioContext,
  output: AudioNode,
  at: number,
  options: {
    readonly type: OscillatorType;
    readonly frequency: number;
    readonly glideTo?: number;
    readonly peak: number;
    readonly decay: number;
    readonly attack?: number;
  },
): void {
  const oscillator = context.createOscillator();
  oscillator.type = options.type;
  oscillator.frequency.setValueAtTime(options.frequency, at);
  if (options.glideTo !== undefined) oscillator.frequency.exponentialRampToValueAtTime(options.glideTo, at + options.decay);
  oscillator.connect(envelope(context, output, at, options.peak, options.decay, options.attack));
  oscillator.start(at);
  oscillator.stop(at + (options.attack ?? 0.004) + options.decay + 0.05);
}

/** Выбор реплики: короткий бумажный щелчок с еле слышным призвуком. */
function choice(context: BaseAudioContext, output: AudioNode, at: number): void {
  burst(context, output, at, { type: 'bandpass', frequency: 2600, q: 1.4, peak: 0.32, decay: 0.035 });
  tone(context, output, at, { type: 'sine', frequency: 1320, peak: 0.05, decay: 0.05 });
}

/** Удар по шкале Убеждённости: глухой удар с падающей нотой; сильнее — громче и ниже. */
function convictionHit(context: BaseAudioContext, output: AudioNode, at: number, strength: CueStrength): void {
  const peak = 0.35 + 0.35 * strength;
  tone(context, output, at, { type: 'sine', frequency: 190, glideTo: 52 - 12 * strength, peak, decay: 0.3, attack: 0.006 });
  burst(context, output, at, { type: 'lowpass', frequency: 900, peak: 0.28, decay: 0.07 });
}

/** Потеря Самообладания: хлопок фольги блистера и две грустные нисходящие ноты. */
function composureLoss(context: BaseAudioContext, output: AudioNode, at: number): void {
  burst(context, output, at, { type: 'highpass', frequency: 3200, peak: 0.22, decay: 0.03 });
  tone(context, output, at + 0.03, { type: 'triangle', frequency: 523, peak: 0.16, decay: 0.16 });
  tone(context, output, at + 0.17, { type: 'triangle', frequency: 392, glideTo: 370, peak: 0.16, decay: 0.26 });
}

/** Получение улики: колокольчик из двух нот с обертоном. */
function evidence(context: BaseAudioContext, output: AudioNode, at: number): void {
  tone(context, output, at, { type: 'sine', frequency: 784, peak: 0.16, decay: 0.55 });
  tone(context, output, at, { type: 'sine', frequency: 1568, peak: 0.04, decay: 0.3 });
  tone(context, output, at + 0.08, { type: 'sine', frequency: 1175, peak: 0.14, decay: 0.7 });
  tone(context, output, at + 0.08, { type: 'sine', frequency: 2350, peak: 0.03, decay: 0.35 });
}

/** Уход таракана: два щелчка замков чемоданчика и удаляющиеся мелкие шаги в такт уходу портрета. */
function departure(context: BaseAudioContext, output: AudioNode, at: number): void {
  const { walkStart, steps, stepSeconds } = PORTRAIT_EXIT;
  burst(context, output, at + 0.05, { type: 'bandpass', frequency: 3400, q: 3, peak: 0.24, decay: 0.02 });
  burst(context, output, at + 0.13, { type: 'bandpass', frequency: 3000, q: 3, peak: 0.22, decay: 0.02 });
  for (let step = 0; step < steps; step += 1) {
    const fade = 1 - step / steps;
    burst(context, output, at + walkStart + step * stepSeconds, {
      type: 'bandpass',
      frequency: step % 2 === 0 ? 1500 : 1250,
      q: 2,
      peak: 0.03 + 0.12 * fade,
      decay: 0.03,
    });
  }
}

/** Запись в блокнот: три штриха грифелем по бумаге. */
function note(context: BaseAudioContext, output: AudioNode, at: number): void {
  const strokes = [
    { start: 0, length: 0.12, frequency: 2200 },
    { start: 0.15, length: 0.1, frequency: 2900 },
    { start: 0.28, length: 0.16, frequency: 2500 },
  ];
  for (const stroke of strokes) {
    const source = context.createBufferSource();
    source.buffer = noise(context);
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.5;
    filter.frequency.setValueAtTime(stroke.frequency, at + stroke.start);
    filter.frequency.linearRampToValueAtTime(stroke.frequency * 1.25, at + stroke.start + stroke.length);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at + stroke.start);
    gain.gain.linearRampToValueAtTime(0.1, at + stroke.start + stroke.length * 0.3);
    gain.gain.linearRampToValueAtTime(0.0001, at + stroke.start + stroke.length);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(output);
    source.start(at + stroke.start, Math.random() * 0.5, stroke.length + 0.02);
  }
}

/** Сыграть сигнал в момент `at` (время контекста) в узел `output`. */
export function playCue(context: BaseAudioContext, output: AudioNode, cue: CueId, at: number, strength: CueStrength = 1): void {
  switch (cue) {
    case 'choice':
      return choice(context, output, at);
    case 'conviction_hit':
      return convictionHit(context, output, at, Math.min(1, Math.max(0, strength)));
    case 'composure_loss':
      return composureLoss(context, output, at);
    case 'evidence':
      return evidence(context, output, at);
    case 'departure':
      return departure(context, output, at);
    case 'note':
      return note(context, output, at);
  }
}
