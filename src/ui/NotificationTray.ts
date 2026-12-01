// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import type { GameEventBus } from '../core/events';
import { itemPath } from '../data/art';
import { artUrl } from '../render/assets';
import { el } from './dom';
import { NOTICE_EVENTS, noticeFor, type Notice } from './model/notices';

/** Сколько секунд уведомление остаётся на экране. */
const NOTICE_SECONDS = 4.2;
/** Больше уведомлений одновременно не показывается: старые уходят раньше срока. */
const MAX_VISIBLE = 4;

/**
 * Уведомления о событиях шины: изменился навык, получена или отдана улика, запись
 * в блокноте. Бумажные ярлычки сверху по центру, исчезают сами.
 */
export class NotificationTray {
  readonly element: HTMLElement;
  readonly #unsubscribe: (() => void)[];

  constructor(host: HTMLElement, events: GameEventBus) {
    this.element = el('div', { className: 'notices', attrs: { 'aria-live': 'polite', 'data-testid': 'notices' } });
    host.append(this.element);
    this.#unsubscribe = NOTICE_EVENTS.map((type) => events.on(type, (payload) => this.show(noticeFor(type, payload))));
  }

  show(notice: Notice): void {
    const icon =
      notice.evidence === null
        ? el('span', { className: `notice-mark notice-mark--${notice.kind}`, attrs: { 'aria-hidden': 'true' } })
        : el('img', { className: 'notice-icon', attrs: { src: artUrl(itemPath(notice.evidence)), alt: '' } });
    const item = el(
      'div',
      {
        className: `notice notice--${notice.kind}${notice.skill === null ? '' : ` skill--${notice.skill}`}`,
        attrs: { 'data-kind': notice.kind },
      },
      [icon, el('div', { className: 'notice-body' }, [
        el('div', { className: 'notice-title', text: notice.title }),
        el('div', { className: 'notice-text', text: notice.text }),
      ])],
    );
    this.element.append(item);
    while (this.element.children.length > MAX_VISIBLE) this.#dismiss(this.element.firstElementChild);
    gsap
      .timeline()
      .fromTo(item, { y: -16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'power2.out' })
      .to(item, { opacity: 0, y: -8, duration: 0.4, delay: NOTICE_SECONDS, onComplete: () => item.remove() });
  }

  clear(): void {
    for (const child of [...this.element.children]) this.#dismiss(child);
  }

  dispose(): void {
    for (const unsubscribe of this.#unsubscribe) unsubscribe();
    this.clear();
    this.element.remove();
  }

  #dismiss(item: Element | null): void {
    if (item === null) return;
    gsap.killTweensOf(item);
    item.remove();
  }
}
