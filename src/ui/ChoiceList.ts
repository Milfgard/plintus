// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import { itemPath } from '../data/art';
import type { EvidenceId } from '../data/evidence';
import type { SkillId } from '../data/skills';
import type { ChoiceView } from '../narrative/InkRunner';
import { artUrl } from '../render/assets';
import type { DialogLayout } from './DialogBox';
import { button, el } from './dom';
import { buildChoiceItems, choiceForHotkey, type ChoiceItem } from './model/choices';

export interface ChoiceListOptions {
  readonly layout: DialogLayout;
  /** Выбрана реплика: индекс выбора inkjs. */
  readonly onChoose: (index: number) => void;
  /** Нажата «Предъявить улику». */
  readonly onPresent: () => void;
}

/** Значок «Предъявить улику» — выписка из домовой книги: первая улика жильца и главный его документ. */
const PRESENT_ICON: EvidenceId = 'house_register';

/**
 * Реплики игрока списком над окном диалога, в порядке, перемешанном сидом игры (model/choices.ts).
 * Реплики с требованием навыка помечены «[Логика 40]»; недоступные — серые и не нажимаются.
 * Выбор мышью или клавишами 1–9 — по номерам в порядке показа.
 * Кнопка «Предъявить улику» видна только в точке выбора с репликами предъявления, в диспуте
 * и вне его; во вложенных точках диспута (реплики-продолжения) её нет (решает SceneDriver).
 */
export class ChoiceList {
  readonly element: HTMLElement;
  readonly #list: HTMLOListElement;
  readonly #present: HTMLButtonElement;
  readonly #options: ChoiceListOptions;
  #items: readonly ChoiceItem[] = [];

  constructor(options: ChoiceListOptions) {
    this.#options = options;
    this.#list = el('ol', { className: 'choice-list' });
    this.#present = button(
      [el('img', { className: 'present-icon', attrs: { src: artUrl(itemPath(PRESENT_ICON)), alt: '' } }), 'Предъявить улику'],
      () => options.onPresent(),
      { className: 'present-button', attrs: { 'data-testid': 'present' } },
    );
    this.element = el('div', { className: `choices choices--${options.layout}`, attrs: { 'data-testid': 'choices' } }, [
      this.#list,
      this.#present,
    ]);
    this.element.hidden = true;
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  /** `shuffleSeed` — сид порядка реплик текущей игры (GameState.shuffleSeed). */
  show(choices: readonly ChoiceView[], canPresent: boolean, skillValue: (skill: SkillId) => number, shuffleSeed: number): void {
    this.#items = buildChoiceItems(choices, skillValue, shuffleSeed);
    this.#list.replaceChildren(...this.#items.map((item) => el('li', {}, [this.#renderItem(item)])));
    this.#present.hidden = !canPresent;
    this.element.hidden = false;
    const rows = [...this.#list.children, ...(canPresent ? [this.#present] : [])];
    gsap.fromTo(rows, { x: -24, opacity: 0 }, { x: 0, opacity: 1, duration: 0.28, stagger: 0.05, ease: 'power2.out' });
  }

  hide(): void {
    gsap.killTweensOf(this.element.querySelectorAll('li, .present-button'));
    this.element.hidden = true;
    this.#items = [];
    this.#list.replaceChildren();
  }

  /** Клавиши 1–9; true — реплика выбрана. */
  handleKey(event: KeyboardEvent): boolean {
    if (!this.visible || event.repeat) return false;
    const item = choiceForHotkey(this.#items, event.key);
    if (item === null) return false;
    this.#options.onChoose(item.index);
    return true;
  }

  #renderItem(item: ChoiceItem): HTMLButtonElement {
    const checks = item.requirements.map((req) =>
      el('span', { className: `choice-check skill--${req.skill}${req.met ? '' : ' choice-check--unmet'}`, text: req.label }),
    );
    const element = button(
      [
        el('span', { className: 'choice-key', text: item.hotkey ?? '·', attrs: { 'aria-hidden': 'true' } }),
        el('span', { className: 'choice-body' }, [...checks, checks.length > 0 ? ' ' : '', item.text]),
      ],
      () => this.#options.onChoose(item.index),
      {
        className: `choice${item.enabled ? '' : ' choice--locked'}`,
        disabled: !item.enabled,
        attrs: item.hotkey === null ? {} : { 'data-hotkey': item.hotkey },
      },
    );
    if (!item.enabled) element.title = 'Навык ниже порога';
    return element;
  }
}
