// Copyright (C) 2026 Sergei Abdulmanov.
// GPLv3 with the GSAP linking exception; see LICENSE-NOTICE.md.
import { gsap } from 'gsap';
import type { GameState } from '../../core/state';
import { backgroundPath } from '../../data/art';
import { DEFEATS_LIMIT } from '../../data/balance';
import { CHARACTERS, PHILOSOPHERS, PHILOSOPHERS_BY_ROOM, ROOM_PHILOSOPHERS } from '../../data/characters';
import { APARTMENT_ROOM_IDS, disputeRoom, ROOMS, type ApartmentRoomId } from '../../data/rooms';
import { departures, residentStatus, roomAccess, type RoomAccess } from '../../game/access';
import { loadTextures } from '../../render/assets';
import { Backdrop } from '../../render/Backdrop';
import type { PointerTracker } from '../../render/pointer';
import { button, el } from '../../ui/dom';
import { pluralRu } from '../../ui/model/plural';
import { roachIcon } from '../../ui/roach';
import type { Scene, SceneView } from '../Scene';
import { drawFloorPlan, PLAN_HEIGHT, PLAN_ROOMS, PLAN_WIDTH, type PlanResident } from './floorPlan';

export interface ApartmentMapSceneOptions {
  /** Снимок состояния: доступ к комнатам, кто из тараканов на месте, сколько выпито чашек чая. */
  readonly state: GameState;
  readonly onEnter: (room: ApartmentRoomId) => void;
}

/** Почему комната заперта — подпись прямо на плане. */
function lockReason(access: Extract<RoomAccess, { open: false }>): string {
  const { needed, gone } = access;
  return `Откроется, когда уйдут ${needed} ${pluralRu(needed, 'философ', 'философа', 'философов')}. Ушло: ${gone} из ${needed}.`;
}

/**
 * Карта квартиры: поэтажный план на листе (как план БТИ из техпаспорта) и легенда — кто прописан
 * и сколько чашек чая (поражений) уже выпито. Комнаты — кнопки поверх чертежа; запертая видна,
 * но не нажимается, на ней написано почему. На плане отмечены тараканы: кто на месте, кто убыл.
 * Комнату выбирают щелчком или её номером.
 */
export class ApartmentMapScene implements Scene {
  readonly name = 'map';
  readonly hud = true;
  readonly #options: ApartmentMapSceneOptions;
  #backdrop: Backdrop | null = null;
  #pointer: PointerTracker | null = null;
  #sheet: HTMLElement | null = null;
  #chosen = false;

  constructor(options: ApartmentMapSceneOptions) {
    this.#options = options;
  }

  async mount(view: SceneView): Promise<void> {
    const path = backgroundPath('title');
    const textures = await loadTextures([path]);
    this.#backdrop = new Backdrop(textures[path], { parallax: 8, dim: 0.78 });
    view.stage.addChild(this.#backdrop.view);
    this.#pointer = view.pointer;

    const { state } = this.#options;
    // По комнатам: легенда идёт как план — кухня, ванная, комната, затем щель за плинтусом.
    const residents: PlanResident[] = PHILOSOPHERS_BY_ROOM.map((id) => ({
      id,
      name: PHILOSOPHERS[id].shortName,
      status: residentStatus(state, id),
    }));
    const access = Object.fromEntries(APARTMENT_ROOM_IDS.map((room) => [room, roomAccess(room, state)])) as Record<
      ApartmentRoomId,
      RoomAccess
    >;
    const locked = new Set(APARTMENT_ROOM_IDS.filter((room) => !access[room].open));

    const plan = el('div', { className: 'plan' }, [
      drawFloorPlan({ locked, residents }),
      ...APARTMENT_ROOM_IDS.map((room) => this.#roomButton(room, access[room])),
    ]);
    plan.style.width = `${PLAN_WIDTH}px`;
    plan.style.height = `${PLAN_HEIGHT}px`;

    const gone = departures(state);
    this.#sheet = el('section', { className: 'apartment-map paper framed', attrs: { 'data-testid': 'map' } }, [
      el('header', { className: 'map-header' }, [
        el('div', {}, [
          el('p', { className: 'map-kicker', text: 'Поэтажный план · масштаб 1:50' }),
          el('h1', { className: 'map-title', text: 'План квартиры' }),
        ]),
        el('p', { className: 'map-stamp', attrs: { 'data-testid': 'map-evicted' } }, [
          'Выселено ',
          el('b', { text: String(gone) }),
          ` из ${ROOM_PHILOSOPHERS.length}`,
        ]),
      ]),
      el('div', { className: 'map-body' }, [plan, this.#legend(residents, state.defeats)]),
      el('p', { className: 'map-hint', text: 'Щёлкните по комнате или нажмите её номер.' }),
    ]);
    view.root.append(this.#sheet);
  }

  start(): void {
    if (this.#sheet !== null) {
      gsap.fromTo(this.#sheet, { y: 24, opacity: 0, rotation: -0.6 }, { y: 0, opacity: 1, rotation: 0, duration: 0.6, ease: 'power2.out' });
    }
  }

  /** Номер комнаты на плане — войти в неё, если она открыта. */
  handleKey(event: KeyboardEvent): boolean {
    if (event.repeat) return false;
    const room = APARTMENT_ROOM_IDS.find((candidate) => String(PLAN_ROOMS[candidate].number) === event.key);
    if (room === undefined || !roomAccess(room, this.#options.state).open) return false;
    this.#enter(room);
    return true;
  }

  update(deltaSeconds: number): void {
    if (this.#pointer !== null) this.#backdrop?.update(this.#pointer, deltaSeconds);
  }

  dispose(): void {
    if (this.#sheet !== null) gsap.killTweensOf(this.#sheet);
  }

  #roomButton(room: ApartmentRoomId, access: RoomAccess): HTMLButtonElement {
    const plan = PLAN_ROOMS[room];
    const { bounds } = plan;
    const name = ROOMS[room].name;
    const label = el('span', { className: 'plan-room-label' }, [
      el('span', { className: 'plan-room-title' }, [
        el('span', { className: 'plan-room-number', text: String(plan.number) }),
        el('span', { className: 'plan-room-name', text: name }),
      ]),
      ...(access.open
        ? []
        : [
            el('span', { className: 'plan-room-lock' }, [
              el('span', { className: 'plan-room-lock-stamp', text: 'Заперто' }),
              el('span', { className: 'plan-room-lock-reason', text: lockReason(access) }),
            ]),
          ]),
    ]);
    label.style.left = `${plan.label.x - bounds.x}px`;
    label.style.top = `${plan.label.y - bounds.y}px`;
    const element = button([label], () => this.#enter(room), {
      className: `plan-room plan-room--${room}${access.open ? '' : ' plan-room--locked'}`,
      disabled: !access.open,
      attrs: {
        'data-room': room,
        'data-testid': `map-room-${room}`,
        'aria-label': access.open ? name : `${name}: заперто. ${lockReason(access)}`,
      },
    });
    element.style.left = `${bounds.x}px`;
    element.style.top = `${bounds.y}px`;
    element.style.width = `${bounds.width}px`;
    element.style.height = `${bounds.height}px`;
    return element;
  }

  /**
   * Легенда: прописанные тараканы с отметкой «на месте» или «убыл», под ними — выпитые чашки чая
   * (поражения за игру; на последней жилец собирает чемодан).
   */
  #legend(residents: readonly PlanResident[], defeats: number): HTMLElement {
    const listed = residents.filter((resident) => resident.status !== 'hidden');
    return el('aside', { className: 'map-legend' }, [
      el('h2', { className: 'map-legend-title', text: 'Прописаны' }),
      el(
        'ul',
        { className: 'map-residents' },
        listed.map((resident) => {
          const room = disputeRoom(resident.id);
          const where = `${room === null ? '' : `${ROOMS[room].name.toLowerCase()}, `}${PHILOSOPHERS[resident.id].lair}`;
          return el('li', { className: `map-resident map-resident--${resident.status}`, attrs: { 'data-resident': resident.id } }, [
            roachIcon(`map-resident-icon${resident.status === 'gone' ? ' roach-icon--gone' : ''}`),
            el('span', { className: 'map-resident-text' }, [
              el('span', { className: 'map-resident-name', text: CHARACTERS[resident.id].name }),
              el('span', { className: 'map-resident-where', text: where }),
            ]),
            el('span', { className: 'map-resident-status', text: resident.status === 'gone' ? 'убыл' : 'на месте' }),
          ]);
        }),
      ),
      el('p', { className: 'map-tea', attrs: { 'data-testid': 'tea-count' } }, [
        'Чашек чая: ',
        el('b', { text: String(defeats) }),
        ` из ${DEFEATS_LIMIT}`,
      ]),
    ]);
  }

  #enter(room: ApartmentRoomId): void {
    if (this.#chosen) return;
    this.#chosen = true;
    this.#options.onEnter(room);
  }
}
