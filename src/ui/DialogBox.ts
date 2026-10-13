import type { StoryLine } from '../narrative/InkRunner';
import { el } from './dom';
import { speakerView } from './model/speaker';
import { Typewriter, type TypewriterOptions } from './model/typewriter';

/** Раскладка окна: в диспуте — слева (справа портрет), в сцене без диспута — по центру. */
export type DialogLayout = 'dispute' | 'story';

export interface DialogBoxOptions {
  readonly layout: DialogLayout;
  readonly typewriter?: TypewriterOptions;
}

/**
 * Окно диалога: подпись говорящего и текст с побуквенным появлением. Щелчок «дальше»
 * обрабатывает сцена (щелчок в любом месте кадра), само окно ввод не слушает.
 * Рассказчик, жилец, таракан и голоса навыков различаются оформлением (класс `speaker--<вид>`).
 * Для тестов и отладки состояние отражено в атрибутах: `data-state` (typing | ready),
 * `data-line` (номер показанной строки), `data-speaker`.
 */
export class DialogBox {
  readonly element: HTMLElement;
  readonly #name: HTMLElement;
  readonly #dash: HTMLSpanElement;
  readonly #shown: HTMLSpanElement;
  readonly #hidden: HTMLSpanElement;
  readonly #options: DialogBoxOptions;
  #typewriter: Typewriter | null = null;
  #frame: number | null = null;
  #lastTime = 0;
  #lines = 0;

  constructor(options: DialogBoxOptions) {
    this.#options = options;
    this.#name = el('header', { className: 'dialog-name' });
    this.#dash = el('span', { className: 'dialog-dash', text: '— ', attrs: { 'aria-hidden': 'true' } });
    this.#shown = el('span', { className: 'dialog-shown' });
    this.#hidden = el('span', { className: 'dialog-rest', attrs: { 'aria-hidden': 'true' } });
    this.element = el(
      'section',
      { className: `dialog paper framed dialog--${options.layout}`, attrs: { 'data-testid': 'dialog', 'data-state': 'ready' } },
      [
        this.#name,
        el('p', { className: 'dialog-text' }, [this.#dash, this.#shown, this.#hidden]),
        el('div', { className: 'dialog-next', attrs: { 'aria-hidden': 'true' } }, [
          el('span', { className: 'dialog-next-key', text: 'пробел' }),
          ' или щелчок — дальше',
        ]),
      ],
    );
    this.element.hidden = true;
  }

  /** Идёт печать строки. */
  get typing(): boolean {
    return this.#typewriter !== null && !this.#typewriter.done;
  }

  /** Показать строку: подпись говорящего, затем печать текста. */
  show(line: StoryLine): void {
    const speaker = speakerView(line.speaker);
    this.#lines += 1;
    this.element.hidden = false;
    this.element.className = [
      'dialog paper framed',
      `dialog--${this.#options.layout}`,
      `speaker--${speaker.kind}`,
      speaker.skill === null ? '' : `skill--${speaker.skill}`,
    ].join(' ').trim();
    this.element.dataset['line'] = String(this.#lines);
    this.element.dataset['speaker'] = speaker.id;
    this.#name.textContent = speaker.name ?? '';
    this.#name.hidden = speaker.name === null;
    this.#dash.hidden = !speaker.speech;
    this.#typewriter = new Typewriter(line.text, this.#options.typewriter);
    this.#render();
    this.#startLoop();
  }

  /** Допечатать текущую строку сразу. */
  complete(): void {
    if (this.#typewriter === null) return;
    this.#typewriter.complete();
    this.#render();
    this.#stopLoop();
  }

  /** Убрать окно до следующей строки: сцена кончилась, а кадр остаётся (осмотр поверх комнаты). */
  hide(): void {
    this.#stopLoop();
    this.#typewriter = null;
    this.element.hidden = true;
    this.element.dataset['state'] = 'ready';
  }

  /** Подсказка «пробел — дальше»: скрыта, пока игрок выбирает реплику. */
  setAwaitingProceed(awaiting: boolean): void {
    this.element.classList.toggle('dialog--awaiting', awaiting);
  }

  dispose(): void {
    this.#stopLoop();
  }

  #render(): void {
    const typewriter = this.#typewriter;
    if (typewriter === null) return;
    const { shown, hidden } = typewriter.parts;
    this.#shown.textContent = shown;
    this.#hidden.textContent = hidden;
    this.element.dataset['state'] = typewriter.done ? 'ready' : 'typing';
  }

  #startLoop(): void {
    this.#stopLoop();
    if (this.#typewriter?.done !== false) return;
    this.#lastTime = performance.now();
    const step = (now: number): void => {
      const typewriter = this.#typewriter;
      if (typewriter === null) return;
      const seconds = Math.min(0.1, (now - this.#lastTime) / 1000);
      this.#lastTime = now;
      if (typewriter.tick(seconds)) this.#render();
      this.#frame = typewriter.done ? null : requestAnimationFrame(step);
    };
    this.#frame = requestAnimationFrame(step);
  }

  #stopLoop(): void {
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
  }
}
