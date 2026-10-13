import { EMOTION_IDS, PHILOSOPHER_IDS, type EmotionId, type PhilosopherId } from './characters';
import { ENDING_IDS, type EndingId } from './endings';
import { EVIDENCE_IDS, type EvidenceId } from './evidence';
import type { Point, RoomId } from './rooms';

/**
 * Состав арта (арт-библия, «Состав изображений»): какие файлы ждёт игра.
 * Пути — относительно папки `assets/` в корне проекта. По этому списку генератор
 * заглушек (`npm run art:placeholders`) создаёт файлы, игра собирает адреса ресурсов,
 * а тест проверяет, что набор полный.
 */

/** Папка арта в корне проекта и префикс адреса в игре. */
export const ART_DIR = 'assets';

/** `plinth` — фон сцены босса: щель в плинтусе крупным планом. */
export const BACKGROUND_IDS = ['kitchen', 'bathroom', 'room', 'title', 'plinth'] as const;
export type BackgroundId = (typeof BACKGROUND_IDS)[number];

/** Фон комнаты; у сцены босса — свой фон `plinth`. */
export const ROOM_BACKGROUNDS: { readonly [R in RoomId]: BackgroundId } = {
  kitchen: 'kitchen',
  bathroom: 'bathroom',
  room: 'room',
  plinth: 'plinth',
};

/**
 * Постановка камеры на фоне: точка `focus` (в координатах файла фона 1920×1080) встаёт в точку кадра `at`;
 * `mirror` — кадр зеркально по горизонтали (на картинке нет букв, поэтому отражение незаметно).
 */
export interface CameraShot {
  readonly focus: Point;
  readonly at: Point;
  readonly mirror: boolean;
  /** Увеличение относительно обычного показа фона. */
  readonly zoom: number;
  /** Затемнение после наезда, 0–1; светлее всего остаётся вокруг `at` (виньетка). */
  readonly dim: number;
}

/** Щель в плинтусе на `bg/plinth.png`: середина тёмного зазора; светится его нижний край у пола. */
export const PLINTH_CRACK: Point = { x: 662, y: 560 };

/**
 * Сцена босса: на файле щель левее центра (x 632–692, y 400–680) — там, где в диспуте стоит колонка
 * реплик (до x 1228), и в каждой точке выбора реплики закрывали бы щель. Поэтому кадр отражён:
 * щель встаёт правее реплик, в просвет перед портретом Сократа (PORTRAIT_STAGING), и не закрывается
 * ничем; лёгкий наезд, виньетка светлее всего у щели.
 */
export const PLINTH_CAMERA: CameraShot = {
  focus: PLINTH_CRACK,
  at: { x: 1290, y: 560 },
  mirror: true,
  zoom: 1.15,
  dim: 0.18,
};

/** Камера сцены: в комнатах фон показан как есть, за плинтусом — PLINTH_CAMERA. */
export const ROOM_CAMERAS: { readonly [R in RoomId]: CameraShot | null } = {
  kitchen: null,
  bathroom: null,
  room: null,
  plinth: PLINTH_CAMERA,
};

/** Фон под экраном концовки: где она происходит. Квартира — для оставшихся, лестничная площадка — для ушедшего. */
export const ENDING_BACKGROUNDS: { readonly [E in EndingId]: BackgroundId } = {
  all_gone: 'kitchen',
  coexist: 'kitchen',
  hero_leaves: 'title',
};

/** Иллюстрации экранов сюжета (вертикальные панели, как у концовок): `tea` — «Вы ушли пить чай». */
export const ILLUSTRATION_IDS = ['tea'] as const;
export type IllustrationId = (typeof ILLUSTRATION_IDS)[number];

export type ArtKind = 'background' | 'portrait' | 'item' | 'ending' | 'illustration';

export interface ArtSize {
  readonly width: number;
  readonly height: number;
}

/**
 * Размеры арта по виду: в них режет листы tools/art/slice.py (читает эту таблицу через tools/art/common.py)
 * и рисует генератор заглушек. Для портрета это наименьший холст: все эмоции персонажа лежат на общем
 * холсте, HD-нарезка растит его под фигуры в родном разрешении (пропорционально, со своей шириной
 * у каждого персонажа), а игра масштабирует портрет по росту (PORTRAIT_CANVAS, PORTRAIT_STAGING).
 */
export const PLACEHOLDER_SIZES: { readonly [K in ArtKind]: ArtSize } = {
  background: { width: 1920, height: 1080 },
  portrait: { width: 760, height: 1020 },
  item: { width: 256, height: 256 },
  ending: { width: 600, height: 1000 },
  illustration: { width: 600, height: 900 },
};

export type BackgroundPath = `bg/${BackgroundId}.png`;
export type PortraitPath = `chars/${PhilosopherId}_${EmotionId}.png`;
export type ItemPath = `items/${EvidenceId}.png`;
export type EndingPath = `endings/${EndingId}.png`;
export type IllustrationPath = `illustrations/${IllustrationId}.png`;
export type ArtPath = BackgroundPath | PortraitPath | ItemPath | EndingPath | IllustrationPath;

export function backgroundPath(id: BackgroundId): BackgroundPath {
  return `bg/${id}.png`;
}

export function portraitPath(philosopher: PhilosopherId, emotion: EmotionId): PortraitPath {
  return `chars/${philosopher}_${emotion}.png`;
}

export function itemPath(evidence: EvidenceId): ItemPath {
  return `items/${evidence}.png`;
}

export function endingPath(ending: EndingId): EndingPath {
  return `endings/${ending}.png`;
}

export function illustrationPath(illustration: IllustrationId): IllustrationPath {
  return `illustrations/${illustration}.png`;
}

export type ArtEntry =
  | { readonly kind: 'background'; readonly path: BackgroundPath; readonly background: BackgroundId }
  | {
      readonly kind: 'portrait';
      readonly path: PortraitPath;
      readonly philosopher: PhilosopherId;
      readonly emotion: EmotionId;
    }
  | { readonly kind: 'item'; readonly path: ItemPath; readonly evidence: EvidenceId }
  | { readonly kind: 'ending'; readonly path: EndingPath; readonly ending: EndingId }
  | { readonly kind: 'illustration'; readonly path: IllustrationPath; readonly illustration: IllustrationId };

/** Полный список файлов арта, которые нужны игре. */
export const ART_MANIFEST: readonly ArtEntry[] = [
  ...BACKGROUND_IDS.map((background) => ({ kind: 'background', path: backgroundPath(background), background }) as const),
  ...PHILOSOPHER_IDS.flatMap((philosopher) =>
    EMOTION_IDS.map(
      (emotion) => ({ kind: 'portrait', path: portraitPath(philosopher, emotion), philosopher, emotion }) as const,
    ),
  ),
  ...EVIDENCE_IDS.map((evidence) => ({ kind: 'item', path: itemPath(evidence), evidence }) as const),
  ...ENDING_IDS.map((ending) => ({ kind: 'ending', path: endingPath(ending), ending }) as const),
  ...ILLUSTRATION_IDS.map(
    (illustration) => ({ kind: 'illustration', path: illustrationPath(illustration), illustration }) as const,
  ),
];

/**
 * Холст портрета после нарезки (slice.py, normalize_portraits): самая высокая поза персонажа занимает его
 * от 3 % высоты сверху до линии ног в 7 % от низа. По этим долям игра находит рост и линию ног на текстуре.
 */
export const PORTRAIT_CANVAS = { top: 0.03, feet: 0.07 } as const;

/** Где таракан стоит в диспуте. */
export interface PortraitStaging {
  /** Центр холста по горизонтали в кадре 1920×1080. */
  readonly x: number;
  /** Рост: высота самой высокой позы на экране, логические пиксели. */
  readonly height: number;
}

/** Линия ног всех портретов: пол сцены у нижнего края кадра (фон комнаты показывает пол до самого низа). */
export const PORTRAIT_FLOOR = 1030;

/** Наибольший сдвиг портрета от указателя (параллакс ближнего плана), логические пиксели. */
export const PORTRAIT_SWAY = 18;

/**
 * Уход таракана после победы: с `walkStart` секунд (смена эмоции и полшага назад) — `steps` шагов
 * вправо по `stepSeconds`. По этим числам идут и портрет (render/Portrait.ts), и звук шагов (audio/cues.ts).
 */
export const PORTRAIT_EXIT = { walkStart: 0.58, steps: 10, stepSeconds: 0.16 } as const;

const STANDING: PortraitStaging = { x: 1570, height: 810 };

/**
 * Постановка портретов. Ограничения кадра: слева — колонка реплик и окно диалога (до x 1228),
 * сверху справа — шкала Убеждённости (до y ≈ 190); с учётом параллакса и дыхания фигура в них не заходит
 * (проверяет tests/tools/art.test.ts по альфа-каналу финальных спрайтов). Диоген сидит в мыльнице:
 * он ниже стоящих и шире их, поэтому меньше ростом и чуть правее. Сократ правее остальных:
 * слева от него камера ставит щель в плинтусе (PLINTH_CAMERA), и он её не закрывает.
 */
export const PORTRAIT_STAGING: { readonly [P in PhilosopherId]: PortraitStaging } = {
  seneca: STANDING,
  ryzhiy: STANDING,
  diogen: { x: 1585, height: 700 },
  berkeley: STANDING,
  // Окурок в рост хозяина раздвигает холст вправо: Сартракан чуть левее остальных.
  sartrakan: { x: 1556, height: 810 },
  sokrat: { x: 1640, height: 790 },
  // Слабые полемисты стоят в рост, как Сенека, Рыжий и Беркли. Значения уточняются по финальным
  // спрайтам художника: до них в assets/chars лежат заглушки.
  epikur: STANDING,
  wittgenstein: STANDING,
  nietzsche: STANDING,
};

/**
 * Луч света на фоне — четырёхугольник в координатах кадра: кромка у источника и дальняя кромка
 * (каждая — две точки, слева направо). В луче кружат пылинки (арт-библия, «Анимация кодом»).
 */
export interface LightShaft {
  readonly source: readonly [Point, Point];
  readonly end: readonly [Point, Point];
}

/** Лучи света: на кухне — из окна к столу и полу, в ванной — конус под лампочкой. */
export const LIGHT_SHAFTS: { readonly [B in BackgroundId]?: LightShaft } = {
  kitchen: {
    source: [{ x: 1342, y: 118 }, { x: 1450, y: 118 }],
    end: [{ x: 1020, y: 1000 }, { x: 1440, y: 1060 }],
  },
  bathroom: {
    source: [{ x: 884, y: 106 }, { x: 918, y: 106 }],
    end: [{ x: 690, y: 780 }, { x: 1110, y: 780 }],
  },
};
