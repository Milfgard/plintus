import type { GameState } from '../core/state';
import { itemPath } from '../data/art';
import { EVIDENCE, EVIDENCE_IDS, type EvidenceId } from '../data/evidence';
import { noteInfo } from '../data/notes';
import { artUrl } from '../render/assets';
import { button, el } from './dom';
import type { ModalContent } from './Modal';

/**
 * Содержимое панелей «Улики» и «Блокнот». Каждая функция строит лист
 * по снимку состояния; открывает и закрывает их Hud через Modal.
 */

export type InventoryMode =
  | { readonly kind: 'view' }
  /** Предъявление в диспуте: выбранная улика уходит в SceneDriver.present. */
  | { readonly kind: 'present'; readonly onPresent: (evidence: EvidenceId) => void };

/**
 * Улики: «карманы» на все улики справочника — найденные с иконкой и номером клавиши,
 * пустые обведены штрихом; справа название и описание выбранной. В режиме предъявления
 * под описанием кнопка «Предъявить» (или Enter).
 */
export function inventoryPanel(state: GameState, mode: InventoryMode): ModalContent {
  const inventory = state.inventory;
  const presenting = mode.kind === 'present';
  let selected: EvidenceId | null = null;
  const detail = el('div', { className: 'inventory-detail' });

  const present = (): void => {
    if (mode.kind === 'present' && selected !== null) mode.onPresent(selected);
  };

  const tiles = inventory.map((id, position) =>
    button(
      [
        el('span', { className: 'inventory-key', text: position < 9 ? String(position + 1) : '', attrs: { 'aria-hidden': 'true' } }),
        el('img', { className: 'inventory-icon', attrs: { src: artUrl(itemPath(id)), alt: '' } }),
      ],
      () => select(id),
      { className: 'inventory-tile', attrs: { 'data-evidence': id, 'aria-label': EVIDENCE[id].name, title: EVIDENCE[id].name } },
    ),
  );
  const emptySlots = Array.from({ length: Math.max(0, EVIDENCE_IDS.length - inventory.length) }, () =>
    el('span', { className: 'inventory-slot', attrs: { 'aria-hidden': 'true' } }),
  );

  function select(id: EvidenceId): void {
    selected = id;
    tiles.forEach((tile) => tile.classList.toggle('inventory-tile--selected', tile.dataset['evidence'] === id));
    const info = EVIDENCE[id];
    detail.replaceChildren(
      el('img', { className: 'inventory-detail-icon', attrs: { src: artUrl(itemPath(id)), alt: '' } }),
      el('h3', { className: 'inventory-detail-name', text: info.name }),
      el('p', { className: 'inventory-detail-text', text: info.description }),
      ...(presenting
        ? [button('Предъявить', present, { className: 'button button--primary', attrs: { 'data-testid': 'present-confirm' } })]
        : []),
    );
  }

  const first = inventory[0];
  if (first === undefined) {
    detail.append(el('p', { className: 'panel-empty', text: presenting ? 'Предъявить нечего: карманы пусты.' : 'Карманы пусты.' }));
  } else {
    select(first);
  }

  return {
    title: presenting ? 'Что предъявить?' : 'Улики',
    className: 'panel--inventory',
    body: el('div', { className: 'inventory' }, [el('div', { className: 'inventory-grid' }, [...tiles, ...emptySlots]), detail]),
    onKey: (event) => {
      const index = Number.parseInt(event.key, 10);
      const id = Number.isInteger(index) && index >= 1 ? inventory[index - 1] : undefined;
      if (id !== undefined) {
        select(id);
        return true;
      }
      if (event.key === 'Enter' && !event.repeat && presenting) {
        present();
        return true;
      }
      return false;
    },
  };
}

export function notebookPanel(state: GameState): ModalContent {
  const entries = [...state.notebook].reverse().map((id) => {
    const info = noteInfo(id);
    return el('li', { className: 'note' }, [
      el('h3', { className: 'note-title', text: info.title }),
      el('p', { className: 'note-text', text: info.text }),
    ]);
  });
  return {
    title: 'Блокнот',
    className: 'panel--notebook',
    body:
      entries.length === 0
        ? el('p', { className: 'panel-empty', text: 'Записей пока нет.' })
        : el('ol', { className: 'note-list' }, entries),
  };
}
