// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import { COMPOSURE_MAX, CONVICTION_MAX } from '../data/balance';
import { el } from './dom';
import { composurePills, formatDelta, gaugeChange, gaugeFraction, scaleTicks } from './model/gauges';

/**
 * Всплывающее число изменения: бумажный ярлычок под панелью прибора, напротив места
 * изменения на шкале. Выпадает из прибора и гаснет; подписи шкалы не закрывает.
 */
function popDelta(host: HTMLElement, delta: number, leftPercent: number): void {
  const label = el('span', {
    className: `gauge-delta ${delta < 0 ? 'gauge-delta--down' : 'gauge-delta--up'}`,
    text: formatDelta(delta),
    attrs: { 'aria-hidden': 'true' },
  });
  label.style.left = `${leftPercent}%`;
  host.append(label);
  gsap
    .timeline({ onComplete: () => label.remove() })
    .fromTo(label, { y: -14, opacity: 0, scale: 0.6 }, { y: 0, opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' })
    .to(label, { y: 22, opacity: 0, duration: 0.8, delay: 0.9, ease: 'power1.in' });
}

/**
 * Убеждённость оппонента — аптечный градусник: стеклянная трубка с делениями,
 * красный столбик ртути опускается к нулю.
 */
export class ConvictionGauge {
  readonly element: HTMLElement;
  readonly #owner: HTMLElement;
  readonly #value: HTMLElement;
  readonly #mercury: HTMLElement;
  readonly #tube: HTMLElement;
  #current = CONVICTION_MAX;
  readonly #shown = { value: CONVICTION_MAX };

  constructor() {
    this.#owner = el('span', { className: 'gauge-owner' });
    this.#value = el('span', { className: 'gauge-value', attrs: { 'data-testid': 'conviction-value' } });
    this.#mercury = el('div', { className: 'thermometer-mercury' });
    this.#tube = el('div', { className: 'thermometer-tube' }, [this.#mercury]);
    const scale = el(
      'div',
      { className: 'thermometer-scale', attrs: { 'aria-hidden': 'true' } },
      scaleTicks(CONVICTION_MAX, 10, 20).map((tick) => {
        const mark = el('span', { className: `tick${tick.major ? ' tick--major' : ''}` }, tick.label === null ? [] : [
          el('span', { className: 'tick-label', text: tick.label }),
        ]);
        mark.style.left = `${tick.position * 100}%`;
        return mark;
      }),
    );
    this.element = el('div', { className: 'gauge gauge--conviction paper framed', attrs: { 'data-testid': 'conviction' } }, [
      el('div', { className: 'gauge-caption' }, [
        el('span', { className: 'gauge-label', text: 'Убеждённость' }),
        this.#owner,
        this.#value,
      ]),
      el('div', { className: 'thermometer' }, [el('div', { className: 'thermometer-bulb' }), this.#tube]),
      scale,
    ]);
    this.set(CONVICTION_MAX, false);
  }

  /** Остановить анимации (сцена снимается). */
  dispose(): void {
    gsap.killTweensOf([this.#mercury, this.#shown]);
  }

  setOwner(name: string): void {
    this.#owner.textContent = name;
  }

  set(value: number, animate: boolean): void {
    const change = gaugeChange(this.#current, value);
    this.#current = value;
    // Настоящее значение сразу, число на шкале догоняет его анимацией.
    this.element.dataset['value'] = String(value);
    const percent = gaugeFraction(value, CONVICTION_MAX) * 100;
    gsap.killTweensOf([this.#mercury, this.#shown]);
    if (!animate || change === null) {
      gsap.set(this.#mercury, { width: `${percent}%` });
      this.#shown.value = value;
      this.#value.textContent = String(value);
      return;
    }
    gsap.to(this.#mercury, { width: `${percent}%`, duration: 0.9, ease: 'power2.out' });
    gsap.to(this.#shown, {
      value,
      duration: 0.9,
      ease: 'power2.out',
      onUpdate: () => {
        this.#value.textContent = String(Math.round(this.#shown.value));
      },
    });
    popDelta(this.#tube, change.delta, percent);
  }
}

/**
 * Самообладание жильца — блистер валерьянки на COMPOSURE_MAX таблеток: целые таблетки
 * и пустые ячейки. Потерянная таблетка выпадает из ячейки.
 */
export class ComposureGauge {
  readonly element: HTMLElement;
  readonly #value: HTMLElement;
  readonly #blister: HTMLElement;
  readonly #pills: HTMLElement[];
  #current = 0;

  constructor() {
    this.#value = el('span', { className: 'gauge-value', attrs: { 'data-testid': 'composure-value' } });
    this.#pills = Array.from({ length: COMPOSURE_MAX }, () => el('span', { className: 'pill', attrs: { 'data-state': 'empty' } }));
    this.#blister = el(
      'div',
      { className: 'blister' },
      this.#pills.map((pill) => el('span', { className: 'blister-cell' }, [pill])),
    );
    this.element = el('div', { className: 'gauge gauge--composure paper framed', attrs: { 'data-testid': 'composure' } }, [
      el('div', { className: 'gauge-caption' }, [el('span', { className: 'gauge-label', text: 'Самообладание' }), this.#value]),
      this.#blister,
    ]);
  }

  set(value: number, animate: boolean): void {
    const change = gaugeChange(this.#current, value);
    const states = composurePills(value, COMPOSURE_MAX);
    states.forEach((state, index) => {
      const pill = this.#pills[index];
      if (pill === undefined) return;
      const full = state === 'full';
      const wasFull = pill.dataset['state'] === 'full';
      pill.dataset['state'] = state;
      gsap.killTweensOf(pill);
      if (!animate || full === wasFull) {
        gsap.set(pill, { opacity: full ? 1 : 0, scale: 1, y: 0, rotation: 0 });
      } else if (full) {
        gsap.fromTo(pill, { opacity: 0, scale: 0.3 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'back.out(2)' });
      } else {
        gsap.to(pill, { y: 30, rotation: 40, opacity: 0, duration: 0.6, ease: 'power2.in' });
      }
    });
    this.#current = value;
    this.element.dataset['value'] = String(value);
    this.#value.textContent = `${value} из ${COMPOSURE_MAX}`;
    if (animate && change !== null) {
      const position = ((Math.max(value, 0) + 0.5) / COMPOSURE_MAX) * 100;
      popDelta(this.#blister, change.delta, Math.min(100, position));
    }
  }

  /** Остановить анимации (сцена снимается). */
  dispose(): void {
    gsap.killTweensOf(this.#pills);
  }
}
