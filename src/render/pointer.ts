/**
 * Положение указателя над сценой в нормированных координатах: −1…1 по обеим осям,
 * 0 — центр. Источник для параллакса; слушает весь кадр, включая DOM-интерфейс поверх канваса.
 */
export class PointerTracker {
  #x = 0;
  #y = 0;
  readonly #element: HTMLElement;
  readonly #onMove = (event: PointerEvent): void => {
    const rect = this.#element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    this.#x = clampUnit(((event.clientX - rect.left) / rect.width) * 2 - 1);
    this.#y = clampUnit(((event.clientY - rect.top) / rect.height) * 2 - 1);
  };

  constructor(element: HTMLElement) {
    this.#element = element;
    element.addEventListener('pointermove', this.#onMove);
  }

  get x(): number {
    return this.#x;
  }

  get y(): number {
    return this.#y;
  }

  dispose(): void {
    this.#element.removeEventListener('pointermove', this.#onMove);
  }
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(-1, value));
}

/** Плавное приближение к цели с независимой от частоты кадров скоростью. */
export function approach(current: number, target: number, deltaSeconds: number, rate: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * deltaSeconds));
}
