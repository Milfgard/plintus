import type { Container } from 'pixi.js';
import type { PointerTracker } from '../render/pointer';

/** Слои, которые менеджер выдаёт сцене. */
export interface SceneView {
  /** Pixi-слой сцены; менеджер удаляет его вместе с содержимым при смене сцены. */
  readonly stage: Container;
  /** DOM-слой сцены в логических координатах 1920×1080, под постоянными кнопками и панелями. */
  readonly root: HTMLElement;
  /** Указатель над кадром (−1…1) для параллакса. */
  readonly pointer: PointerTracker;
}

/**
 * Сцена игры. Жизненный цикл: `mount` (занавес закрыт: построение, загрузка ресурсов) →
 * `start` (занавес открыт: анимации, сюжет, ввод) → `dispose` (снятие подписок и твинов).
 * Слои сцены создаёт и удаляет SceneManager.
 */
export interface Scene {
  /** Имя сцены: атрибут `data-scene` кадра — для тестов и отладки. */
  readonly name: string;
  /** Показывать постоянный ряд: кнопки «Улики», «Блокнот» и навыки. */
  readonly hud: boolean;
  mount(view: SceneView): Promise<void>;
  start(): void;
  /** Клавиша, пока сцена активна и поверх неё нет панели; true — обработана. */
  handleKey(event: KeyboardEvent): boolean;
  /** Кадр анимации: прошедшее время в секундах. */
  update?(deltaSeconds: number): void;
  dispose(): void;
}
