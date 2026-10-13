import type { GameEvents } from '../../core/events';
import { EVIDENCE, type EvidenceId } from '../../data/evidence';
import { noteInfo } from '../../data/notes';
import { SKILLS, type SkillId } from '../../data/skills';
import { formatDelta } from './gauges';

export type NoticeKind = 'skill' | 'evidence' | 'evidenceTaken' | 'note';

/** Уведомление интерфейса о разовом игровом событии. */
export interface Notice {
  readonly kind: NoticeKind;
  readonly title: string;
  readonly text: string;
  readonly skill: SkillId | null;
  readonly evidence: EvidenceId | null;
}

/** События шины, о которых интерфейс сообщает уведомлением. */
export type NoticeEvent = 'skill:changed' | 'evidence:given' | 'evidence:taken' | 'note:added';

export const NOTICE_EVENTS: readonly NoticeEvent[] = ['skill:changed', 'evidence:given', 'evidence:taken', 'note:added'];

const BUILDERS: { readonly [K in NoticeEvent]: (payload: GameEvents[K]) => Notice } = {
  'skill:changed': ({ skill, delta }) => ({
    kind: 'skill',
    title: 'Навык',
    // «Логика +5», «Риторика −3» — с типографским минусом, как у шкал диспута.
    text: `${SKILLS[skill].name} ${formatDelta(delta)}`,
    skill,
    evidence: null,
  }),
  'evidence:given': ({ evidence }) => ({
    kind: 'evidence',
    title: 'Получена улика',
    text: EVIDENCE[evidence].name,
    skill: null,
    evidence,
  }),
  'evidence:taken': ({ evidence }) => ({
    kind: 'evidenceTaken',
    title: 'Улика отдана',
    text: EVIDENCE[evidence].name,
    skill: null,
    evidence,
  }),
  'note:added': ({ note }) => ({
    kind: 'note',
    title: 'Запись в блокноте',
    text: noteInfo(note).title,
    skill: null,
    evidence: null,
  }),
};

export function noticeFor<K extends NoticeEvent>(type: K, payload: GameEvents[K]): Notice {
  const build: (payload: GameEvents[K]) => Notice = BUILDERS[type];
  return build(payload);
}
