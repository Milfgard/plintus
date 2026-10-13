import type { GameStore } from '../core/state';
import type { EvidenceId } from '../data/evidence';
import type { SceneDriver, SceneStep } from '../narrative/SceneDriver';
import type { ChoiceList } from '../ui/ChoiceList';
import type { DialogBox } from '../ui/DialogBox';
import { isProceedKey } from '../ui/input';

export interface NarrativePlayerOptions {
  readonly driver: SceneDriver;
  readonly store: GameStore;
  readonly dialog: DialogBox;
  readonly choices: ChoiceList;
  /** Сцена дошла до `-> DONE`. */
  readonly onFinish: () => void;
  /** Исключение исполнения сюжета (ошибка inkjs): сцену дальше играть нельзя. */
  readonly onError: (error: unknown) => void;
}

/**
 * Проигрывание узла Ink через SceneDriver: строка — в окно диалога с печатью,
 * точка выбора — списком реплик, конец сцены — `onFinish`. Общий для сцен с диспутом и без.
 * «Дальше» сначала допечатывает строку, затем переходит к следующей. После выбора реплики
 * или предъявления улики сразу идёт ответ сюжета: выбранный текст отдельной строкой не повторяется.
 */
export class NarrativePlayer {
  readonly #options: NarrativePlayerOptions;
  #step: SceneStep = { kind: 'done' };
  #active = false;

  constructor(options: NarrativePlayerOptions) {
    this.#options = options;
  }

  /** Начать: `start` — вход в узел или восстановленный шаг. */
  begin(start: () => SceneStep): void {
    this.#active = true;
    this.#act(start);
  }

  /** Пробел, Enter или щелчок: допечатать строку или перейти дальше. true — что-то произошло. */
  proceed(): boolean {
    if (!this.#active) return false;
    const { dialog, driver } = this.#options;
    if (dialog.typing) {
      dialog.complete();
      return true;
    }
    if (this.#step.kind !== 'line') return false;
    this.#act(() => driver.advance());
    return true;
  }

  /** Выбор обычной реплики: сразу ответ сюжета. */
  choose(index: number): void {
    if (!this.#active || this.#step.kind !== 'choices') return;
    if (!this.#step.choices.some((candidate) => candidate.index === index)) return;
    const { driver } = this.#options;
    this.#act(() => driver.choose(index));
  }

  present(evidence: EvidenceId): void {
    if (!this.#active || this.#step.kind !== 'choices' || !this.#step.canPresent) return;
    const { driver } = this.#options;
    this.#act(() => driver.present(evidence));
  }

  handleKey(event: KeyboardEvent): boolean {
    if (isProceedKey(event)) return this.proceed();
    if (this.#active && this.#step.kind === 'choices') return this.#options.choices.handleKey(event);
    return false;
  }

  /** Остановить приём ввода (сцена снимается). */
  stop(): void {
    this.#active = false;
  }

  #act(action: () => SceneStep): void {
    let step: SceneStep;
    try {
      step = action();
    } catch (error) {
      this.#active = false;
      this.#options.onError(error);
      return;
    }
    this.#show(step);
  }

  #show(step: SceneStep): void {
    const { dialog, choices, store } = this.#options;
    this.#step = step;
    switch (step.kind) {
      case 'line':
        choices.hide();
        dialog.show(step.line);
        dialog.setAwaitingProceed(true);
        break;
      case 'choices':
        dialog.complete();
        dialog.setAwaitingProceed(false);
        choices.show(step.choices, step.canPresent, (skill) => store.skillValue(skill), store.state.shuffleSeed);
        break;
      case 'done':
        choices.hide();
        dialog.setAwaitingProceed(false);
        this.#active = false;
        this.#options.onFinish();
        break;
    }
  }
}
