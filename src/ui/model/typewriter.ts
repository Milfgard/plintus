/** Допуск сравнения времени: суммы шагов кадра не обязаны попадать точно в момент символа. */
const TIME_EPSILON = 1e-9;

/** Скорость печати по умолчанию, символов в секунду. */
export const DEFAULT_CHARS_PER_SECOND = 55;

/**
 * Паузы после знаков препинания, секунды. Срабатывают, только если за знаком идёт пробел:
 * «4.5» и «т.е.» печатаются ровно, а граница фразы — с короткой паузой.
 */
export const DEFAULT_PAUSES: Readonly<Record<string, number>> = {
  '.': 0.24,
  '!': 0.24,
  '?': 0.24,
  '…': 0.3,
  ',': 0.08,
  ';': 0.12,
  ':': 0.12,
  '—': 0.08,
};

export interface TypewriterOptions {
  readonly charsPerSecond?: number;
  readonly pauses?: Readonly<Record<string, number>>;
}

/**
 * Побуквенная печать строки, без DOM. Время появления каждого символа считается заранее;
 * `tick` продвигает время, `complete` допечатывает строку сразу.
 * Символы — кодовые точки, поэтому суррогатные пары не разрываются.
 */
export class Typewriter {
  readonly #chars: readonly string[];
  /** Момент (с), когда появляется символ с этим номером. */
  readonly #revealAt: readonly number[];
  #time = 0;
  #visible = 0;

  constructor(text: string, options: TypewriterOptions = {}) {
    const speed = options.charsPerSecond ?? DEFAULT_CHARS_PER_SECOND;
    if (!(speed > 0)) throw new RangeError(`Скорость печати должна быть положительной, получено ${speed}`);
    const pauses = options.pauses ?? DEFAULT_PAUSES;
    this.#chars = Array.from(text);
    // Время символа — номер, делённый на скорость, плюс сумма пауз до него:
    // считается заново для каждого символа, а не накоплением, чтобы не копить ошибку округления.
    const revealAt: number[] = [];
    let pausesBefore = 0;
    this.#chars.forEach((char, index) => {
      revealAt.push(index / speed + pausesBefore);
      const next = this.#chars[index + 1];
      if (next !== undefined && /\s/.test(next)) pausesBefore += pauses[char] ?? 0;
    });
    this.#revealAt = revealAt;
    this.#visible = this.#countVisible();
  }

  /** Всего символов. */
  get length(): number {
    return this.#chars.length;
  }

  get visibleCount(): number {
    return this.#visible;
  }

  get done(): boolean {
    return this.#visible >= this.#chars.length;
  }

  /** Время печати всей строки, секунды. */
  get duration(): number {
    return this.#revealAt[this.#revealAt.length - 1] ?? 0;
  }

  /**
   * Видимая часть и остаток. Остаток выводится прозрачным: строка с самого начала
   * занимает итоговое место, и слова не перепрыгивают на следующую строку при печати.
   */
  get parts(): { readonly shown: string; readonly hidden: string } {
    return {
      shown: this.#chars.slice(0, this.#visible).join(''),
      hidden: this.#chars.slice(this.#visible).join(''),
    };
  }

  /** Продвинуть время; true — число видимых символов изменилось. */
  tick(seconds: number): boolean {
    if (this.done || seconds <= 0) return false;
    this.#time += seconds;
    const before = this.#visible;
    this.#visible = this.#countVisible();
    return this.#visible !== before;
  }

  /** Допечатать строку. */
  complete(): void {
    this.#time = Math.max(this.#time, this.duration);
    this.#visible = this.#chars.length;
  }

  #countVisible(): number {
    let count = this.#visible;
    while (count < this.#revealAt.length && (this.#revealAt[count] ?? Infinity) <= this.#time + TIME_EPSILON) {
      count += 1;
    }
    return count;
  }
}
