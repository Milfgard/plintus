// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import { backgroundPath, ENDING_BACKGROUNDS, endingPath } from '../data/art';
import { ENDINGS, type EndingId } from '../data/endings';
import type { FinaleRetry } from '../game/flow';
import { loadTextures } from '../render/assets';
import { Backdrop } from '../render/Backdrop';
import type { PointerTracker } from '../render/pointer';
import { button, el } from '../ui/dom';
import { isKeyOnFocusedButton, isProceedKey } from '../ui/input';
import { framedIllustration } from './illustration';
import type { Scene, SceneView } from './Scene';

export interface EndingSceneOptions {
  readonly ending: EndingId;
  readonly onTitle: () => void;
  /** Возврат к спору с Сократом (flow.ts, finaleRetry); null — кнопки нет. */
  readonly retry: FinaleRetry | null;
  readonly onRetry: () => void;
}

const RETRY_LABELS: Record<FinaleRetry, string> = {
  last_dispute: 'Вернуться к последнему спору',
  socrates_again: 'Попробовать диспут с Сократом ещё раз',
};

/**
 * Экран концовки: вертикальная панель `endings/<id>.png` в рамке (медленно «дышит» наездом),
 * рядом лист с названием и кнопками «На титул» и, если можно, возврата к спору с Сократом.
 * Пробел или Enter — первая кнопка. Композиция задана в логических пикселях 1920×1080
 * и масштабируется вместе с кадром, поэтому ничего не обрезается при любом размере окна.
 */
export class EndingScene implements Scene {
  readonly name = 'ending';
  readonly hud = false;
  readonly #options: EndingSceneOptions;
  #backdrop: Backdrop | null = null;
  #pointer: PointerTracker | null = null;
  #page: HTMLElement | null = null;
  #done = false;

  constructor(options: EndingSceneOptions) {
    this.#options = options;
  }

  async mount(view: SceneView): Promise<void> {
    const { ending, onTitle, retry, onRetry } = this.#options;
    const path = backgroundPath(ENDING_BACKGROUNDS[ending]);
    const textures = await loadTextures([path]);
    this.#backdrop = new Backdrop(textures[path], { parallax: 8, dim: 0.72 });
    view.stage.addChild(this.#backdrop.view);
    this.#pointer = view.pointer;

    const figure = await framedIllustration(endingPath(ending), 'ending-illustration');

    const actions = [
      ...(retry === null
        ? []
        : [button(RETRY_LABELS[retry], () => this.#select(onRetry), { className: 'button button--primary', attrs: { 'data-testid': 'ending-retry' } })]),
      button('На титул', () => this.#select(onTitle), {
        className: retry === null ? 'button button--primary' : 'button',
        attrs: { 'data-testid': 'ending-title' },
      }),
    ];
    this.#page = el('section', { className: 'illustrated', attrs: { 'data-ending': ending, 'data-testid': 'ending' } }, [
      figure,
      el('div', { className: 'illustrated-card ending-card paper framed' }, [
        el('p', { className: 'ending-kicker', text: 'Концовка' }),
        el('h1', { className: 'ending-heading', text: ENDINGS[ending].name }),
        el('div', { className: 'ending-actions' }, actions),
      ]),
    ]);
    view.root.append(this.#page);
  }

  start(): void {
    const page = this.#page;
    if (page === null) return;
    gsap.fromTo(page.children, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, stagger: 0.25, ease: 'power2.out' });
  }

  handleKey(event: KeyboardEvent): boolean {
    if (!isProceedKey(event) || isKeyOnFocusedButton(event)) return false;
    const { retry, onRetry, onTitle } = this.#options;
    this.#select(retry === null ? onTitle : onRetry);
    return true;
  }

  update(deltaSeconds: number): void {
    if (this.#pointer !== null) this.#backdrop?.update(this.#pointer, deltaSeconds);
  }

  dispose(): void {
    if (this.#page !== null) gsap.killTweensOf(this.#page.children);
  }

  #select(action: () => void): void {
    if (this.#done) return;
    this.#done = true;
    action();
  }
}
