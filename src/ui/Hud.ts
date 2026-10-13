import type { SoundSwitch } from '../audio/SoundBoard';
import type { GameEventBus } from '../core/events';
import type { GameStore } from '../core/state';
import type { EvidenceId } from '../data/evidence';
import { button, el, svg } from './dom';
import { HudSkills } from './HudSkills';
import type { InputRouter } from './input';
import { Modal } from './Modal';
import { NotificationTray } from './NotificationTray';
import { inventoryPanel, notebookPanel } from './panels';

type PanelId = 'inventory' | 'notebook';

export interface HudDeps {
  /** DOM-слой интерфейса 1920×1080. */
  readonly host: HTMLElement;
  readonly store: GameStore;
  readonly events: GameEventBus;
  readonly input: InputRouter;
  readonly sound: SoundSwitch;
}

/** Значок динамика: волны видны, пока звук включён, перечёркнут — когда выключен. */
function speakerIcon(): SVGSVGElement {
  return svg('svg', { class: 'hud-sound-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [
    svg('path', { class: 'hud-sound-body', d: 'M3 9h4l5-4v14l-5-4H3z' }),
    svg('path', { class: 'hud-sound-waves', d: 'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13' }),
    svg('path', { class: 'hud-sound-off', d: 'M15 9l6 6M21 9l-6 6' }),
  ]);
}

/**
 * Игровой слой поверх сцены: постоянный ряд в углу — кнопка «Улики», навыки (HudSkills: значения
 * видны всегда, без панели), кнопка «Блокнот» — панели кнопок и уведомления. Кнопка помечается точкой,
 * когда в её панели появилось новое (улика, запись), и точка гаснет при открытии. Сцены, которым
 * нужен слой, включают его через `setVisible`; при выключении закрываются панели и гаснут уведомления.
 * Предъявление улики в диспуте открывает ту же панель улик в режиме выбора (`openPresent`).
 * Кнопка «Звук» стоит в том же ряду и видна всегда, в том числе на титуле и концовках.
 */
export class Hud {
  readonly element: HTMLElement;
  readonly #modal: Modal;
  readonly #notices: NotificationTray;
  readonly #store: GameStore;
  readonly #buttons: Record<PanelId, HTMLButtonElement>;
  readonly #skills: HudSkills;
  readonly #panels: HTMLElement;
  readonly #unsubscribe: (() => void)[];

  constructor(deps: HudDeps) {
    this.#store = deps.store;
    this.#buttons = {
      inventory: this.#cornerButton('Улики', 'inventory', () => this.openInventory()),
      notebook: this.#cornerButton('Блокнот', 'notebook', () => this.openNotebook()),
    };
    this.#skills = new HudSkills(deps.store, deps.events);
    this.#panels = el('div', { className: 'hud-panels' }, [
      this.#buttons.inventory,
      this.#skills.element,
      this.#buttons.notebook,
    ]);
    this.#panels.hidden = true;
    const soundLabel = el('span', { className: 'hud-sound-label' });
    const soundButton = button([speakerIcon(), soundLabel], () => deps.sound.setEnabled(!deps.sound.enabled), {
      className: 'hud-button hud-button--sound',
      attrs: { 'data-testid': 'hud-sound' },
    });
    const showSound = (enabled: boolean): void => {
      soundLabel.textContent = enabled ? 'Звук вкл' : 'Звук выкл';
      soundButton.setAttribute('aria-pressed', String(enabled));
      soundButton.classList.toggle('hud-button--muted', !enabled);
    };
    showSound(deps.sound.enabled);
    this.element = el('nav', { className: 'hud', attrs: { 'aria-label': 'Улики, навыки, блокнот, звук' } }, [
      this.#panels,
      soundButton,
    ]);
    deps.host.append(this.element);
    this.#notices = new NotificationTray(deps.host, deps.events);
    this.#modal = new Modal(deps.host, deps.input);
    this.#unsubscribe = [
      deps.sound.subscribe(showSound),
      deps.events.on('evidence:given', () => this.#mark('inventory')),
      deps.events.on('note:added', () => this.#mark('notebook')),
    ];
  }

  /** Кнопки панелей и навыки; кнопка звука видна всегда. */
  setVisible(visible: boolean): void {
    this.#panels.hidden = !visible;
    if (visible) return;
    this.#modal.close();
    this.#notices.clear();
  }

  /** Новая игра или загрузка: погасить уведомления, отметки о новом и подсветку навыков. */
  reset(): void {
    this.#modal.close();
    this.#notices.clear();
    this.#skills.reset();
    for (const button of Object.values(this.#buttons)) button.classList.remove('hud-button--fresh');
  }

  openInventory(): void {
    this.#open('inventory', inventoryPanel(this.#store.state, { kind: 'view' }));
  }

  /** Панель улик в режиме предъявления: выбранная улика передаётся в `onPresent`, панель закрывается. */
  openPresent(onPresent: (evidence: EvidenceId) => void): void {
    this.#open(
      'inventory',
      inventoryPanel(this.#store.state, {
        kind: 'present',
        onPresent: (evidence) => {
          this.#modal.close();
          onPresent(evidence);
        },
      }),
    );
  }

  openNotebook(): void {
    this.#open('notebook', notebookPanel(this.#store.state));
  }

  dispose(): void {
    for (const unsubscribe of this.#unsubscribe) unsubscribe();
    this.#skills.dispose();
    this.#modal.close();
    this.#modal.element.remove();
    this.#notices.dispose();
    this.element.remove();
  }

  #open(panel: PanelId, content: Parameters<Modal['open']>[0]): void {
    this.#buttons[panel].classList.remove('hud-button--fresh');
    this.#modal.open(content);
  }

  #mark(panel: PanelId): void {
    this.#buttons[panel].classList.add('hud-button--fresh');
  }

  #cornerButton(label: string, panel: PanelId, onClick: () => void): HTMLButtonElement {
    return button([label, el('span', { className: 'hud-dot', attrs: { 'aria-hidden': 'true' } })], onClick, {
      className: `hud-button hud-button--${panel}`,
      attrs: { 'data-testid': `hud-${panel}` },
    });
  }
}
