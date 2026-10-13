import { EventBus, type GameEvents } from '../../src/core/events';
import { DEFAULT_SAVE_KEY, MemoryStorage, SaveSlot } from '../../src/core/save';
import { createInitialState, GameStore } from '../../src/core/state';
import { goneFlag, type PhilosopherId } from '../../src/data/characters';
import { EVIDENCE, EVIDENCE_IDS, type EvidenceId } from '../../src/data/evidence';
import type { LocationId } from '../../src/data/rooms';
import { SKILL_START, type SkillId } from '../../src/data/skills';
import { InkRunner } from '../../src/narrative/InkRunner';
import { SceneDriver } from '../../src/narrative/SceneDriver';
import { createStoryQueries } from '../../src/narrative/storyQueries';
import { compileInk } from '../../tools/ink/compile';
import { DEFAULT_ENTRY } from '../../tools/ink/paths';

/** Ключ автосохранения в localStorage. */
export const SAVE_KEY = DEFAULT_SAVE_KEY;

/**
 * Все восемь жильцов комнат, без Сократа: их уход открывает щель за плинтусом. Список задан
 * явно, а не взят из src/data: тест сверяет игру с сюжетом, а не справочник с самим собой.
 */
export const ROOM_RESIDENTS = [
  'seneca',
  'ryzhiy',
  'diogen',
  'berkeley',
  'sartrakan',
  'epikur',
  'wittgenstein',
  'nietzsche',
] as const satisfies readonly PhilosopherId[];

export interface CampaignSetup {
  /** Ушедшие философы: флаг `<id>_gone` и их трофей в инвентаре — в игре они появляются вместе. */
  readonly gone?: readonly PhilosopherId[];
  readonly location?: LocationId;
  /** Значения параметров, 0–100; не заданные остаются стартовыми (15). */
  readonly skills?: { readonly logic?: number; readonly rhetoric?: number };
  /** Найденные в комнатах улики. */
  readonly evidence?: readonly EvidenceId[];
}

let storyJson: string | null = null;

function story(): string {
  if (storyJson !== null) return storyJson;
  const compiled = compileInk(DEFAULT_ENTRY);
  if (!compiled.ok) throw new Error(`Сюжет не скомпилировался:\n${compiled.messages.map((m) => m.text).join('\n')}`);
  storyJson = compiled.json;
  return storyJson;
}

/**
 * Сохранение кампании для подготовки состояния в браузере: настоящий сюжет и движок, как в игре,
 * вступление пройдено, дальше — заданные уходы, навыки, улики и место игрока. Сид порядка реплик — 0:
 * реплики в порядке сценария, как в ink/*.ink.
 */
export function campaignSave(setup: CampaignSetup = {}): string {
  const store = new GameStore(createInitialState(0));
  const events = new EventBus<GameEvents>();
  const driver = new SceneDriver(new InkRunner(story(), createStoryQueries(store)), store, events);
  let step = driver.start('intro');
  while (step.kind === 'line') step = driver.advance();
  if (step.kind !== 'done') throw new Error('Вступление должно заканчиваться без выбора');

  const gone = setup.gone ?? [];
  store.batch(() => {
    for (const philosopher of gone) {
      store.setFlag(goneFlag(philosopher));
      const trophy = EVIDENCE_IDS.find((id) => {
        const source = EVIDENCE[id].source;
        return source.kind === 'trophy' && source.from === philosopher;
      });
      if (trophy !== undefined) store.giveEvidence(trophy);
    }
    for (const evidence of setup.evidence ?? []) store.giveEvidence(evidence);
    for (const [skill, value] of Object.entries(setup.skills ?? {}) as [SkillId, number][]) {
      if (value !== SKILL_START) store.changeSkill(skill, value - SKILL_START);
    }
    store.setLocation(setup.location ?? 'map');
  });

  const storage = new MemoryStorage();
  new SaveSlot(storage).save(driver.checkpoint);
  const text = storage.getItem(SAVE_KEY);
  if (text === null) throw new Error('Сохранение не записалось');
  return text;
}
