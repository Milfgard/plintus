// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import { button, el } from './dom';
import type { InputRouter } from './input';

export interface ModalContent {
  readonly title: string;
  /** Модификатор оформления листа: `panel--notebook` и т. п. */
  readonly className: string;
  readonly body: HTMLElement;
  /** Обработчик клавиш содержимого (например, выбор улики); Esc закрывает панель сам. */
  readonly onKey?: (event: KeyboardEvent) => boolean;
  readonly onClose?: () => void;
}

/**
 * Модальная панель поверх сцены: лист бумаги в рамке, затемнение под ним.
 * Пока панель открыта, клавиши сцены не работают, щелчок мимо листа закрывает панель.
 */
export class Modal {
  readonly element: HTMLDivElement;
  readonly #input: InputRouter;
  #content: ModalContent | null = null;
  #releaseKeys: (() => void) | null = null;

  constructor(host: HTMLElement, input: InputRouter) {
    this.#input = input;
    this.element = el('div', { className: 'modal', attrs: { 'aria-hidden': 'true' } });
    this.element.hidden = true;
    this.element.addEventListener('click', (event) => {
      if (event.target === this.element) this.close();
    });
    host.append(this.element);
  }

  /** Открыть панель; уже открытая заменяется. */
  open(content: ModalContent): void {
    if (this.#content !== null) this.#detach();
    this.#content = content;
    const sheet = el('section', {
      className: `panel paper framed ${content.className}`,
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': content.title },
    }, [
      el('header', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', text: content.title }),
        button('Закрыть', () => this.close(), { className: 'panel-close', attrs: { 'aria-label': 'Закрыть' } }),
      ]),
      content.body,
    ]);
    this.element.replaceChildren(sheet);
    this.element.hidden = false;
    this.element.setAttribute('aria-hidden', 'false');
    gsap.fromTo(this.element, { opacity: 0 }, { opacity: 1, duration: 0.18 });
    gsap.fromTo(sheet, { y: 18 }, { y: 0, duration: 0.24, ease: 'power2.out' });
    this.#releaseKeys = this.#input.push((event) => {
      if (event.key === 'Escape') {
        this.close();
        return true;
      }
      content.onKey?.(event);
      // Панель модальна: клавиши сцены под ней не работают.
      return true;
    });
  }

  close(): void {
    const content = this.#content;
    if (content === null) return;
    this.#detach();
    content.onClose?.();
  }

  #detach(): void {
    this.#releaseKeys?.();
    this.#releaseKeys = null;
    this.#content = null;
    gsap.killTweensOf(this.element);
    this.element.hidden = true;
    this.element.setAttribute('aria-hidden', 'true');
    this.element.replaceChildren();
  }
}
