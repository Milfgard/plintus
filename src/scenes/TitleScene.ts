// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import { backgroundPath } from '../data/art';
import { loadTextures } from '../render/assets';
import { Backdrop } from '../render/Backdrop';
import type { PointerTracker } from '../render/pointer';
import { button, el } from '../ui/dom';
import { isKeyOnFocusedButton, isProceedKey } from '../ui/input';
import type { Scene, SceneView } from './Scene';

export interface TitleSceneOptions {
  /** Есть сохранение: показать «Продолжить». */
  readonly canContinue: boolean;
  /** Сообщение под кнопками (например, о повреждённом сохранении). */
  readonly notice: string | null;
  readonly onContinue: () => void;
  readonly onNewGame: () => void;
}

/** Титул: дверь квартиры, название на книжной обложке, «Продолжить» и «Новая игра». */
export class TitleScene implements Scene {
  readonly name = 'title';
  readonly hud = false;
  readonly #options: TitleSceneOptions;
  #backdrop: Backdrop | null = null;
  #pointer: PointerTracker | null = null;
  #cover: HTMLElement | null = null;
  #chosen = false;

  constructor(options: TitleSceneOptions) {
    this.#options = options;
  }

  async mount(view: SceneView): Promise<void> {
    const path = backgroundPath('title');
    const textures = await loadTextures([path]);
    this.#backdrop = new Backdrop(textures[path], { parallax: 18 });
    view.stage.addChild(this.#backdrop.view);
    this.#pointer = view.pointer;

    const { canContinue, notice } = this.#options;
    const actions = [
      ...(canContinue
        ? [button('Продолжить', () => this.#choose(this.#options.onContinue), { className: 'button button--primary', attrs: { 'data-testid': 'continue' } })]
        : []),
      button('Новая игра', () => this.#choose(this.#options.onNewGame), {
        className: canContinue ? 'button' : 'button button--primary',
        attrs: { 'data-testid': 'new-game' },
      }),
    ];
    this.#cover = el('section', { className: 'title-cover paper framed' }, [
      el('p', { className: 'title-kicker', text: 'диспут-новелла' }),
      el('h1', { className: 'title-heading' }, [
        el('span', { className: 'title-line', text: 'Критика' }),
        el('span', { className: 'title-line', text: 'чистого' }),
        el('span', { className: 'title-line title-line--accent', text: 'плинтуса' }),
      ]),
      el('div', { className: 'title-actions' }, actions),
      ...(notice === null ? [] : [el('p', { className: 'title-notice', text: notice })]),
      el('p', { className: 'title-credit', text: 'Основано на событиях игры Любы Старцевой', attrs: { 'data-testid': 'title-credit' } }),
    ]);
    view.root.append(this.#cover);
  }

  start(): void {
    if (this.#cover !== null) {
      gsap.fromTo(this.#cover, { x: -40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.7, ease: 'power2.out' });
    }
  }

  /** Пробел или Enter — первая кнопка («Продолжить», если есть сохранение), если в фокусе нет другой. */
  handleKey(event: KeyboardEvent): boolean {
    if (!isProceedKey(event) || isKeyOnFocusedButton(event)) return false;
    const { canContinue, onContinue, onNewGame } = this.#options;
    this.#choose(canContinue ? onContinue : onNewGame);
    return true;
  }

  update(deltaSeconds: number): void {
    if (this.#pointer !== null) this.#backdrop?.update(this.#pointer, deltaSeconds);
  }

  dispose(): void {
    if (this.#cover !== null) gsap.killTweensOf(this.#cover);
  }

  /** Выбор срабатывает один раз: повторный щелчок во время затухания не начинает игру дважды. */
  #choose(action: () => void): void {
    if (this.#chosen) return;
    this.#chosen = true;
    action();
  }
}
