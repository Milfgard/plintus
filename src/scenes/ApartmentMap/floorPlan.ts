import { BOSS, type PhilosopherId } from '../../data/characters';
import type { ApartmentRoomId, Bounds, Point } from '../../data/rooms';
import type { ResidentStatus } from '../../game/access';
import { svg } from '../../ui/dom';
import { roachGlyph } from '../../ui/roach';

/**
 * Поэтажный план квартиры в духе плана БТИ: наружные стены со штриховкой, перегородки,
 * окна, двери с дугой открывания, сантехника и мебель условными знаками, отметки тараканов.
 * Координаты — пиксели плана (он рисуется 1:1 в логических пикселях кадра).
 *
 *   ┌────────────┬───────────┐   Комната и кухня — сверху, под окнами;
 *   │  Комната   │   Кухня   │   ванная и прихожая — снизу,
 *   ├────────┬───┴───────────┤   вход — справа, из прихожей.
 *   │ Ванная │   Прихожая    ⌒
 *   └────────┴───────────────┘
 */

export const PLAN_WIDTH = 1000;
export const PLAN_HEIGHT = 620;

export interface PlanRoom {
  /** Помещение внутри стен: сюда же ложится кнопка комнаты. */
  readonly bounds: Bounds;
  /** Номер помещения на плане; им же комнату выбирают с клавиатуры. */
  readonly number: number;
  /** Верх-середина подписи комнаты: место, свободное от мебели и отметок тараканов. */
  readonly label: Point;
}

export const PLAN_ROOMS: { readonly [R in ApartmentRoomId]: PlanRoom } = {
  kitchen: { bounds: box(532, 46, 954, 350), number: 1, label: { x: 740, y: 140 } },
  // Подпись ванной у нижней стены: середину занимают отметки Диогена, Беркли и Витгенштейна.
  bathroom: { bounds: box(46, 362, 380, 574), number: 2, label: { x: 214, y: 526 } },
  room: { bounds: box(46, 46, 520, 350), number: 3, label: { x: 300, y: 66 } },
};

/** Прихожая: на карте не комната, а место, где стоит жилец. */
export const PLAN_HALL = { bounds: box(392, 362, 954, 574), number: 4 } as const;

type LabelSide = 'below' | 'above';

/** Базовая линия подписи отметки относительно центра знака (40×40). */
const LABEL_Y: { readonly [S in LabelSide]: number } = { below: 38, above: -28 };

/** Где на плане отметка таракана и с какой стороны подпись. */
const RESIDENT_MARKS: { readonly [P in PhilosopherId]: { readonly at: Point; readonly label: LabelSide } } = {
  seneca: { at: { x: 676, y: 80 }, label: 'below' },
  ryzhiy: { at: { x: 852, y: 180 }, label: 'below' },
  diogen: { at: { x: 156, y: 398 }, label: 'below' },
  berkeley: { at: { x: 310, y: 434 }, label: 'below' },
  sartrakan: { at: { x: 98, y: 196 }, label: 'below' },
  sokrat: { at: { x: 105, y: 302 }, label: 'above' },
  // Слабые полемисты: в щели у холодильника, в шве кафеля у раковины, в серванте у левой стены комнаты.
  epikur: { at: { x: 572, y: 152 }, label: 'below' },
  wittgenstein: { at: { x: 204, y: 466 }, label: 'below' },
  nietzsche: { at: { x: 118, y: 84 }, label: 'below' },
};

/** Где на плане стоит жилец. */
const YOU_ARE_HERE: Point = { x: 820, y: 470 };

/** Окна в наружной стене: проём от x1 до x2. */
const WINDOWS: readonly (readonly [x1: number, x2: number])[] = [
  [140, 380],
  [660, 860],
];

/** Входная дверь в правой наружной стене: проём от y1 до y2. */
const ENTRANCE = [420, 500] as const;

export interface PlanResident {
  readonly id: PhilosopherId;
  readonly name: string;
  readonly status: ResidentStatus;
}

export interface FloorPlanState {
  readonly locked: ReadonlySet<ApartmentRoomId>;
  readonly residents: readonly PlanResident[];
}

function box(x1: number, y1: number, x2: number, y2: number): Bounds {
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

function rect(bounds: Bounds, className: string, extra: Readonly<Record<string, string | number>> = {}): SVGRectElement {
  return svg('rect', { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, class: className, ...extra });
}

function line(x1: number, y1: number, x2: number, y2: number, className: string): SVGLineElement {
  return svg('line', { x1, y1, x2, y2, class: className });
}

function defs(): SVGDefsElement {
  return svg('defs', {}, [
    // Штриховка наружных стен, как в техпаспорте.
    svg('pattern', { id: 'plan-hatch', width: 9, height: 9, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, [
      line(0, 0, 0, 9, 'plan-hatch-line'),
    ]),
    // Запертая комната: редкая косая штриховка.
    svg('pattern', { id: 'plan-locked', width: 14, height: 14, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-45)' }, [
      line(0, 0, 0, 14, 'plan-locked-line'),
    ]),
  ]);
}

/**
 * Стены: наружные — штриховка между контурами, с окнами (рама — контуры стены и линия
 * стекла посередине) и проёмом входной двери; перегородки — сплошные, с дверными проёмами.
 */
function walls(): SVGGElement {
  const [doorTop, doorBottom] = ENTRANCE;
  const outer = [
    box(20, 20, 140, 46),
    box(380, 20, 660, 46),
    box(860, 20, 980, 46),
    box(20, 574, 980, 600),
    box(20, 46, 46, 574),
    box(954, 46, 980, doorTop),
    box(954, doorBottom, 980, 574),
  ];
  const partitions = [
    // Комната | кухня.
    box(520, 46, 532, 350),
    // Комната и кухня | ванная и прихожая; проёмы дверей комнаты и кухни.
    box(46, 350, 400, 362),
    box(480, 350, 760, 362),
    box(840, 350, 954, 362),
    // Ванная | прихожая; проём двери ванной.
    box(380, 362, 392, 494),
    box(380, 564, 392, 574),
  ];
  const contour =
    `M 980 ${doorTop} V 20 H 20 V 600 H 980 V ${doorBottom} ` +
    `M 954 ${doorTop} V 46 H 46 V 574 H 954 V ${doorBottom} ` +
    `M 954 ${doorTop} H 980 M 954 ${doorBottom} H 980`;
  return svg('g', { class: 'plan-walls' }, [
    ...outer.map((bounds) => rect(bounds, 'plan-wall plan-wall--outer')),
    ...partitions.map((bounds) => rect(bounds, 'plan-wall plan-wall--partition')),
    ...WINDOWS.map(([x1, x2]) => rect(box(x1, 20, x2, 46), 'plan-window-frame')),
    svg('path', { d: contour, class: 'plan-contour' }),
    ...WINDOWS.flatMap(([x1, x2]) => [
      line(x1, 33, x2, 33, 'plan-window-line'),
      line(x1, 20, x1, 46, 'plan-window-line'),
      line(x2, 20, x2, 46, 'plan-window-line'),
    ]),
  ]);
}

/** Дверь: полотно от петли и дуга открывания. */
function door(hinge: Point, leafEnd: Point, arc: string): SVGGElement {
  return svg('g', { class: 'plan-door' }, [
    svg('path', { d: arc, class: 'plan-door-swing' }),
    line(hinge.x, hinge.y, leafEnd.x, leafEnd.y, 'plan-door-leaf'),
  ]);
}

function doors(): SVGGElement {
  const [doorTop, doorBottom] = ENTRANCE;
  return svg('g', {}, [
    // В комнату и на кухню двери открываются внутрь, в ванную — тоже.
    door({ x: 480, y: 350 }, { x: 480, y: 270 }, 'M 400 350 A 80 80 0 0 1 480 270'),
    door({ x: 760, y: 350 }, { x: 760, y: 270 }, 'M 840 350 A 80 80 0 0 0 760 270'),
    door({ x: 380, y: 564 }, { x: 310, y: 564 }, 'M 380 494 A 70 70 0 0 0 310 564'),
    door({ x: 954, y: doorBottom }, { x: 874, y: doorBottom }, `M 954 ${doorTop} A 80 80 0 0 0 874 ${doorBottom}`),
  ]);
}

/** Сантехника и мебель условными знаками. Щель за плинтусом — только когда она открыта. */
function furniture(showCrack: boolean): SVGGElement {
  const burners = [
    [902, 160],
    [932, 160],
    [902, 200],
    [932, 200],
  ].map(([cx = 0, cy = 0]) => svg('circle', { cx, cy, r: 9, class: 'plan-fixture-line' }));
  const books = Array.from({ length: 12 }, (_, index) => line(410 + index * 8, 54, 410 + index * 8, 72, 'plan-fixture-line'));
  const fringe = Array.from({ length: 9 }, (_, index) => line(60, 144 + index * 17, 66, 144 + index * 17, 'plan-carpet-fringe'));
  const checker = Array.from({ length: 16 }, (_, index) => {
    const col = index % 4;
    const row = Math.floor(index / 4);
    return (col + row) % 2 === 0 ? [rect(box(172 + col * 10, 294 + row * 10, 182 + col * 10, 304 + row * 10), 'plan-checker')] : [];
  }).flat();
  return svg('g', { class: 'plan-furniture' }, [
    // Кухня: холодильник, мойка под окном, плита у стены, стол со стулом.
    rect(box(540, 52, 604, 116), 'plan-fixture'),
    line(540, 72, 604, 72, 'plan-fixture-line'),
    rect(box(720, 52, 820, 100), 'plan-fixture'),
    rect(box(732, 58, 808, 94), 'plan-fixture-line', { rx: 10 }),
    svg('circle', { cx: 770, cy: 76, r: 3, class: 'plan-fixture-line' }),
    rect(box(886, 140, 948, 220), 'plan-fixture'),
    ...burners,
    rect(box(548, 262, 628, 332), 'plan-fixture'),
    rect(box(636, 280, 656, 314), 'plan-fixture'),
    // Ванная: ванна с мыльницей на борту, умывальник, зеркало над ним.
    rect(box(52, 368, 120, 568), 'plan-fixture', { rx: 6 }),
    rect(box(60, 380, 112, 558), 'plan-fixture-line', { rx: 18 }),
    svg('ellipse', { cx: 86, cy: 392, rx: 11, ry: 5, class: 'plan-soapdish' }),
    rect(box(270, 368, 350, 404), 'plan-fixture'),
    svg('ellipse', { cx: 310, cy: 386, rx: 28, ry: 11, class: 'plan-fixture-line' }),
    line(276, 364, 344, 364, 'plan-mirror'),
    // Комната: сервант в углу и ковёр на левой стене, книжная полка, шкаф, тумбочка, шахматный столик.
    rect(box(48, 52, 82, 118), 'plan-fixture'),
    line(74, 52, 74, 118, 'plan-fixture-line'),
    rect(box(50, 136, 60, 290), 'plan-carpet'),
    ...fringe,
    rect(box(404, 52, 506, 74), 'plan-fixture'),
    ...books,
    rect(box(468, 110, 514, 210), 'plan-fixture'),
    line(468, 160, 514, 160, 'plan-fixture-line'),
    rect(box(482, 222, 514, 250), 'plan-fixture'),
    rect(box(168, 290, 216, 338), 'plan-fixture'),
    ...checker,
    ...(showCrack ? [rect(box(88, 345, 124, 350), 'plan-crack')] : []),
  ]);
}

function lockedOverlay(room: ApartmentRoomId): SVGRectElement {
  return rect(PLAN_ROOMS[room].bounds, 'plan-locked-fill', { 'data-room': room });
}

function residentMark(resident: PlanResident): SVGGElement {
  const mark = RESIDENT_MARKS[resident.id];
  return svg(
    'g',
    {
      class: `plan-resident plan-resident--${resident.status}`,
      'data-resident': resident.id,
      'data-status': resident.status,
      transform: `translate(${mark.at.x} ${mark.at.y})`,
    },
    [
      roachGlyph(resident.status === 'gone' ? 'roach roach--gone' : 'roach'),
      svg('text', { x: 0, y: LABEL_Y[mark.label], class: 'plan-resident-name', 'text-anchor': 'middle' }, [resident.name]),
    ],
  );
}

function youAreHere(): SVGGElement {
  const { x, y } = YOU_ARE_HERE;
  return svg('g', { class: 'plan-you' }, [
    svg('circle', { cx: x, cy: y, r: 17, class: 'plan-you-ring' }),
    svg('circle', { cx: x, cy: y, r: 9, class: 'plan-you-dot' }),
    svg('text', { x: x - 30, y: y + 8, class: 'plan-you-label', 'text-anchor': 'end' }, ['Вы здесь']),
  ]);
}

function hallCaption(): SVGTextElement {
  return svg('text', { x: 590, y: 476, class: 'plan-hall-name', 'text-anchor': 'middle' }, [
    `${PLAN_HALL.number} Прихожая`,
  ]);
}

/** Чертёж плана. Кнопки комнат с подписями кладутся поверх него в HTML. */
export function drawFloorPlan(state: FloorPlanState): SVGSVGElement {
  const residents = state.residents.filter((resident) => resident.status !== 'hidden');
  const crackOpen = residents.some((resident) => resident.id === BOSS);
  return svg(
    'svg',
    { class: 'plan-drawing', viewBox: `0 0 ${PLAN_WIDTH} ${PLAN_HEIGHT}`, width: PLAN_WIDTH, height: PLAN_HEIGHT, 'aria-hidden': 'true' },
    [
      defs(),
      ...Object.values(PLAN_ROOMS).map((room) => rect(room.bounds, 'plan-floor')),
      rect(PLAN_HALL.bounds, 'plan-floor plan-floor--hall'),
      furniture(crackOpen),
      ...[...state.locked].map(lockedOverlay),
      walls(),
      doors(),
      hallCaption(),
      youAreHere(),
      ...residents.map(residentMark),
    ],
  );
}
