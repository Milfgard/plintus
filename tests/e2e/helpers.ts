import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page } from '@playwright/test';
import type { SkillId } from '../../src/data/skills';
import { ROOM_RESIDENTS, SAVE_KEY } from './saves';

const SCREENSHOTS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'screenshots');

/**
 * Точка, где указатель не задевает интерфейс (логические 1380, 400 при окне 1600×900): в диспуте —
 * над портретом, в комнатах — места без хотспотов (кухонное окно, кафель ванной, стена между полкой
 * и шкафом), на карте — легенда. Кадры без подсветки наведения.
 */
const NEUTRAL_POINTER = { x: 1150, y: 333 } as const;

/** Чашек чая за игру до концовки `hero_leaves` (src/data/balance.ts, DEFEATS_LIMIT). */
export const CUPS_LIMIT = 3;

/** Жильцов комнат на карте: «Выселено N из 8». Сократ за плинтусом в этот счёт не входит. */
export const RESIDENTS_TOTAL = ROOM_RESIDENTS.length;

/** Строка правила трёх чашек: её показывают перед первым спором, один раз за игру. */
export const TEA_RULE = 'Правило вы установили себе сами';

/** Справка о школе таракана во вступлении первого визита; с ней в блокнот ложится запись `<id>_school`. */
export const SCHOOL_NOTE = 'Из «Философского словаря» вы помните';

/** Реплик в выборе приветствия: первый визит к любому жильцу начинается с пяти. */
export const GREETINGS_COUNT = 5;

/** Подсказка в окне диалога. */
export const DIALOG_HINT = 'пробел или щелчок — дальше';

export function frame(page: Page): Locator {
  return page.locator('.stage-frame');
}

export function dialog(page: Page): Locator {
  return page.getByTestId('dialog');
}

/** Подпись говорящего над строкой; у рассказчика её нет. */
export function speakerName(page: Page): Locator {
  return dialog(page).locator('.dialog-name');
}

/**
 * Кнопка «Предъявить улику»: есть в точке выбора тезиса; нет в выборе приветствия и во вложенной
 * точке-продолжении (в том числе в выборе фразы, с которой жилец предъявляет улику).
 */
export function presentButton(page: Page): Locator {
  return page.getByTestId('present');
}

export function choices(page: Page): Locator {
  return page.getByTestId('choices');
}

/** Реплика в списке по фрагменту текста (пометка «[Логика 40]» — часть текста кнопки). */
export function choice(page: Page, text: string): Locator {
  return choices(page).locator('.choice', { hasText: text });
}

/** Ошибки страницы и консоли: в чистом прогоне их нет. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

/** Дождаться сцены и конца перехода (занавес открыт). */
export async function waitScene(page: Page, name: string): Promise<void> {
  await expect(frame(page)).toHaveAttribute('data-scene', name, { timeout: 30_000 });
  await expect(frame(page)).toHaveAttribute('data-transition', 'false', { timeout: 30_000 });
}

/**
 * Полный текст текущей строки, включая ещё не допечатанную часть
 * (она в DOM, но скрыта: innerText её не видит).
 */
export async function lineText(page: Page): Promise<string> {
  return (await page.locator('.dialog-text').textContent()) ?? '';
}

/** Допечатать текущую строку (пробел во время печати) и дождаться готовности. */
export async function finishTyping(page: Page): Promise<void> {
  if ((await dialog(page).getAttribute('data-state')) === 'typing') await page.keyboard.press('Space');
  await expect(dialog(page)).toHaveAttribute('data-state', 'ready');
}

/**
 * Нажимать «дальше», пока не выполнится условие. Каждое нажатие ждёт отклика:
 * новой строки, списка реплик или начала смены сцены, — поэтому строки не проскакивают.
 * Возвращает тексты пройденных строк.
 */
export async function advanceUntil(page: Page, done: () => Promise<boolean>, limit = 80): Promise<string[]> {
  const passed: string[] = [];
  for (let step = 0; step < limit; step += 1) {
    if ((await frame(page).getAttribute('data-transition')) === 'true') {
      await expect(frame(page)).toHaveAttribute('data-transition', 'false', { timeout: 30_000 });
    }
    if (await done()) return passed;
    await finishTyping(page);
    passed.push(await lineText(page));
    const line = await dialog(page).getAttribute('data-line');
    await page.keyboard.press('Space');
    await expect
      .poll(async () =>
        (await choices(page).isVisible()) ||
        (await frame(page).getAttribute('data-transition')) === 'true' ||
        (await dialog(page).getAttribute('data-line')) !== line ||
        // Осмотр поверх комнаты кончился: окно диалога убрано, сцена та же.
        !(await dialog(page).isVisible()),
      )
      .toBe(true);
  }
  throw new Error(`Условие не наступило за ${limit} нажатий «дальше». Последние строки: ${passed.slice(-3).join(' | ')}`);
}

/** «Дальше» до строки, содержащей фрагмент. */
export function advanceToLine(page: Page, fragment: string): Promise<string[]> {
  return advanceUntil(page, async () => (await lineText(page)).includes(fragment));
}

export function advanceToChoices(page: Page): Promise<string[]> {
  return advanceUntil(page, () => choices(page).isVisible());
}

export async function advanceToScene(page: Page, name: string): Promise<string[]> {
  const passed = await advanceUntil(page, async () => (await frame(page).getAttribute('data-scene')) === name);
  await waitScene(page, name);
  return passed;
}

/** Выбрать реплику по тексту: клавишей с её номером (проверяет и клавиатуру, и нумерацию). */
export async function chooseByKey(page: Page, text: string): Promise<void> {
  const item = choice(page, text);
  await expect(item).toBeEnabled();
  const hotkey = await item.getAttribute('data-hotkey');
  if (hotkey === null) throw new Error(`У реплики «${text}» нет клавиши`);
  await page.keyboard.press(hotkey);
  await expect(choices(page)).toBeHidden();
}

/**
 * Выбрать реплику и проверить, что эха нет: следующая строка — уже ответ сюжета, а не выбранный текст
 * строкой жильца под подписью «Вы».
 */
export async function say(page: Page, text: string): Promise<void> {
  await chooseByKey(page, text);
  if (!(await dialog(page).isVisible())) return;
  await finishTyping(page);
  expect(await lineText(page)).not.toBe(`— ${text}`);
  expect(await lineText(page)).not.toBe(text);
}

/**
 * Реплики по очереди: перед каждой — «дальше» до списка. Реплика тезиса и её продолжение во вложенной
 * точке идут подряд, как их выбирает игрок.
 */
export async function chooseSequence(page: Page, texts: readonly string[]): Promise<void> {
  for (const text of texts) {
    await advanceToChoices(page);
    await chooseByKey(page, text);
  }
}

/**
 * Первый визит к жильцу: после вступительных строк — выбор приветствия из пяти реплик.
 * Это точка выбора вступления, кнопки «Предъявить улику» в ней нет. После выбора сразу ответ таракана,
 * эха реплики нет; без `text` выбирается первая в списке. Возвращает строки до выбора.
 * При повторном визите приветствия нет: там этот хелпер не нужен.
 */
export async function greet(page: Page, text?: string): Promise<string[]> {
  const before = await advanceToChoices(page);
  await expect(choices(page).locator('.choice')).toHaveCount(GREETINGS_COUNT);
  await expect(presentButton(page)).toBeHidden();
  const greeting = text ?? (await choices(page).locator('.choice-body').first().textContent()) ?? '';
  if (greeting === '') throw new Error('В выборе приветствия нет реплик');
  await say(page, greeting);
  return before;
}

/** Предъявить улику: кнопка «Предъявить улику» → выбор в панели → «Предъявить». */
export async function presentEvidence(page: Page, evidenceName: string): Promise<void> {
  await presentButton(page).click();
  const panel = page.locator('.panel--inventory');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: evidenceName, exact: true }).click();
  await panel.getByTestId('present-confirm').click();
  await expect(panel).toBeHidden();
  await expect(choices(page)).toBeHidden();
}

/** Скриншот всего окна после того, как улягутся анимации. `hover: false` — указатель не трогать (кадр с подсветкой). */
export async function screenshot(page: Page, name: string, settleMs = 900, hover = false): Promise<void> {
  if (!hover) await page.mouse.move(NEUTRAL_POINTER.x, NEUTRAL_POINTER.y);
  await page.waitForTimeout(settleMs);
  await page.screenshot({ path: path.join(SCREENSHOTS, `${name}.png`) });
}

/**
 * Подготовить состояние: сохранение в localStorage (сохранение перед Сократом стирается), титул,
 * «Продолжить». `query` — параметры адреса, например `?hotspots`.
 */
export async function continueFrom(page: Page, save: string, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await waitScene(page, 'title');
  await page.evaluate(([key, value]) => {
    localStorage.clear();
    localStorage.setItem(key, value);
  }, [SAVE_KEY, save] as const);
  await page.reload();
  await waitScene(page, 'title');
  await page.getByTestId('continue').click();
}

/** Сохранение из localStorage: что именно записала игра. */
export async function storedSave(page: Page): Promise<{
  state: {
    location: string;
    ending: string | null;
    inventory: string[];
    flags: string[];
    notebook: string[];
    defeats: number;
    skills: Record<SkillId, number>;
  };
}> {
  const text = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
  if (text === null) throw new Error('Сохранения нет');
  return JSON.parse(text) as Awaited<ReturnType<typeof storedSave>>;
}

/** Дождаться сцены комнаты. */
export async function waitRoom(page: Page, room: string): Promise<void> {
  await waitScene(page, 'room');
  await expect(page.locator('.scene--room')).toHaveAttribute('data-room', room);
}

export function hotspot(page: Page, id: string): Locator {
  return page.getByTestId(`hotspot-${id}`);
}

/** Осмотр поверх комнаты: щелчок по хотспоту и «дальше» до конца узла. Возвращает строки. */
export async function inspect(page: Page, id: string): Promise<string[]> {
  await hotspot(page, id).click();
  await expect(dialog(page)).toBeVisible();
  const lines = await advanceUntil(page, async () => !(await dialog(page).isVisible()));
  await expect(page.locator('.hotspots')).not.toHaveClass(/hotspots--busy/);
  return lines;
}

/**
 * Карта квартиры: план и легенда без таблицы площадей (подписей «м²» нет нигде). В шапке —
 * «Выселено N из 8»; в легенде «Прописаны» — восемь жильцов комнат, убывшие отмечены, а Сократ
 * добавляется девятой строкой, когда ушли все восемь и щель за плинтусом открыта. Под списком —
 * выпитые чашки чая.
 */
export async function expectMap(page: Page, { cups, evicted }: { readonly cups: number; readonly evicted: number }): Promise<void> {
  const map = page.getByTestId('map');
  await expect(map).toBeVisible();
  await expect(map.locator('table')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('м²');
  await expect(page.getByTestId('map-evicted')).toHaveText(`Выселено ${evicted} из ${RESIDENTS_TOTAL}`);
  const legend = map.locator('.map-legend');
  await expect(legend.locator('.map-legend-title')).toHaveText('Прописаны');
  const bossShown = evicted === RESIDENTS_TOTAL;
  await expect(legend.locator('.map-resident')).toHaveCount(RESIDENTS_TOTAL + (bossShown ? 1 : 0));
  await expect(legend.locator('.map-resident--gone')).toHaveCount(evicted);
  await expect(legend.locator('.map-resident[data-resident="sokrat"]')).toHaveCount(bossShown ? 1 : 0);
  await expect(page.getByTestId('tea-count')).toHaveText(`Чашек чая: ${cups} из ${CUPS_LIMIT}`);
}

/** Открыть панель «Блокнот» кнопкой в углу. Возвращает лист панели. */
export async function openNotebook(page: Page): Promise<Locator> {
  await page.getByTestId('hud-notebook').click();
  const panel = page.locator('.panel--notebook');
  await expect(panel).toBeVisible();
  return panel;
}

/** Названия навыков в блоке HUD. */
const SKILL_NAMES: Readonly<Record<SkillId, string>> = { logic: 'Логика', rhetoric: 'Риторика' };

/**
 * Навыки в ряду кнопок HUD (панели «Навыки» нет): у каждого имя, линейка 0–100, заполненная
 * до значения, и число.
 */
export async function expectHudSkills(page: Page, values: Readonly<Record<SkillId, number>>): Promise<void> {
  const block = page.getByTestId('hud-skills');
  await expect(block).toBeVisible();
  await expect(block.locator('.hud-skill')).toHaveCount(2);
  for (const [skill, value] of Object.entries(values) as [SkillId, number][]) {
    await expect(page.getByTestId(`hud-skill-${skill}`)).toHaveText(String(value));
    const row = block.locator(`.hud-skill[data-skill="${skill}"]`);
    await expect(row.locator('.hud-skill-name')).toHaveText(SKILL_NAMES[skill]);
    const style = (await row.locator('.hud-skill-fill').getAttribute('style')) ?? '';
    const width = Number.parseFloat(/width:\s*([\d.]+)%/.exec(style)?.[1] ?? 'NaN');
    expect(width).toBeCloseTo(value, 3);
  }
}
