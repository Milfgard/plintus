import { readFileSync } from 'node:fs';
import path from 'node:path';
import { EventBus, type GameEvents } from '../src/core/events';
import { GameStore, type GameState } from '../src/core/state';
import { InkRunner } from '../src/narrative/InkRunner';
import type { StoryIssue } from '../src/narrative/issues';
import { SceneDriver, type SceneStep } from '../src/narrative/SceneDriver';
import { createStoryQueries } from '../src/narrative/storyQueries';
import { compileInk, type CompileOptions } from '../tools/ink/compile';
import { PROJECT_ROOT } from '../tools/ink/paths';
import { catalog } from './fixtures/catalog';

const compiled = new Map<string, string>();

/** Компилирует фикстуру (путь от корня проекта) и кэширует JSON на время прогона. */
export function compileFixture(entry: string, options: CompileOptions = {}): string {
  const key = `${entry}|${JSON.stringify(options.overrides ?? {})}`;
  const cached = compiled.get(key);
  if (cached !== undefined) return cached;
  const result = compileInk(entry, options);
  if (!result.ok) {
    throw new Error(`Фикстура ${entry} не скомпилировалась:\n${result.messages.map((m) => m.text).join('\n')}`);
  }
  compiled.set(key, result.json);
  return result.json;
}

/** Номер строки (с 1), содержащей маркер, — чтобы тесты не зависели от правок фикстур. */
export function lineOf(file: string, marker: string): number {
  const lines = readFileSync(path.join(PROJECT_ROOT, file), 'utf8').split(/\r?\n/);
  const index = lines.findIndex((line) => line.includes(marker));
  if (index < 0) throw new Error(`В ${file} нет строки с «${marker}»`);
  return index + 1;
}

export interface Harness {
  readonly store: GameStore;
  readonly events: EventBus<GameEvents>;
  readonly runner: InkRunner;
  readonly driver: SceneDriver;
  /** Проблемы сценария, о которых сообщили InkRunner и SceneDriver. */
  readonly issues: StoryIssue[];
  /** События шины в порядке рассылки. */
  readonly emitted: { type: keyof GameEvents; payload: unknown }[];
}

const EVENT_TYPES: readonly (keyof GameEvents)[] = [
  'choice:made',
  'conviction:changed',
  'composure:changed',
  'skill:changed',
  'evidence:given',
  'evidence:taken',
  'note:added',
  'flag:set',
  'dispute:started',
  'dispute:resolved',
  'dispute:ended',
  'ending',
  'sfx',
];

/** Игра в сборе, как в main.ts, но без браузера. */
export function createHarness(storyJson: string, initial?: GameState): Harness {
  const store = new GameStore(initial);
  const events = new EventBus<GameEvents>();
  const issues: StoryIssue[] = [];
  const emitted: Harness['emitted'] = [];
  for (const type of EVENT_TYPES) events.on(type, (payload) => emitted.push({ type, payload }));
  const onIssue = (issue: StoryIssue): void => {
    issues.push(issue);
  };
  const runner = new InkRunner(storyJson, createStoryQueries(store), { catalog, onIssue });
  const driver = new SceneDriver(runner, store, events, { onIssue });
  return { store, events, runner, driver, issues, emitted };
}

/** Текст строки шага; бросает, если шаг — не строка. */
export function lineText(step: SceneStep): string {
  if (step.kind !== 'line') throw new Error(`Ожидалась строка, получен шаг «${step.kind}»`);
  return step.line.text;
}

/** Проматывает строки до точки выбора или конца сцены. */
export function advanceToChoices(driver: SceneDriver, step: SceneStep = driver.step): SceneStep {
  let current = step;
  while (current.kind === 'line') current = driver.advance();
  return current;
}

/** Индекс реплики по тексту в текущей точке выбора. */
export function choiceIndex(step: SceneStep, text: string): number {
  if (step.kind !== 'choices') throw new Error(`Ожидалась точка выбора, получен шаг «${step.kind}»`);
  const choice = step.choices.find((candidate) => candidate.text === text);
  if (choice === undefined) {
    throw new Error(`Нет реплики «${text}». Есть: ${step.choices.map((c) => c.text).join(' | ')}`);
  }
  return choice.index;
}
