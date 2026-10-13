import type { PhilosopherId } from './characters';
import { isOneOf } from './ids';

/** Комнаты из контракта (раздел 2): части имён узлов осмотра и сцена босса `plinth`. */
export const ROOM_IDS = ['kitchen', 'bathroom', 'room', 'plinth'] as const;
export type RoomId = (typeof ROOM_IDS)[number];

/** Комнаты квартиры на карте: в них заходят и осматривают предметы. Плинтус — сцена босса, на карте его нет. */
export const APARTMENT_ROOM_IDS = ['kitchen', 'bathroom', 'room'] as const satisfies readonly RoomId[];
export type ApartmentRoomId = (typeof APARTMENT_ROOM_IDS)[number];

/** Где игрок между сценами: на карте квартиры или в комнате. «Продолжить» возвращает туда. */
export type LocationId = 'map' | ApartmentRoomId;
export const LOCATION_IDS: readonly LocationId[] = ['map', ...APARTMENT_ROOM_IDS];

/** Имя узла осмотра: `look_<комната>_<объект>` (контракт, раздел 6). */
export type LookKnot<R extends RoomId = RoomId> = `look_${R}_${string}`;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Область хотспота в логических координатах кадра 1920×1080 (фон показан целиком, без сдвига). */
export type HotspotArea =
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly kind: 'polygon';
      readonly points: readonly (readonly [x: number, y: number])[];
    };

interface HotspotBase {
  /** Уникален в пределах комнаты. */
  readonly id: string;
  /** Подпись при наведении. */
  readonly name: string;
  readonly area: HotspotArea;
}

/** Предмет на фоне: щелчок — осмотр, а где живёт доступный таракан — диспут. */
export interface ItemHotspot<R extends ApartmentRoomId = ApartmentRoomId> extends HotspotBase {
  readonly exit?: false;
  /** Узел осмотра. У хотспота с диспутом — осмотр места, когда спорить здесь уже (или ещё) не с кем. */
  readonly look: LookKnot<R>;
  /** Таракан, с которым здесь начинается диспут; когда он доступен — решают правила доступа (src/game/access.ts). */
  readonly dispute: HotspotDispute | null;
}

/**
 * Выход из комнаты на карту квартиры — то же, что кнопка «На карту». Узла осмотра и диспута нет,
 * поэтому со сценарием выход не сверяется.
 */
export interface ExitHotspot extends HotspotBase {
  readonly exit: true;
  /** Вторая строка подписи при наведении: куда ведёт выход. */
  readonly caption: string;
}

export type Hotspot<R extends ApartmentRoomId = ApartmentRoomId> = ItemHotspot<R> | ExitHotspot;

export interface HotspotDispute {
  readonly opponent: PhilosopherId;
  /** Где на фоне сидит таракан: здесь стоит отметка «тут спорят». */
  readonly lair: Point;
}

export interface RoomInfo<R extends ApartmentRoomId = ApartmentRoomId> {
  readonly id: R;
  readonly name: string;
  /** Сколько философов должно уйти, чтобы комната открылась (GDD, «Ход игры», доступ). */
  readonly unlockAfter: number;
  readonly hotspots: readonly Hotspot<R>[];
}

function rect(x: number, y: number, width: number, height: number): HotspotArea {
  return { kind: 'rect', x, y, width, height };
}

function polygon(...points: readonly (readonly [x: number, y: number])[]): HotspotArea {
  return { kind: 'polygon', points };
}

function lair(opponent: PhilosopherId, x: number, y: number): HotspotDispute {
  return { opponent, lair: { x, y } };
}

/**
 * Выход к зрителю там, где двери на фоне нет: полоса пола у нижней кромки кадра. Пол там пустой,
 * предметы комнат кончаются выше (y ≤ 860).
 */
const EXIT_TO_VIEWER: ExitHotspot = { id: 'exit', name: 'Выход', caption: 'К двери', area: rect(0, 1000, 1920, 80), exit: true };

/**
 * Комнаты и хотспоты. Это единственное место, где хранятся координаты предметов на фонах:
 * отсюда их берут сцена комнаты, наезд камеры в сцене босса и проверка сценария.
 * Координаты сняты с финальных фонов `assets/bg/*.png` (1920×1080, кадр без сдвига); проверяются
 * в отладочном режиме `?hotspots` (области рисуются поверх фона, курсор показывает координаты).
 * Где предметы стоят друг перед другом (кран и мыльница на раковине, будильник перед ковром),
 * области — многоугольники с вырезами: щелчок попадает ровно в один предмет.
 * На фонах есть и предметы без осмотра (окно кухни, ванна): узлов для них в сценарии нет.
 * В каждой комнате есть выход на карту (ExitHotspot): на кухне — нарисованная дверь в прихожую,
 * в ванной и комнате, где двери в кадре нет, — полоса пола у нижней кромки, «к зрителю».
 */
export const ROOMS: { readonly [R in ApartmentRoomId]: RoomInfo<R> } = {
  kitchen: {
    id: 'kitchen',
    name: 'Кухня',
    unlockAfter: 0,
    hotspots: [
      // Раковина со смесителем, мылом и открытой дверцей шкафчика; Сенека — в темноте под ней.
      {
        id: 'sink',
        name: 'Раковина',
        area: polygon(
          [670, 414], [778, 414], [778, 328], [838, 328], [838, 402], [892, 402], [892, 414], [940, 414], [940, 486],
          [982, 486], [982, 784], [670, 784],
        ),
        look: 'look_kitchen_sink',
        dispute: lair('seneca', 796, 640),
      },
      // Плита вместе с чайником; Рыжий — за плитой, у её задней кромки.
      {
        id: 'stove',
        name: 'Плита',
        area: polygon([350, 408], [424, 408], [424, 306], [530, 306], [562, 348], [562, 408], [644, 408], [644, 784], [350, 784]),
        look: 'look_kitchen_stove',
        dispute: lair('ryzhiy', 612, 434),
      },
      // Холодильник по левой стенке корпуса (x 1575): левее — щель Эпикура.
      { id: 'fridge', name: 'Холодильник', area: rect(1574, 194, 322, 592), look: 'look_kitchen_fridge', dispute: null },
      // Щель между столом и холодильником, от подоконника до пола, и пол перед ней; Эпикур — у плинтуса
      // в тени холодильника. Самой хлебницы на фоне не видно (она задвинута в щель): id и узел осмотра
      // названы по логову Эпикура Хлебницкого, подпись — по тому, что видит игрок.
      {
        id: 'breadbox',
        name: 'За холодильником',
        area: polygon([1526, 416], [1572, 416], [1572, 792], [1616, 792], [1616, 836], [1484, 836], [1484, 792], [1526, 792]),
        look: 'look_kitchen_breadbox',
        dispute: lair('epikur', 1550, 704),
      },
      { id: 'table', name: 'Стол', area: rect(1012, 450, 512, 336), look: 'look_kitchen_table', dispute: null },
      { id: 'slipper', name: 'Тапок', area: rect(150, 748, 150, 72), look: 'look_kitchen_slipper', dispute: null },
      { id: 'radio', name: 'Радиоточка', area: rect(1018, 144, 190, 132), look: 'look_kitchen_radio', dispute: null },
      { id: 'calendar', name: 'Отрывной календарь', area: rect(354, 94, 116, 164), look: 'look_kitchen_calendar', dispute: null },
      // Открытая дверь в прихожую у левого края: наличник, полотно и проём; нижняя кромка обходит тапок.
      {
        id: 'door',
        name: 'Дверь',
        caption: 'В прихожую',
        area: polygon([6, 72], [244, 46], [254, 720], [150, 746], [62, 806], [24, 814]),
        exit: true,
      },
    ],
  },
  bathroom: {
    id: 'bathroom',
    name: 'Ванная',
    unlockAfter: 0,
    hotspots: [
      // Мыльница на краю раковины, в ней Диоген: отметка над мыльницей, чтобы её не закрывать.
      { id: 'soapdish', name: 'Мыльница', area: rect(966, 494, 86, 96), look: 'look_bathroom_soapdish', dispute: lair('diogen', 1009, 514) },
      // Зеркало над раковиной; Беркли — за ним, у верхнего угла рамы.
      { id: 'mirror', name: 'Зеркало', area: rect(804, 170, 230, 268), look: 'look_bathroom_mirror', dispute: lair('berkeley', 996, 212) },
      // Раковина на ножке без крана и мыльницы: у них свои области.
      {
        id: 'sink',
        name: 'Раковина',
        area: polygon(
          [750, 548], [874, 548], [874, 596], [940, 596], [940, 548], [962, 548], [962, 594], [1056, 594], [1056, 548],
          [1078, 548], [1078, 618], [1042, 652], [968, 670], [968, 838], [860, 838], [860, 670], [790, 652], [750, 616],
        ),
        look: 'look_bathroom_sink',
        dispute: null,
      },
      { id: 'cabinet', name: 'Шкафчик', area: rect(422, 102, 224, 262), look: 'look_bathroom_cabinet', dispute: null },
      { id: 'shelf', name: 'Полка', area: rect(1140, 178, 228, 164), look: 'look_bathroom_shelf', dispute: null },
      { id: 'newspaper', name: 'Газета на трубе', area: rect(1562, 214, 254, 256), look: 'look_bathroom_newspaper', dispute: null },
      // Кран раковины вместе с каплей под ним.
      { id: 'tap', name: 'Кран', area: rect(878, 474, 58, 118), look: 'look_bathroom_tap', dispute: null },
      // Плитка кафеля левее крана, между стеклянной полкой и бортом раковины; Витгенштейн — в вертикальном
      // шве у самого крана (x 852).
      { id: 'tile', name: 'Кафель', area: rect(768, 470, 106, 76), look: 'look_bathroom_tile', dispute: lair('wittgenstein', 852, 506) },
      EXIT_TO_VIEWER,
    ],
  },
  room: {
    id: 'room',
    name: 'Комната',
    unlockAfter: 2,
    hotspots: [
      // Ковёр без угла, который закрывают тумбочка с будильником; Сартракан выглядывает из-под нижнего края.
      {
        id: 'carpet',
        name: 'Ковёр',
        area: polygon([200, 62], [620, 62], [620, 452], [556, 452], [556, 568], [510, 568], [510, 682], [200, 682]),
        look: 'look_room_carpet',
        dispute: lair('sartrakan', 262, 640),
      },
      // Плинтус между тумбочкой и шахматным столиком; отметка — на щели, где живёт Сократ.
      { id: 'plinth', name: 'Плинтус', area: rect(712, 722, 256, 70), look: 'look_room_plinth', dispute: lair('sokrat', 892, 757) },
      { id: 'bookshelf', name: 'Книжная полка', area: rect(786, 116, 486, 212), look: 'look_room_bookshelf', dispute: null },
      // Шкаф вместе с томом Гегеля под левой ножкой.
      {
        id: 'wardrobe',
        name: 'Шкаф',
        area: polygon([1418, 100], [1890, 100], [1890, 836], [1592, 836], [1592, 860], [1458, 860], [1458, 836], [1418, 836]),
        look: 'look_room_wardrobe',
        dispute: null,
      },
      // Тумбочка вместе с будильником.
      {
        id: 'nightstand',
        name: 'Тумбочка',
        area: polygon([560, 456], [664, 456], [664, 572], [710, 572], [710, 814], [514, 814], [514, 572], [560, 572]),
        look: 'look_room_nightstand',
        dispute: null,
      },
      { id: 'chessboard', name: 'Шахматная доска', area: rect(970, 582, 350, 254), look: 'look_room_chessboard', dispute: null },
      // Застеклённый сервант у левого края кадра: корпус с карнизом, средний выступ и цоколь с ножкой;
      // Ницше — на верхней полке, за сахарницей сервиза.
      {
        id: 'cupboard',
        name: 'Сервант',
        area: polygon(
          [0, 40], [172, 40], [178, 64], [164, 72], [164, 574], [178, 578], [178, 602], [168, 606], [168, 792],
          [130, 792], [130, 816], [94, 816], [94, 792], [0, 792],
        ),
        look: 'look_room_cupboard',
        dispute: lair('nietzsche', 70, 160),
      },
      EXIT_TO_VIEWER,
    ],
  },
};

export function isRoomId(value: string): value is RoomId {
  return isOneOf(ROOM_IDS, value);
}

export function isApartmentRoomId(value: string): value is ApartmentRoomId {
  return isOneOf(APARTMENT_ROOM_IDS, value);
}

export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Описанный прямоугольник области. */
export function areaBounds(area: HotspotArea): Bounds {
  if (area.kind === 'rect') return { x: area.x, y: area.y, width: area.width, height: area.height };
  const xs = area.points.map(([x]) => x);
  const ys = area.points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Хотспот по id; бросает, если его нет (ошибка данных, а не игры). */
export function hotspotOf<R extends ApartmentRoomId>(room: R, id: string): Hotspot<R> {
  const hotspot = ROOMS[room].hotspots.find((candidate) => candidate.id === id);
  if (hotspot === undefined) throw new Error(`В комнате «${room}» нет хотспота «${id}»`);
  return hotspot;
}

/** Предметы комнаты — хотспоты с узлом осмотра, без выхода. */
export function itemHotspots<R extends ApartmentRoomId>(room: R): ItemHotspot<R>[] {
  return ROOMS[room].hotspots.filter((hotspot): hotspot is ItemHotspot<R> => hotspot.exit !== true);
}

/** Ссылка хотспота на узел сюжета: для проверки, что узел существует. */
export interface HotspotKnotRef {
  /** `<комната>.<хотспот>`. */
  readonly hotspot: string;
  readonly knot: string;
}

/** Все узлы, на которые ссылаются хотспоты: узлы осмотра и узлы диспутов. Выходы узлов не имеют. */
export function hotspotKnots(): HotspotKnotRef[] {
  return APARTMENT_ROOM_IDS.flatMap((room) =>
    itemHotspots(room).flatMap((hotspot) => {
      const name = `${room}.${hotspot.id}`;
      const refs: HotspotKnotRef[] = [{ hotspot: name, knot: hotspot.look }];
      if (hotspot.dispute !== null) refs.push({ hotspot: name, knot: hotspot.dispute.opponent });
      return refs;
    }),
  );
}

/** Комната квартиры, где хотспот начинает диспут с этим тараканом; null — такого хотспота нет. */
export function disputeRoom(philosopher: PhilosopherId): ApartmentRoomId | null {
  return (
    APARTMENT_ROOM_IDS.find((room) => itemHotspots(room).some((hotspot) => hotspot.dispute?.opponent === philosopher)) ??
    null
  );
}

const LOOK_KNOT_PATTERN = /^look_([a-z0-9]+)_([a-z0-9_]+)$/;

/**
 * Разбирает имя узла осмотра. Возвращает null, если имя не начинается с `look_`;
 * `{ room: null }`, если префикс есть, но комната неизвестна или формат нарушен.
 */
export function parseLookKnot(
  knot: string,
): { readonly room: RoomId | null; readonly object: string } | null {
  if (!knot.startsWith('look_')) return null;
  const match = LOOK_KNOT_PATTERN.exec(knot);
  if (match === null) return { room: null, object: '' };
  const room = match[1] ?? '';
  const object = match[2] ?? '';
  return { room: isRoomId(room) ? room : null, object };
}
