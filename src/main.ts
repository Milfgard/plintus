import '@fontsource/pt-serif/400.css';
import '@fontsource/pt-serif/400-italic.css';
import '@fontsource/pt-serif/700.css';
import '@fontsource/underdog/400.css';
import './styles/index.css';
import storyUrl from './generated/story.json?url';
import { SoundBoard } from './audio/SoundBoard';
import { WebAudioOutput } from './audio/WebAudioOutput';
import { EventBus, type GameEvents } from './core/events';
import { DEFAULT_SAVE_KEY, MemoryStorage, SaveSlot, type KeyValueStorage } from './core/save';
import { GameStore } from './core/state';
import { ART_DIR } from './data/art';
import { Game } from './game/Game';
import { InkRunner } from './narrative/InkRunner';
import type { StoryIssue } from './narrative/issues';
import { SceneDriver } from './narrative/SceneDriver';
import { createStoryQueries } from './narrative/storyQueries';
import { missingArt } from './render/assets';
import { PixiApp } from './render/PixiApp';

function openStorage(): KeyValueStorage {
  try {
    const storage = window.localStorage;
    storage.getItem(DEFAULT_SAVE_KEY);
    return storage;
  } catch (error) {
    console.warn('localStorage недоступен: сохранения и настройка звука будут жить до перезагрузки страницы', error);
    return new MemoryStorage();
  }
}

async function loadStory(): Promise<string> {
  const response = await fetch(storyUrl);
  if (!response.ok) throw new Error(`Не удалось загрузить сюжет: HTTP ${response.status}`);
  return response.text();
}

/** Шрифты интерфейса до первого кадра: иначе титул мелькнёт запасным шрифтом. */
async function loadFonts(): Promise<void> {
  const sample = 'Критика чистого плинтуса';
  await Promise.all([
    document.fonts.load('400 32px "PT Serif"', sample),
    document.fonts.load('italic 400 32px "PT Serif"', sample),
    document.fonts.load('700 32px "PT Serif"', sample),
    document.fonts.load('400 32px "Underdog"', sample),
  ]);
}

/** Контракт: ошибки сценария в игре не останавливают сюжет, а пишутся в консоль. */
function reportIssue(issue: StoryIssue): void {
  if (issue.severity === 'error') console.error(`[сюжет] ${issue.message}`);
  else console.warn(`[сюжет] ${issue.message}`);
}

function showFatal(host: HTMLElement, error: unknown): void {
  console.error(error);
  const message = document.createElement('pre');
  message.className = 'fatal';
  message.textContent = `Игра не запустилась.\n${error instanceof Error ? error.message : String(error)}`;
  host.replaceChildren(message);
}

async function bootstrap(host: HTMLElement): Promise<void> {
  const missing = missingArt();
  if (missing.length > 0) {
    throw new Error(`Нет файлов арта (${missing.length}): ${missing.map((path) => `${ART_DIR}/${path}`).join(', ')}.\nЗапустите npm run art:placeholders`);
  }
  const [pixi, storyJson] = await Promise.all([PixiApp.create(host), loadStory(), loadFonts()]);

  const store = new GameStore();
  const events = new EventBus<GameEvents>();
  const storage = openStorage();
  const sound = new SoundBoard({ events, storage, output: new WebAudioOutput(window) });
  const runner = new InkRunner(storyJson, createStoryQueries(store), { onIssue: reportIssue });
  const driver = new SceneDriver(runner, store, events, { onIssue: reportIssue });
  const game = new Game({
    pixi,
    store,
    events,
    driver,
    saves: new SaveSlot(storage),
    sound,
    // Отладка: адрес с `?hotspots` показывает области хотспотов поверх фонов комнат.
    debug: { hotspots: new URLSearchParams(window.location.search).has('hotspots') },
    onFatal: (error) => showFatal(host, error),
  });
  await game.start();
}

const host = document.querySelector<HTMLElement>('#app');
if (host === null) throw new Error('В index.html нет контейнера #app');

bootstrap(host).catch((error: unknown) => showFatal(host, error));
