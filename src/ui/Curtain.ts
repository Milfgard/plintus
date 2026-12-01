// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import { el } from './dom';

/** Длительность затухания при смене сцены, секунды. */
export const CURTAIN_DURATION = 0.45;

/**
 * Занавес смены сцен: затемнение поверх канваса и интерфейса. Пока занавес не открыт
 * полностью, он перехватывает указатель, и щелчки не попадают в уходящую сцену.
 */
export class Curtain {
  readonly element: HTMLDivElement;

  constructor(host: HTMLElement) {
    this.element = el('div', { className: 'curtain', attrs: { 'aria-hidden': 'true' } });
    host.append(this.element);
    gsap.set(this.element, { opacity: 1 });
    this.element.classList.add('curtain--closed');
  }

  close(duration = CURTAIN_DURATION): Promise<void> {
    this.element.classList.add('curtain--closed');
    return this.#fade(1, duration);
  }

  async open(duration = CURTAIN_DURATION): Promise<void> {
    await this.#fade(0, duration);
    this.element.classList.remove('curtain--closed');
  }

  #fade(opacity: number, duration: number): Promise<void> {
    return new Promise((resolve) => {
      gsap.killTweensOf(this.element);
      gsap.to(this.element, { opacity, duration, ease: 'power1.inOut', onComplete: () => resolve() });
    });
  }
}
