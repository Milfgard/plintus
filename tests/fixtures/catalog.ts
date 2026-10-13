import { DEFAULT_CATALOG, type Catalog } from '../../src/data/catalog';
import type { NoteId } from '../../src/data/notes';

/**
 * Каталог фикстур: справочники игры плюс запись блокнота, на которую ссылаются фикстуры.
 * Реестр блокнота игры пока пуст (NoteId = never), поэтому id записи приводится явно —
 * только здесь, в тестовых данных.
 */
export const FIXTURE_NOTE = 'fixture_note' as NoteId;

export const catalog: Catalog = {
  ...DEFAULT_CATALOG,
  notes: [FIXTURE_NOTE],
};
