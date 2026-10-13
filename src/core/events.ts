import type { PhilosopherId } from '../data/characters';
import type { EndingId } from '../data/endings';
import type { EvidenceId } from '../data/evidence';
import type { NoteId } from '../data/notes';
import type { SkillId } from '../data/skills';
import type { DisputeOutcome } from './state';

export type EventHandler<P> = (payload: P) => void;

/**
 * Типизированная шина событий. Тип события и форма его данных задаются картой `Events`,
 * поэтому подписка на несуществующее событие или неверные данные не скомпилируются.
 */
export class EventBus<Events extends object> {
  readonly #handlers: { [K in keyof Events]?: Set<EventHandler<Events[K]>> } = {};

  /** Подписка; возвращает функцию отписки. */
  on<K extends keyof Events>(type: K, handler: EventHandler<Events[K]>): () => void {
    let handlers = this.#handlers[type];
    if (handlers === undefined) {
      handlers = new Set<EventHandler<Events[K]>>();
      this.#handlers[type] = handlers;
    }
    handlers.add(handler);
    return () => {
      handlers.delete(handler);
    };
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const handlers = this.#handlers[type];
    if (handlers === undefined) return;
    for (const handler of [...handlers]) handler(payload);
  }
}

/** Разовые игровые события — то, на что интерфейс реагирует анимацией, звуком или экраном. */
export type GameEvents = {
  /** Игрок выбрал реплику (`evidence` = null) или предъявил улику. */
  'choice:made': { readonly evidence: EvidenceId | null };
  /** Убеждённость оппонента изменилась: новое значение и фактический сдвиг (после ограничения шкалы). */
  'conviction:changed': { readonly value: number; readonly delta: number };
  /** Самообладание жильца изменилось: новое значение и фактический сдвиг. */
  'composure:changed': { readonly value: number; readonly delta: number };
  /** Параметр изменился: фактический сдвиг (после ограничения 0–100, не ноль) и новое значение. */
  'skill:changed': { readonly skill: SkillId; readonly delta: number; readonly value: number };
  'evidence:given': { readonly evidence: EvidenceId };
  'evidence:taken': { readonly evidence: EvidenceId };
  'note:added': { readonly note: NoteId };
  'flag:set': { readonly flag: string };
  'dispute:started': { readonly opponent: PhilosopherId };
  'dispute:resolved': { readonly opponent: PhilosopherId; readonly outcome: DisputeOutcome };
  'dispute:ended': { readonly opponent: PhilosopherId; readonly outcome: DisputeOutcome | null };
  ending: { readonly ending: EndingId };
  /**
   * Тег `# sfx` (контракт, раздел 3). Сценарий его не использует: звуки интерфейса (src/audio)
   * играют по игровым событиям выше, поэтому у этого события подписчиков нет.
   */
  sfx: { readonly sound: string };
};

export type GameEventBus = EventBus<GameEvents>;
