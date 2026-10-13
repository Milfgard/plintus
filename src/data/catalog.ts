import {
  EMOTION_IDS,
  PHILOSOPHER_IDS,
  SPEAKER_IDS,
  type EmotionId,
  type PhilosopherId,
  type SpeakerId,
} from './characters';
import { ENDING_IDS, type EndingId } from './endings';
import { EVIDENCE_IDS, STARTING_INVENTORY, type EvidenceId } from './evidence';
import { NOTE_IDS, type NoteId } from './notes';
import { ROOM_IDS, type RoomId } from './rooms';
import { SKILL_IDS, type SkillId } from './skills';

/**
 * Набор допустимых идентификаторов, по которому парсер тегов и проверка
 * сценария сверяют id. В игре всегда используется DEFAULT_CATALOG; тесты
 * и фикстуры могут подставить расширенный (например, с записями блокнота).
 */
export interface Catalog {
  readonly skills: readonly SkillId[];
  readonly speakers: readonly SpeakerId[];
  readonly philosophers: readonly PhilosopherId[];
  readonly emotions: readonly EmotionId[];
  readonly evidence: readonly EvidenceId[];
  readonly startingInventory: readonly EvidenceId[];
  readonly notes: readonly NoteId[];
  readonly endings: readonly EndingId[];
  readonly rooms: readonly RoomId[];
}

export const DEFAULT_CATALOG: Catalog = {
  skills: SKILL_IDS,
  speakers: SPEAKER_IDS,
  philosophers: PHILOSOPHER_IDS,
  emotions: EMOTION_IDS,
  evidence: EVIDENCE_IDS,
  startingInventory: STARTING_INVENTORY,
  notes: NOTE_IDS,
  endings: ENDING_IDS,
  rooms: ROOM_IDS,
};
