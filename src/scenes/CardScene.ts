// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import { backgroundPath, type BackgroundId, type IllustrationPath } from '../data/art';
import { loadTextures } from '../render/assets';
import { Backdrop } from '../render/Backdrop';
import type { PointerTracker } from '../render/pointer';
import { button, el } from '../ui/dom';
import { isKeyOnFocusedButton, isProceedKey } from '../ui/input';
import { framedIllustration } from './illustration';
import type { Scene, SceneView } from './Scene';

export interface CardAction {
  readonly label: string;
  /** Для тестов: `data-testid` кнопки. */
  readonly testId: string;
  readonly onSelect: () => void;
}

export interface CardParagraph {
  readonly text: string;
  /** Для тестов: `data-testid` абзаца. */
  readonly testId?: string;
}

export interface CardSceneOptions {
  /** Имя сцены для `data-scene`: `defeat`, `error`. */
  readonly name: string;
  readonly background: BackgroundId;
  /** Иллюстрация слева от листа, как у концовок; null — лист по центру. */
  readonly illustration: IllustrationPath | null;
  /** Мелкая строка над заголовком. */
  readonly kicker: string | null;
  readonly heading: string;
  readonly paragraphs: readonly CardParagraph[];
  /** Кнопки; первая — главная, её нажимают пробел и Enter. */
  readonly actions: readonly [CardAction, ...CardAction[]];
}

/**
 * Экран-страница поверх затемнённого фона: поражение (с иллюстрацией в рамке, как у концовок),
 * сбой сюжета. Кнопки действий; пробел или Enter нажимают первую. Выбор срабатывает один раз.
 */
export class CardScene implements Scene {
  readonly name: string;
  readonly hud = false;
  readonly #options: CardSceneOptions;
  #backdrop: Backdrop | null = null;
  #pointer: PointerTracker | null = null;
  /** Лист или, с иллюстрацией, разворот «картинка + лист»: его части появляются по очереди. */
  #page: HTMLElement | null = null;
  #done = false;

  constructor(options: CardSceneOptions) {
    this.#options = options;
    this.name = options.name;
  }

  async mount(view: SceneView): Promise<void> {
    const options = this.#options;
    const path = backgroundPath(options.background);
    const textures = await loadTextures([path]);
    this.#backdrop = new Backdrop(textures[path], { parallax: 10, dim: 0.5 });
    view.stage.addChild(this.#backdrop.view);
    this.#pointer = view.pointer;

    const card = el('section', { className: `card paper framed card--${options.name}` }, [
      ...(options.kicker === null ? [] : [el('p', { className: 'card-kicker', text: options.kicker })]),
      el('h1', { className: 'card-heading', text: options.heading }),
      ...options.paragraphs.map(({ text, testId }) =>
        el('p', { className: 'card-text', text, attrs: testId === undefined ? {} : { 'data-testid': testId } }),
      ),
      el(
        'div',
        { className: 'card-actions' },
        options.actions.map((action, index) =>
          button(action.label, () => this.#select(action), {
            className: index === 0 ? 'button button--primary' : 'button',
            attrs: { 'data-testid': action.testId },
          }),
        ),
      ),
    ]);
    if (options.illustration === null) {
      this.#page = el('div', { className: 'card-page' }, [card]);
    } else {
      card.classList.add('illustrated-card');
      const figure = await framedIllustration(options.illustration, 'card-illustration');
      this.#page = el('div', { className: 'card-page illustrated' }, [figure, card]);
    }
    view.root.append(this.#page);
  }

  start(): void {
    const page = this.#page;
    if (page === null) return;
    gsap.fromTo(page.children, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, stagger: 0.2, ease: 'power2.out' });
  }

  handleKey(event: KeyboardEvent): boolean {
    if (!isProceedKey(event) || isKeyOnFocusedButton(event)) return false;
    this.#select(this.#options.actions[0]);
    return true;
  }

  update(deltaSeconds: number): void {
    if (this.#pointer !== null) this.#backdrop?.update(this.#pointer, deltaSeconds);
  }

  dispose(): void {
    if (this.#page !== null) gsap.killTweensOf(this.#page.children);
  }

  #select(action: CardAction): void {
    if (this.#done) return;
    this.#done = true;
    action.onSelect();
  }
}
