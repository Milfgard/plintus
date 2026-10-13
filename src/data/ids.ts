/**
 * Проверка, что строка — один из идентификаторов справочника.
 * Сужает тип до объединения допустимых id.
 */
export function isOneOf<const T extends string>(ids: readonly T[], value: string): value is T {
  return (ids as readonly string[]).includes(value);
}

/** Имена флагов, звуков и прочих свободных id: латиница в нижнем регистре, snake_case. */
export const SNAKE_CASE_ID = /^[a-z][a-z0-9_]*$/;

export function isSnakeCaseId(value: string): boolean {
  return SNAKE_CASE_ID.test(value);
}
