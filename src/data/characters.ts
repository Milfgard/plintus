import { isOneOf } from './ids';
import { ROOM_IDS, type RoomId } from './rooms';
import { SKILL_IDS, SKILLS, type SkillId } from './skills';

/**
 * Тараканы-оппоненты. Новые id дописываются в конец: порядок списка читает конвейер арта
 * (tools/art/common.py) и по номеру в нём подбирает внешность заглушек. Порядок для игрока
 * (легенда карты) — по комнатам, см. PHILOSOPHERS_BY_ROOM.
 */
export const PHILOSOPHER_IDS = [
  'seneca',
  'ryzhiy',
  'diogen',
  'berkeley',
  'sartrakan',
  'sokrat',
  'epikur',
  'wittgenstein',
  'nietzsche',
] as const;
export type PhilosopherId = (typeof PHILOSOPHER_IDS)[number];

export interface PhilosopherInfo {
  /** Комната, где живёт таракан и идёт диспут с ним (GDD, «Оппоненты»). */
  readonly room: RoomId;
  /** Короткое имя для подписей интерфейса: отметки на плане квартиры. */
  readonly shortName: string;
  /** Где именно живёт: «под раковиной» — для экспликации на плане. */
  readonly lair: string;
}

export const PHILOSOPHERS: { readonly [K in PhilosopherId]: PhilosopherInfo } = {
  seneca: { room: 'kitchen', shortName: 'Сенека', lair: 'под раковиной' },
  ryzhiy: { room: 'kitchen', shortName: 'Рыжий', lair: 'за плитой' },
  diogen: { room: 'bathroom', shortName: 'Диоген', lair: 'в мыльнице' },
  berkeley: { room: 'bathroom', shortName: 'Беркли', lair: 'за зеркалом' },
  sartrakan: { room: 'room', shortName: 'Сартракан', lair: 'за ковром' },
  sokrat: { room: 'plinth', shortName: 'Сократ', lair: 'за плинтусом' },
  // На фоне кухни хлебницы не видно: она задвинута в щель между столом и холодильником (хотспот breadbox).
  epikur: { room: 'kitchen', shortName: 'Эпикур', lair: 'в хлебнице, задвинутой за холодильник' },
  wittgenstein: { room: 'bathroom', shortName: 'Витгенштейн', lair: 'в шве кафеля у крана' },
  nietzsche: { room: 'room', shortName: 'Ницше', lair: 'в серванте, за сервизом' },
};

/** Тараканы в порядке комнат (ROOM_IDS), внутри комнаты — в порядке PHILOSOPHER_IDS; босс за плинтусом — последний. */
export const PHILOSOPHERS_BY_ROOM: readonly PhilosopherId[] = ROOM_IDS.flatMap((room) =>
  PHILOSOPHER_IDS.filter((id) => PHILOSOPHERS[id].room === room),
);

/** Босс: живёт за плинтусом, спор с ним открывается после ухода остальных (GDD, «Оппоненты»). */
export const BOSS: PhilosopherId = 'sokrat';

/** Все, кроме босса, — жильцы комнат квартиры: их уходы открывают комнату и плинтус. */
export const ROOM_PHILOSOPHERS: readonly PhilosopherId[] = PHILOSOPHER_IDS.filter((id) => id !== BOSS);

/** Флаг, который узел `<id>_win` ставит при уходе таракана (контракт, раздел 6). */
export type GoneFlag = `${PhilosopherId}_gone`;

export function goneFlag(philosopher: PhilosopherId): GoneFlag {
  return `${philosopher}_gone`;
}

/** Внутренний голос параметра: `voice_<параметр>`. У каждого параметра из SKILL_IDS он есть автоматически. */
export type VoiceId = `voice_${SkillId}`;

export function voiceId<K extends SkillId>(skill: K): `voice_${K}` {
  return `voice_${skill}`;
}

export const VOICE_IDS: readonly VoiceId[] = SKILL_IDS.map(voiceId);

export type SpeakerId = 'narrator' | 'hero' | PhilosopherId | VoiceId;
export const SPEAKER_IDS: readonly SpeakerId[] = ['narrator', 'hero', ...PHILOSOPHER_IDS, ...VOICE_IDS];

/** Говорящий по умолчанию, если у строки нет тега `speaker`. */
export const DEFAULT_SPEAKER: SpeakerId = 'narrator';

export type CharacterInfo =
  | { readonly kind: 'narrator'; readonly name: string }
  | { readonly kind: 'hero'; readonly name: string }
  | { readonly kind: 'philosopher'; readonly name: string }
  | { readonly kind: 'voice'; readonly name: string; readonly skill: SkillId };

/** Голоса подписаны названием параметра: «Логика». */
const VOICES = Object.fromEntries(
  SKILL_IDS.map((skill): [VoiceId, CharacterInfo] => [voiceId(skill), { kind: 'voice', name: SKILLS[skill].name, skill }]),
) as { readonly [K in VoiceId]: CharacterInfo };

export const CHARACTERS: { readonly [K in SpeakerId]: CharacterInfo } = {
  narrator: { kind: 'narrator', name: 'Рассказчик' },
  // Реплики жильца подписаны так, как игрок их читает: это говорит он сам.
  hero: { kind: 'hero', name: 'Вы' },
  seneca: { kind: 'philosopher', name: 'Сенека Прусакович' },
  ryzhiy: { kind: 'philosopher', name: 'товарищ Рыжий' },
  diogen: { kind: 'philosopher', name: 'Диоген из Слива' },
  berkeley: { kind: 'philosopher', name: 'Беркли Усатый' },
  sartrakan: { kind: 'philosopher', name: 'Жан-Поль Сартракан' },
  sokrat: { kind: 'philosopher', name: 'Тараканий Сократ' },
  epikur: { kind: 'philosopher', name: 'Эпикур Хлебницкий' },
  wittgenstein: { kind: 'philosopher', name: 'Витгенштейн Кафельный' },
  nietzsche: { kind: 'philosopher', name: 'Ницше Сервантский' },
  ...VOICES,
};

export const EMOTION_IDS = ['calm', 'smug', 'shaken', 'defeated'] as const;
export type EmotionId = (typeof EMOTION_IDS)[number];

/** Эмоция оппонента в начале диспута, пока сценарий её не сменил. */
export const DEFAULT_EMOTION: EmotionId = 'calm';

export const EMOTIONS: { readonly [K in EmotionId]: { readonly name: string } } = {
  calm: { name: 'спокоен' },
  smug: { name: 'самодоволен' },
  shaken: { name: 'потрясён' },
  defeated: { name: 'повержен' },
};

export function isPhilosopherId(value: string): value is PhilosopherId {
  return isOneOf(PHILOSOPHER_IDS, value);
}

export function isSpeakerId(value: string): value is SpeakerId {
  return isOneOf(SPEAKER_IDS, value);
}

export function isEmotionId(value: string): value is EmotionId {
  return isOneOf(EMOTION_IDS, value);
}
