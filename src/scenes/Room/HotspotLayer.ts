import type { GameState } from '../../core/state';
import { CHARACTERS } from '../../data/characters';
import { areaBounds, type Bounds, type Hotspot, type HotspotArea } from '../../data/rooms';
import { hotspotAction } from '../../game/access';
import { LOGICAL_WIDTH } from '../../render/PixiApp';
import { button, el, svg } from '../../ui/dom';
import { roachIcon } from '../../ui/roach';

export interface HotspotLayerOptions {
  readonly hotspots: readonly Hotspot[];
  /** Отладка `?hotspots`: области, id, узлы и координаты видны всегда. */
  readonly debug: boolean;
  /** `byKeyboard` — хотспот нажат с клавиатуры (был в фокусе): после осмотра фокус вернётся к нему. */
  readonly onSelect: (hotspot: Hotspot, byKeyboard: boolean) => void;
}

/** Подпись ставится под областью, если над ней мало места (верх кадра занят кнопками и уведомлениями). */
const LABEL_BELOW_TOP = 150;
/** Отладочная подпись у правого края кадра прижимается вправо, чтобы не уйти за кадр. */
const DEBUG_CAPTION_WIDTH = 360;
/** Отладочная подпись не выше этой строки кадра: над ней ряд кнопок HUD и название комнаты. */
const DEBUG_CAPTION_MIN_Y = 96;
/** Отступ отладочной подписи от угла области. */
const DEBUG_CAPTION_INSET = 6;

interface HotspotView {
  readonly hotspot: Hotspot;
  readonly root: HTMLElement;
  readonly hit: HTMLButtonElement;
  readonly badge: HTMLElement;
  readonly who: HTMLElement;
}

/** Контур области в координатах её описанного прямоугольника. */
function outline(area: HotspotArea, bounds: Bounds, className: string): SVGElement {
  if (area.kind === 'rect') return svg('rect', { x: 0, y: 0, width: bounds.width, height: bounds.height, rx: 6, class: className });
  const points = area.points.map(([x, y]) => `${x - bounds.x},${y - bounds.y}`).join(' ');
  return svg('polygon', { points, class: className });
}

/** Отладка: куда ведёт хотспот — узел осмотра и таракан с точкой отметки или выход на карту. */
function hotspotTarget(hotspot: Hotspot): string {
  if (hotspot.exit === true) return 'выход на карту';
  const dispute = hotspot.dispute;
  return `${hotspot.look}${dispute === null ? '' : ` / ${dispute.opponent} @ ${dispute.lair.x}, ${dispute.lair.y}`}`;
}

function describeArea(area: HotspotArea): string {
  if (area.kind === 'rect') return `rect ${area.x}, ${area.y}, ${area.width}×${area.height}`;
  return `polygon ${area.points.map(([x, y]) => `${x},${y}`).join(' ')}`;
}

/** Отладка: id, куда ведёт хотспот и его область; у верхнего края кадра — ниже ряда кнопок. */
function debugCaption(hotspot: Hotspot, bounds: Bounds): HTMLElement {
  const caption = el('span', { className: 'hotspot-debug' }, [
    el('b', { text: hotspot.id }),
    ` → ${hotspotTarget(hotspot)}`,
    el('br'),
    describeArea(hotspot.area),
  ]);
  caption.style.top = `${Math.max(DEBUG_CAPTION_INSET, DEBUG_CAPTION_MIN_Y - bounds.y)}px`;
  return caption;
}

/**
 * Хотспоты комнаты поверх фона (DOM в логических координатах кадра). Каждый — кнопка:
 * щелчок попадает только в саму область (прямоугольник или многоугольник), при наведении
 * и фокусе с клавиатуры область подсвечивается и появляется подпись. Где живёт таракан,
 * с которым можно спорить, стоит отметка; подпись называет его. У выхода на карту вторая
 * строка подписи говорит, куда он ведёт.
 */
export class HotspotLayer {
  readonly element: HTMLElement;
  readonly #views: readonly HotspotView[];
  readonly #debug: boolean;

  constructor(options: HotspotLayerOptions) {
    this.#debug = options.debug;
    // Порядок обхода клавишей Tab — слева направо, как читается кадр.
    const ordered = [...options.hotspots].sort((a, b) => areaBounds(a.area).x - areaBounds(b.area).x);
    this.#views = ordered.map((hotspot) => this.#build(hotspot, options));
    this.element = el(
      'div',
      { className: `hotspots${options.debug ? ' hotspots--debug' : ''}`, attrs: { 'data-testid': 'hotspots' } },
      this.#views.map((view) => view.root),
    );
  }

  /** Подписи и отметки по состоянию: с кем здесь можно спорить сейчас. Выход от состояния не зависит. */
  update(state: GameState): void {
    for (const view of this.#views) {
      if (view.hotspot.exit === true) continue;
      const action = hotspotAction(view.hotspot, state);
      const opponent = action.kind === 'dispute' ? CHARACTERS[action.opponent].name : null;
      view.root.classList.toggle('hotspot--dispute', opponent !== null);
      view.root.dataset['action'] = action.kind;
      view.badge.hidden = opponent === null && !(this.#debug && view.hotspot.dispute !== null);
      view.badge.classList.toggle('hotspot-badge--idle', opponent === null);
      view.who.hidden = opponent === null;
      view.who.textContent = opponent === null ? '' : `${opponent} — спор`;
      view.hit.setAttribute('aria-label', opponent === null ? view.hotspot.name : `${view.hotspot.name}: ${opponent}, спор`);
    }
  }

  /** Пока идёт осмотр, хотспоты не нажимаются и не ловят фокус. */
  setEnabled(enabled: boolean): void {
    this.element.inert = !enabled;
    this.element.classList.toggle('hotspots--busy', !enabled);
  }

  /** Вернуть фокус на хотспот (после осмотра, начатого с клавиатуры). */
  focus(hotspot: Hotspot): void {
    this.#views.find((view) => view.hotspot === hotspot)?.hit.focus();
  }

  #build(hotspot: Hotspot, options: HotspotLayerOptions): HotspotView {
    const bounds = areaBounds(hotspot.area);
    const shape = svg(
      'svg',
      {
        class: 'hotspot-shape',
        width: bounds.width,
        height: bounds.height,
        viewBox: `0 0 ${bounds.width} ${bounds.height}`,
        'aria-hidden': 'true',
      },
      [
        outline(hotspot.area, bounds, 'hotspot-target'),
        outline(hotspot.area, bounds, 'hotspot-edge hotspot-edge--dark'),
        outline(hotspot.area, bounds, 'hotspot-edge hotspot-edge--light'),
      ],
    );
    // Щелчок мышью фокус не оставляет (ui/dom.ts), поэтому кнопка в фокусе — это нажатие с клавиатуры.
    const hit = button([shape], () => options.onSelect(hotspot, document.activeElement === hit), {
      className: 'hotspot-hit',
      attrs: { 'data-testid': `hotspot-${hotspot.id}` },
    });
    const badge = el('span', { className: 'hotspot-badge', attrs: { 'aria-hidden': 'true' } }, [roachIcon('hotspot-badge-icon')]);
    badge.hidden = true;
    const lair = hotspot.exit === true ? undefined : hotspot.dispute?.lair;
    if (lair !== undefined) {
      badge.style.left = `${lair.x - bounds.x}px`;
      badge.style.top = `${lair.y - bounds.y}px`;
    }
    const who = el('span', { className: 'hotspot-who' });
    const label = el('span', { className: 'hotspot-label', attrs: { 'aria-hidden': 'true' } }, [
      el('span', { className: 'hotspot-name', text: hotspot.name }),
      who,
    ]);
    const debug = options.debug ? [debugCaption(hotspot, bounds)] : [];
    const classes = [
      'hotspot',
      hotspot.exit === true ? 'hotspot--exit' : '',
      bounds.y < LABEL_BELOW_TOP ? 'hotspot--label-below' : '',
      bounds.x + bounds.width > LOGICAL_WIDTH - DEBUG_CAPTION_WIDTH ? 'hotspot--near-right' : '',
    ];
    const root = el(
      'div',
      { className: classes.filter((name) => name !== '').join(' '), attrs: { 'data-hotspot': hotspot.id } },
      [hit, badge, label, ...debug],
    );
    if (hotspot.exit === true) {
      // Выход от состояния игры не зависит: подпись и действие ставятся один раз (update его пропускает).
      who.textContent = hotspot.caption;
      root.dataset['action'] = 'exit';
      hit.setAttribute('aria-label', `${hotspot.name}: ${hotspot.caption.toLowerCase()}`);
    }
    root.style.left = `${bounds.x}px`;
    root.style.top = `${bounds.y}px`;
    root.style.width = `${bounds.width}px`;
    root.style.height = `${bounds.height}px`;
    return { hotspot, root, hit, badge, who };
  }
}
