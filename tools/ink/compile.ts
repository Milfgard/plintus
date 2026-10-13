import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Compiler, CompilerOptions } from 'inkjs/full';
import type { Story as ParsedStory } from 'inkjs/compiler/Parser/ParsedHierarchy/Story';
import type { ErrorType } from 'inkjs/engine/Error';
import { PROJECT_ROOT } from './paths.ts';

export type InkMessageSeverity = 'error' | 'warning' | 'info';

export interface SourceLocation {
  /** Путь относительно корня проекта, через «/». */
  readonly file: string | null;
  readonly line: number | null;
}

export interface InkMessage extends SourceLocation {
  readonly severity: InkMessageSeverity;
  readonly text: string;
}

export interface CompileOptions {
  /** Корень, относительно которого ищутся и печатаются файлы. По умолчанию — корень проекта. */
  readonly rootDir?: string;
  /** Подмена содержимого файлов (ключ — путь относительно rootDir через «/»). Для тестов. */
  readonly overrides?: Readonly<Record<string, string>>;
}

export type CompileResult =
  | {
      readonly ok: true;
      /** JSON скомпилированного сюжета для inkjs. */
      readonly json: string;
      /** Дерево разбора — для статической проверки. */
      readonly parsed: ParsedStory;
      readonly messages: readonly InkMessage[];
      /** Переводит имя файла из отладочных данных компилятора в путь относительно корня. */
      readonly resolveFile: (name: string | null) => string | null;
    }
  | { readonly ok: false; readonly messages: readonly InkMessage[] };

/** Значения enum ErrorType из inkjs (в публичной сборке enum не экспортируется). */
const INK_AUTHOR: ErrorType.Author = 0;
const INK_WARNING: ErrorType.Warning = 1;

const MESSAGE_PATTERN = /^(?:RUNTIME )?(?:ERROR|WARNING|TODO): (?:'([^']*)' )?line (\d+): ([\s\S]*)$/;

/** Метка порядка байтов UTF-8, которую оставляют некоторые редакторы Windows. */
const BYTE_ORDER_MARK = 0xfeff;

function stripBom(text: string): string {
  return text.charCodeAt(0) === BYTE_ORDER_MARK ? text.slice(1) : text;
}

function toPosix(value: string): string {
  return value.replace(/\\/g, '/');
}

/**
 * Компилирует сюжет с поддержкой INCLUDE. Пути в INCLUDE, как и в Ink, считаются
 * от папки корневого файла. Ошибки и предупреждения возвращаются с файлом и строкой.
 */
export function compileInk(entry: string, options: CompileOptions = {}): CompileResult {
  const rootDir = options.rootDir ?? PROJECT_ROOT;
  const overrides = options.overrides ?? {};
  const entryRelative = toPosix(path.isAbsolute(entry) ? path.relative(rootDir, entry) : entry);
  const baseDir = path.posix.dirname(entryRelative);
  const resolveName = (name: string): string => path.posix.normalize(path.posix.join(baseDir, toPosix(name)));
  const resolveFile = (name: string | null): string | null => (name === null ? null : resolveName(name));

  const readSource = (relative: string): string => {
    const override = overrides[relative];
    if (override !== undefined) return override;
    const absolute = path.join(rootDir, relative);
    if (!existsSync(absolute)) throw new Error(`файл не найден: ${relative}`);
    return stripBom(readFileSync(absolute, 'utf8')).replace(/\r\n?/g, '\n');
  };

  const messages: InkMessage[] = [];
  const onMessage = (raw: string, type: ErrorType): void => {
    const severity: InkMessageSeverity = type === INK_AUTHOR ? 'info' : type === INK_WARNING ? 'warning' : 'error';
    const match = MESSAGE_PATTERN.exec(raw);
    if (match === null) {
      messages.push({ severity, file: null, line: null, text: raw });
      return;
    }
    const [, file, line, text] = match;
    messages.push({
      severity,
      file: file === undefined ? entryRelative : resolveName(file),
      line: Number(line),
      text: (text ?? raw).trim(),
    });
  };

  let source: string;
  try {
    source = readSource(entryRelative);
  } catch (error) {
    return {
      ok: false,
      messages: [{ severity: 'error', file: entryRelative, line: null, text: (error as Error).message }],
    };
  }

  const fileHandler = {
    ResolveInkFilename: (filename: string): string => resolveName(filename),
    LoadInkFileContents: (filename: string): string => readSource(filename),
  };
  const compiler = new Compiler(
    source,
    new CompilerOptions(path.posix.basename(entryRelative), [], false, onMessage, fileHandler),
  );

  try {
    const story = compiler.Compile();
    const json = story.ToJson();
    if (typeof json !== 'string' || messages.some((message) => message.severity === 'error')) {
      return { ok: false, messages };
    }
    return { ok: true, json, parsed: compiler.parsedStory, messages, resolveFile };
  } catch (error) {
    if (!messages.some((message) => message.severity === 'error')) {
      messages.push({ severity: 'error', file: entryRelative, line: null, text: (error as Error).message });
    }
    return { ok: false, messages };
  }
}

const SEVERITY_LABEL: { readonly [K in InkMessageSeverity]: string } = {
  error: 'ошибка',
  warning: 'предупреждение',
  info: 'заметка',
};

export function formatLocation(location: SourceLocation | null): string {
  if (location === null || location.file === null) return '';
  return location.line === null ? location.file : `${location.file}:${location.line}`;
}

export function formatInkMessage(message: InkMessage): string {
  const where = formatLocation(message);
  return `${SEVERITY_LABEL[message.severity]}${where === '' ? '' : ` ${where}`}: ${message.text}`;
}

/** Записывает файл, только если содержимое изменилось (не будит наблюдателей Vite зря). */
export function writeIfChanged(file: string, content: string): boolean {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return false;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content, 'utf8');
  return true;
}
