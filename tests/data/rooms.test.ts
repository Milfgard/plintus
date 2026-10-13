import { describe, expect, it } from 'vitest';
import { PHILOSOPHER_IDS, PHILOSOPHERS, PHILOSOPHERS_BY_ROOM } from '../../src/data/characters';
import {
  APARTMENT_ROOM_IDS,
  areaBounds,
  disputeRoom,
  hotspotKnots,
  type HotspotArea,
  itemHotspots,
  type ItemHotspot,
  parseLookKnot,
  ROOMS,
} from '../../src/data/rooms';

/** Логическое разрешение кадра (src/render/PixiApp.ts; модуль тянет Pixi, поэтому числа здесь). */
const LOGICAL_WIDTH = 1920;
const LOGICAL_HEIGHT = 1080;

type Vertex = readonly [x: number, y: number];

/** Контур области: вершины многоугольника или углы прямоугольника. */
function outline(area: HotspotArea): Vertex[] {
  if (area.kind === 'polygon') return [...area.points];
  const { x, y, width, height } = area;
  return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
}

function edges(points: readonly Vertex[]): [Vertex, Vertex][] {
  return points.map((point, index) => [point, points[(index + 1) % points.length] ?? point]);
}

/** Знак векторного произведения: с какой стороны от прямой ab лежит c. */
function side(a: Vertex, b: Vertex, c: Vertex): number {
  return Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
}

/** Отрезки пересекаются во внутренней точке обоих (касание концами и наложение не считаются). */
function cross([a, b]: readonly [Vertex, Vertex], [c, d]: readonly [Vertex, Vertex]): boolean {
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** Точка внутри многоугольника (правило чётности луча). */
function contains(points: readonly Vertex[], [x, y]: Vertex): boolean {
  let inside = false;
  for (const [[x1, y1], [x2, y2]] of edges(points)) {
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)) inside = !inside;
  }
  return inside;
}

/** Области перекрываются: стороны пересекаются или одна область внутри другой. */
function overlap(a: HotspotArea, b: HotspotArea): boolean {
  const pa = outline(a);
  const pb = outline(b);
  return (
    edges(pa).some((edge) => edges(pb).some((other) => cross(edge, other))) ||
    pa.some((point) => contains(pb, point)) ||
    pb.some((point) => contains(pa, point))
  );
}

/** Хотспоты по заданию фазы 3: id → узел осмотра и таракан. */
const EXPECTED = {
  kitchen: {
    sink: ['look_kitchen_sink', 'seneca'],
    stove: ['look_kitchen_stove', 'ryzhiy'],
    fridge: ['look_kitchen_fridge', null],
    table: ['look_kitchen_table', null],
    slipper: ['look_kitchen_slipper', null],
    radio: ['look_kitchen_radio', null],
    calendar: ['look_kitchen_calendar', null],
    breadbox: ['look_kitchen_breadbox', 'epikur'],
  },
  bathroom: {
    soapdish: ['look_bathroom_soapdish', 'diogen'],
    mirror: ['look_bathroom_mirror', 'berkeley'],
    sink: ['look_bathroom_sink', null],
    cabinet: ['look_bathroom_cabinet', null],
    shelf: ['look_bathroom_shelf', null],
    newspaper: ['look_bathroom_newspaper', null],
    tap: ['look_bathroom_tap', null],
    tile: ['look_bathroom_tile', 'wittgenstein'],
  },
  room: {
    carpet: ['look_room_carpet', 'sartrakan'],
    plinth: ['look_room_plinth', 'sokrat'],
    bookshelf: ['look_room_bookshelf', null],
    wardrobe: ['look_room_wardrobe', null],
    nightstand: ['look_room_nightstand', null],
    chessboard: ['look_room_chessboard', null],
    cupboard: ['look_room_cupboard', 'nietzsche'],
  },
} as const;

/** Выходы на карту: id, подпись, куда ведёт. На кухне — нарисованная дверь, в ванной и комнате — нижняя кромка кадра. */
const EXITS = {
  kitchen: { id: 'door', name: 'Дверь', caption: 'В прихожую' },
  bathroom: { id: 'exit', name: 'Выход', caption: 'К двери' },
  room: { id: 'exit', name: 'Выход', caption: 'К двери' },
} as const;

describe('хотспоты комнат', () => {
  it.each(APARTMENT_ROOM_IDS)('%s: состав, узлы осмотра и тараканы', (room) => {
    const actual = Object.fromEntries(
      itemHotspots(room).map((hotspot) => [hotspot.id, [hotspot.look, hotspot.dispute?.opponent ?? null]]),
    );
    expect(actual).toEqual(EXPECTED[room]);
  });

  it('узел осмотра назван по своей комнате', () => {
    for (const room of APARTMENT_ROOM_IDS) {
      for (const hotspot of itemHotspots(room)) expect(parseLookKnot(hotspot.look)?.room).toBe(room);
    }
  });

  it.each(APARTMENT_ROOM_IDS)('%s: ровно один выход на карту, без узла осмотра и диспута', (room) => {
    const exits = ROOMS[room].hotspots.filter((hotspot) => hotspot.exit === true);
    expect(exits.map(({ id, name, caption }) => ({ id, name, caption }))).toEqual([EXITS[room]]);
    for (const exit of exits) {
      expect(exit).not.toHaveProperty('look');
      expect(exit).not.toHaveProperty('dispute');
    }
    // Все хотспоты, кроме выхода, — предметы.
    expect(itemHotspots(room)).toHaveLength(ROOMS[room].hotspots.length - 1);
  });

  it('выход к зрителю — полоса пола по всей ширине у нижней кромки кадра; дверь кухни — у левого края', () => {
    for (const room of ['bathroom', 'room'] as const) {
      const exit = ROOMS[room].hotspots.find((hotspot) => hotspot.exit === true);
      expect(exit && areaBounds(exit.area), room).toEqual({ x: 0, y: 1000, width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT - 1000 });
    }
    const door = ROOMS.kitchen.hotspots.find((hotspot) => hotspot.exit === true);
    if (door === undefined) throw new Error('На кухне нет двери');
    const box = areaBounds(door.area);
    expect(box.x).toBeLessThan(20);
    expect(box.x + box.width).toBeLessThanOrEqual(260);
    expect(box.y).toBeLessThan(80);
    expect(box.y + box.height).toBeGreaterThan(790);
  });

  it('области внутри кадра 1920×1080 и не пересекаются внутри комнаты', () => {
    for (const room of APARTMENT_ROOM_IDS) {
      const hotspots = ROOMS[room].hotspots;
      for (const hotspot of hotspots) {
        const box = areaBounds(hotspot.area);
        expect(box.x, `${room}.${hotspot.id}`).toBeGreaterThanOrEqual(0);
        expect(box.y, `${room}.${hotspot.id}`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${room}.${hotspot.id}`).toBeLessThanOrEqual(LOGICAL_WIDTH);
        expect(box.y + box.height, `${room}.${hotspot.id}`).toBeLessThanOrEqual(LOGICAL_HEIGHT);
      }
      for (const [index, a] of hotspots.entries()) {
        for (const b of hotspots.slice(index + 1)) {
          expect(overlap(a.area, b.area), `${room}: ${a.id} и ${b.id} пересекаются`).toBe(false);
        }
      }
    }
  });

  it('многоугольники без самопересечений', () => {
    for (const room of APARTMENT_ROOM_IDS) {
      for (const hotspot of ROOMS[room].hotspots) {
        const sides = edges(outline(hotspot.area));
        for (const [index, edge] of sides.entries()) {
          for (const other of sides.slice(index + 2)) {
            expect(cross(edge, other), `${room}.${hotspot.id}`).toBe(false);
          }
        }
      }
    }
  });

  it('отметка таракана стоит внутри области его хотспота', () => {
    for (const room of APARTMENT_ROOM_IDS) {
      for (const hotspot of itemHotspots(room)) {
        if (hotspot.dispute === null) continue;
        const { x, y } = hotspot.dispute.lair;
        expect(contains(outline(hotspot.area), [x, y]), `${room}.${hotspot.id}`).toBe(true);
      }
    }
  });

  it('у каждого таракана ровно один хотспот, где с ним спорят', () => {
    for (const philosopher of PHILOSOPHER_IDS) {
      const count = APARTMENT_ROOM_IDS.flatMap((room): readonly ItemHotspot[] => itemHotspots(room)).filter(
        (hotspot) => hotspot.dispute?.opponent === philosopher,
      ).length;
      expect(count, philosopher).toBe(1);
    }
    expect(disputeRoom('sokrat')).toBe('room');
    expect(disputeRoom('seneca')).toBe('kitchen');
    expect(disputeRoom('epikur')).toBe('kitchen');
    expect(disputeRoom('wittgenstein')).toBe('bathroom');
    expect(disputeRoom('nietzsche')).toBe('room');
  });

  it('комната таракана в справочнике — комната его хотспота (босс: щель за плинтусом в комнате); легенда — по комнатам', () => {
    for (const philosopher of PHILOSOPHER_IDS) {
      const room = PHILOSOPHERS[philosopher].room;
      expect(disputeRoom(philosopher), philosopher).toBe(room === 'plinth' ? 'room' : room);
    }
    expect(PHILOSOPHERS_BY_ROOM).toEqual([
      'seneca',
      'ryzhiy',
      'epikur',
      'diogen',
      'berkeley',
      'wittgenstein',
      'sartrakan',
      'nietzsche',
      'sokrat',
    ]);
  });

  it('ссылки на узлы для проверки сценария: осмотр и диспут; выходы в сверку не входят', () => {
    const refs = hotspotKnots();
    expect(refs).toContainEqual({ hotspot: 'kitchen.sink', knot: 'look_kitchen_sink' });
    expect(refs).toContainEqual({ hotspot: 'kitchen.sink', knot: 'seneca' });
    expect(refs).toContainEqual({ hotspot: 'room.chessboard', knot: 'look_room_chessboard' });
    expect(refs).toContainEqual({ hotspot: 'kitchen.breadbox', knot: 'epikur' });
    expect(refs).toHaveLength(23 + PHILOSOPHER_IDS.length);
    expect(refs.filter((ref) => /\.(door|exit)$/.test(ref.hotspot))).toEqual([]);
  });

  it('многоугольник: описанный прямоугольник', () => {
    expect(areaBounds({ kind: 'polygon', points: [[10, 40], [60, 20], [30, 90]] })).toEqual({ x: 10, y: 20, width: 50, height: 70 });
  });

  it('проверка перекрытия видит вырез многоугольника', () => {
    const notched: HotspotArea = { kind: 'polygon', points: [[0, 0], [100, 0], [100, 40], [60, 40], [60, 100], [0, 100]] };
    expect(overlap(notched, { kind: 'rect', x: 64, y: 44, width: 30, height: 30 })).toBe(false);
    expect(overlap(notched, { kind: 'rect', x: 50, y: 44, width: 30, height: 30 })).toBe(true);
    expect(overlap(notched, { kind: 'rect', x: 10, y: 10, width: 20, height: 20 })).toBe(true);
  });
});
