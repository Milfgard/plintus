/** Обработчик клавиши; true — нажатие обработано, дальше по стеку не идёт. */
export type KeyHandler = (event: KeyboardEvent) => boolean;

/**
 * Клавиатура игры: стек обработчиков. Нажатие получает верхний обработчик; если он
 * его не обработал — следующий. Открытая панель кладёт себя наверх и закрывает
 * клавиши сцены под собой. Обработанное нажатие отменяется (preventDefault), поэтому
 * пробел «дальше» не нажимает заодно кнопку в фокусе.
 */
export class InputRouter {
  readonly #target: Window;
  readonly #stack: KeyHandler[] = [];
  readonly #onKeyDown = (event: KeyboardEvent): void => this.#dispatch(event);

  constructor(target: Window = window) {
    this.#target = target;
    target.addEventListener('keydown', this.#onKeyDown);
  }

  /** Положить обработчик наверх стека; возвращает функцию снятия. */
  push(handler: KeyHandler): () => void {
    this.#stack.push(handler);
    return () => {
      const index = this.#stack.lastIndexOf(handler);
      if (index >= 0) this.#stack.splice(index, 1);
    };
  }

  dispose(): void {
    this.#target.removeEventListener('keydown', this.#onKeyDown);
    this.#stack.length = 0;
  }

  #dispatch(event: KeyboardEvent): void {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    for (let index = this.#stack.length - 1; index >= 0; index -= 1) {
      const handler = this.#stack[index];
      if (handler !== undefined && handler(event)) {
        event.preventDefault();
        return;
      }
    }
  }
}

/** Клавиша «дальше»: пробел или Enter без автоповтора. */
export function isProceedKey(event: KeyboardEvent): boolean {
  return (event.code === 'Space' || event.key === 'Enter') && !event.repeat;
}

/**
 * Нажатие пришлось на кнопку в фокусе (игрок дошёл до неё клавишей Tab): пробел и Enter
 * должны нажать именно её, поэтому сцена такое нажатие не перехватывает.
 */
export function isKeyOnFocusedButton(event: KeyboardEvent): boolean {
  return event.target instanceof HTMLButtonElement && !event.target.disabled;
}
