/** Типографский минус для чисел изменения: «−30», а не дефис. */
export const MINUS_SIGN = '−';

/** Подпись изменения шкалы: «+5», «−30». */
export function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `${MINUS_SIGN}${Math.abs(delta)}`;
  return '0';
}

/** Доля заполнения шкалы, 0–1. */
export function gaugeFraction(value: number, max: number): number {
  if (!(max > 0)) return 0;
  return Math.min(1, Math.max(0, value / max));
}

export interface ScaleTick {
  readonly value: number;
  /** Положение на шкале, 0–1. */
  readonly position: number;
  readonly major: boolean;
  /** Число у крупного деления; у мелкого — null. */
  readonly label: string | null;
}

/** Деления шкалы градусника: мелкие через `minorStep`, крупные с числом через `majorStep`. */
export function scaleTicks(max: number, minorStep: number, majorStep: number): ScaleTick[] {
  if (!(max > 0 && minorStep > 0 && majorStep > 0)) {
    throw new RangeError(`Шкала: ожидались положительные max и шаги, получено ${max}, ${minorStep}, ${majorStep}`);
  }
  const ticks: ScaleTick[] = [];
  for (let value = 0; value <= max; value += minorStep) {
    const major = value % majorStep === 0;
    ticks.push({ value, position: value / max, major, label: major ? String(value) : null });
  }
  return ticks;
}

export type PillState = 'full' | 'empty';

/** Таблетки Самообладания: первые `value` целые, остальные — пустые ячейки блистера. */
export function composurePills(value: number, max: number): PillState[] {
  const total = Math.max(0, Math.floor(max));
  const full = Math.min(total, Math.max(0, Math.floor(value)));
  return Array.from({ length: total }, (_, index) => (index < full ? 'full' : 'empty'));
}

export interface GaugeChange {
  readonly from: number;
  readonly to: number;
  readonly delta: number;
}

/** Изменение значения шкалы для анимации; null — значение не изменилось. */
export function gaugeChange(previous: number, next: number): GaugeChange | null {
  return previous === next ? null : { from: previous, to: next, delta: next - previous };
}
