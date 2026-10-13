/**
 * Проблемы сценария, обнаруженные во время исполнения. В игре они пишутся в консоль
 * и не останавливают сюжет; обходчик сценария (`npm run ink:check`) превращает
 * ошибки в провал проверки.
 */
export type StoryIssueSeverity = 'error' | 'warning';

export type StoryIssueCode =
  /** Тег не прошёл валидатор: неизвестный ключ, id, неверные аргументы. */
  | 'invalid_tag'
  /** Тег шкалы или эмоции вне диспута. */
  | 'tag_outside_dispute'
  /** `dispute:start` во время идущего диспута. */
  | 'dispute_already_active'
  /** `dispute:end` без диспута. */
  | 'no_active_dispute'
  /** `give` улики, которая уже есть. */
  | 'evidence_duplicate'
  /** `take` улики, которой нет. */
  | 'evidence_missing'
  /** Внешняя функция вызвана с неверным аргументом. */
  | 'invalid_external_call'
  /** В точке выбора нет ни одной реплики без `req` и без `present`. */
  | 'no_free_choice'
  /** Есть `present:<улика>`, но нет `present:*`: кнопка видна, а остальные улики предъявить некуда. */
  | 'present_without_fallback'
  /** Две реплики предъявления одной и той же улики в одной точке выбора. */
  | 'duplicate_present'
  /** Сцена дошла до конца внутри диспута без `dispute:end`. */
  | 'dispute_not_ended'
  /** Первая строка узла диспута не начинает диспут с этим персонажем. */
  | 'dispute_start_missing'
  /** Предупреждение рантайма inkjs. */
  | 'ink_warning'
  /** Исключение при исполнении сюжета (ошибка inkjs, отсутствующий узел). */
  | 'runtime_error';

export interface StoryIssue {
  readonly severity: StoryIssueSeverity;
  readonly code: StoryIssueCode;
  readonly message: string;
}

export type IssueSink = (issue: StoryIssue) => void;
