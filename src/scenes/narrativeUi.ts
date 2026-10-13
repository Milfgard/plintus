import type { GameStore } from '../core/state';
import type { SceneDriver } from '../narrative/SceneDriver';
import { ChoiceList } from '../ui/ChoiceList';
import { DialogBox, type DialogLayout } from '../ui/DialogBox';
import { el } from '../ui/dom';
import type { Hud } from '../ui/Hud';
import { NarrativePlayer } from './NarrativePlayer';

export interface NarrativeUiOptions {
  readonly layout: DialogLayout;
  readonly driver: SceneDriver;
  readonly store: GameStore;
  readonly hud: Hud;
  readonly onFinish: () => void;
  readonly onError: (error: unknown) => void;
}

export interface NarrativeUi {
  readonly dialog: DialogBox;
  readonly choices: ChoiceList;
  readonly player: NarrativePlayer;
  dispose(): void;
}

/**
 * Окно диалога, список реплик и проигрыватель сюжета в DOM-слое сцены.
 * Щелчок в любом месте кадра, кроме кнопок и реплик, — «дальше».
 * «Предъявить улику» открывает панель улик в режиме выбора.
 */
export function createNarrativeUi(root: HTMLElement, options: NarrativeUiOptions): NarrativeUi {
  const dialog = new DialogBox({ layout: options.layout });
  let player: NarrativePlayer | null = null;
  const choices = new ChoiceList({
    layout: options.layout,
    onChoose: (index) => player?.choose(index),
    onPresent: () => options.hud.openPresent((evidence) => player?.present(evidence)),
  });
  player = new NarrativePlayer({
    driver: options.driver,
    store: options.store,
    dialog,
    choices,
    onFinish: options.onFinish,
    onError: options.onError,
  });
  const narrative = player;

  const onClick = (event: MouseEvent): void => {
    const target = event.target;
    if (target instanceof Element && target.closest('button, .choices') !== null) return;
    narrative.proceed();
  };
  root.addEventListener('click', onClick);
  // Колонка снизу: реплики стоят над окном диалога при любой высоте текста.
  const column = el('div', { className: `narrative narrative--${options.layout}` }, [choices.element, dialog.element]);
  root.append(column);

  return {
    dialog,
    choices,
    player: narrative,
    dispose() {
      narrative.stop();
      root.removeEventListener('click', onClick);
      dialog.dispose();
      choices.hide();
      column.remove();
    },
  };
}
