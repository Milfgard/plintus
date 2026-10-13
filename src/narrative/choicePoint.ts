import type { EvidenceId } from '../data/evidence';
import type { ChoiceView } from './InkRunner';
import type { StoryIssue } from './issues';

function describe(choices: readonly ChoiceView[]): string {
  return choices.map((choice) => `«${choice.text}»`).join(', ');
}

/**
 * Видна ли кнопка «Предъявить улику» (контракт, раздел 4): только в точке выбора, где есть
 * реплики предъявления, — в диспуте и вне его. Во вложенных точках диспута (реплики-продолжения
 * `+ +` / `* *`) их нет, и кнопки там нет.
 */
export function canPresentAt(choices: readonly ChoiceView[]): boolean {
  return choices.some((choice) => choice.present !== null);
}

/**
 * Проверка точки выбора по правилам контракта (раздел 4): хотя бы одна свободная
 * реплика (без req и без present); если есть present:<улика>, нужен и present:*;
 * одна улика — одна реплика предъявления. Сюда же попадают ошибки тегов реплик.
 * Обязательный present:* в точках выбора верхнего уровня диспута здесь не проверяется:
 * по выборам Ink не отличить основную точку от вложенной, это правило проверяет
 * статическая проверка сценария по дереву разбора (present_missing, tools/ink/staticCheck.ts).
 */
export function validateChoicePoint(choices: readonly ChoiceView[]): StoryIssue[] {
  const issues: StoryIssue[] = choices.flatMap((choice) => choice.issues);

  const free = choices.filter((choice) => choice.requirements.length === 0 && choice.present === null);
  if (free.length === 0) {
    issues.push({
      severity: 'error',
      code: 'no_free_choice',
      message: `В точке выбора нет реплики без req и без present — игрок может застрять. Реплики: ${describe(choices)}`,
    });
  }

  const presented = new Set<string>();
  let fallbacks = 0;
  for (const choice of choices) {
    const target = choice.present;
    if (target === null) continue;
    if (target.kind === 'any') {
      fallbacks += 1;
      continue;
    }
    if (presented.has(target.evidence)) {
      issues.push({
        severity: 'error',
        code: 'duplicate_present',
        message: `В точке выбора две реплики # present:${target.evidence}`,
      });
    }
    presented.add(target.evidence);
  }

  if (fallbacks > 1) {
    issues.push({ severity: 'error', code: 'duplicate_present', message: 'В точке выбора две реплики # present:*' });
  }
  if (presented.size > 0 && fallbacks === 0) {
    issues.push({
      severity: 'error',
      code: 'present_without_fallback',
      message: `Есть реплики предъявления (${[...presented].map((id) => `present:${id}`).join(', ')}), но нет # present:*`,
    });
  }

  return issues;
}

export interface PresentResolution {
  readonly choice: ChoiceView;
  /** exact — реплика именно для этой улики; fallback — реплика `present:*`. */
  readonly match: 'exact' | 'fallback';
}

/**
 * Какая реплика сработает при предъявлении улики: `present:<улика>`, иначе `present:*`.
 * null — предъявить нечего (в исправном сценарии при наличии present так не бывает).
 * Серые реплики (невыполненный req) не срабатывают.
 */
export function resolvePresent(choices: readonly ChoiceView[], evidence: EvidenceId): PresentResolution | null {
  const available = choices.filter((choice) => !choice.locked);
  const exact = available.find((choice) => choice.present?.kind === 'evidence' && choice.present.evidence === evidence);
  if (exact !== undefined) return { choice: exact, match: 'exact' };
  const fallback = available.find((choice) => choice.present?.kind === 'any');
  return fallback === undefined ? null : { choice: fallback, match: 'fallback' };
}

/** Реплики, которые показываются списком: реплики предъявления скрыты. */
export function listedChoices(choices: readonly ChoiceView[]): readonly ChoiceView[] {
  return choices.filter((choice) => choice.present === null);
}
