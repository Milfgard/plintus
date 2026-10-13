import { SKILL_IDS, SKILL_MAX, SKILLS, type SkillId } from '../../data/skills';
import { gaugeFraction } from './gauges';

export interface SkillProgress {
  readonly skill: SkillId;
  readonly name: string;
  /** Значение параметра, 0–100. */
  readonly value: number;
  /** Заполнение полосы, 0–1. */
  readonly fraction: number;
}

/** Строка навыка в HUD: значение параметра и заполнение линейки 0–100. */
export function skillProgress(skill: SkillId, value: number): SkillProgress {
  return { skill, name: SKILLS[skill].name, value, fraction: gaugeFraction(value, SKILL_MAX) };
}

/** Все параметры по порядку справочника. */
export function allSkillsProgress(skills: { readonly [K in SkillId]: number }): SkillProgress[] {
  return SKILL_IDS.map((skill) => skillProgress(skill, skills[skill]));
}
