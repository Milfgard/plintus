import { isOneOf } from './ids';

export const SKILL_IDS = ['logic', 'rhetoric'] as const;
export type SkillId = (typeof SKILL_IDS)[number];

/** Параметры — абсолютные значения 0–100 без уровней (контракт, раздел 2). */
export const SKILL_MIN = 0;
export const SKILL_MAX = 100;
/** Значение каждого параметра в начале игры. */
export const SKILL_START = 15;

export interface SkillInfo<K extends SkillId = SkillId> {
  readonly id: K;
  readonly name: string;
}

export const SKILLS: { readonly [K in SkillId]: SkillInfo<K> } = {
  logic: { id: 'logic', name: 'Логика' },
  rhetoric: { id: 'rhetoric', name: 'Риторика' },
};

export function isSkillId(value: string): value is SkillId {
  return isOneOf(SKILL_IDS, value);
}

/** Пометка проверки параметра перед текстом реплики: «[Логика 40]». */
export function skillCheckLabel(skill: SkillId, value: number): string {
  return `[${SKILLS[skill].name} ${value}]`;
}
