import { expect, test, type Page } from '@playwright/test';
import {
  advanceToChoices,
  advanceToLine,
  advanceToScene,
  choice,
  choices,
  chooseByKey,
  chooseSequence,
  continueFrom,
  dialog,
  expectMap,
  finishTyping,
  greet,
  hotspot,
  lineText,
  presentButton,
  presentEvidence,
  say,
  SCHOOL_NOTE,
  screenshot,
  storedSave,
  TEA_RULE,
  waitRoom,
  waitScene,
} from './helpers';
import { campaignSave, ROOM_RESIDENTS } from './saves';

/**
 * Вопросы до четвёртого тезиса Сократа: тезис 1 — вопрос и продолжение во вложенной точке,
 * тезисы 2 и 3 — по одному вопросу (по −20 за каждый засчитанный вопрос).
 */
const QUESTIONS_TO_THESIS_4 = [
  'А что такое дом, по-твоему?',
  'Тогда почему ты уверен, что твой дом здесь?',
  'Справедливо ли жить за чужой счёт, не зная, что такое справедливость?',
  'А ты остаёшься, потому что прав, или тебя ещё не спросили?',
] as const;

/** Вопрос четвёртого тезиса: после ответа Сократа — вложенная точка с продолжениями. */
const WHAT_DO_YOU_WANT = 'А чего хочешь ты: остаться или чтобы тебя кто-нибудь переспорил?';

/** Свободные вопросы, которые побеждают Сократа без параметров и улик (5 × 20). */
const SOKRAT_FREE = [
  ...QUESTIONS_TO_THESIS_4,
  WHAT_DO_YOU_WANT,
  'Разве я не первый, кто пришёл сюда без дихлофоса?',
  'А разве закон не разрешает уехать по доброй воле?',
] as const;

/**
 * Продолжение во вложенной точке четвёртого тезиса, ведущее к `coexist`: `# req:logic:65 # req:rhetoric:65`
 * и условие «не больше одной ошибки за попытку» — после второй ошибки реплики в списке нет совсем.
 */
const MEMBERSHIP = 'А если я спрошу иначе: примешь ли ты меня в общество, если я вас не выселю?';

/**
 * Второй вход в `coexist`: реплика в узле победы, когда старик уже уходит. До неё доходит любая победа,
 * в том числе на уликах, которые кончают спор раньше четвёртого тезиса. Условия те же.
 */
const MEMBERSHIP_LATE = 'Постой. А если я спрошу иначе: примешь ли ты меня в общество, если я вас не выселю?';

/** Реплика в узле победы, которая отпускает старика: концовка `all_gone`. */
const LET_GO = 'Промолчать.';

/** Нейтральное приветствие Сократа при первом визите: Убеждённость не меняется. */
const SOKRAT_GREETING = 'Сначала узнаем.';

/** Строка концовки `hero_leaves` в обоих вариантах: жилец уходит голосом Сенеки. */
const STAIRWELL = 'На лестнице дует. Вы говорите «безразлично» и слышите, чьим голосом это сказано.';

/** Все восемь ушли, игрок в комнате: щелчок по плинтусу начинает спор с Сократом. */
async function toSokrat(page: Page, save: string): Promise<void> {
  await continueFrom(page, save);
  await waitRoom(page, 'room');
  await expect(page.locator('[data-hotspot="plinth"]')).toHaveClass(/hotspot--dispute/);
  await hotspot(page, 'plinth').click();
  await waitScene(page, 'dispute');
}

/** Сохранение перед Сократом: все восемь жильцов комнат ушли. */
function sokratSave(skills: { readonly logic?: number; readonly rhetoric?: number } = {}): string {
  return campaignSave({ gone: [...ROOM_RESIDENTS], location: 'room', skills });
}

async function expectEnding(page: Page, ending: string, name: string): Promise<void> {
  await expect(page.getByTestId('ending')).toHaveAttribute('data-ending', ending);
  await expect(page.locator('.ending-heading')).toHaveText(name);
  await expect(page.getByTestId('ending-illustration')).toHaveJSProperty('complete', true);
  expect((await storedSave(page)).state.ending).toBe(ending);
}

test.describe('спор с Сократом: три концовки', () => {
  test('all_gone: Сократ побеждён вопросами', async ({ page }) => {
    await toSokrat(page, sokratSave());
    // Сцена за плинтусом: фон комнаты с наездом камеры.
    await screenshot(page, '15-plinth', 2800);
    // Первый визит: приветствие, затем справка о школе (запись в блокноте) и правило чашек.
    await greet(page, SOKRAT_GREETING);
    const opening = await advanceToChoices(page);
    expect(opening.some((line) => line.includes(`${SCHOOL_NOTE}: Сократ ничего не писал`))).toBe(true);
    expect(opening.some((line) => line.includes(TEA_RULE))).toBe(true);
    await expect(page.getByTestId('conviction-value')).toHaveText('100');
    await chooseSequence(page, SOKRAT_FREE);
    // Узел победы: старик уходит, его можно отпустить или остановить вопросом о членстве (здесь параметров не хватает).
    const farewell = await advanceToChoices(page);
    expect(farewell.some((line) => line.includes('Я знаю, что ничего не знаю.'))).toBe(true);
    await expect(presentButton(page)).toBeHidden();
    const late = choice(page, MEMBERSHIP_LATE);
    await expect(late).toBeDisabled();
    await expect(late.locator('.choice-check--unmet')).toHaveText(['[Логика 65]', '[Риторика 65]']);
    await chooseByKey(page, LET_GO);
    const lines = await advanceToScene(page, 'ending');
    expect(lines.at(-1)).toContain('Вы берёте ключ и чините кран.');
    await expectEnding(page, 'all_gone', 'Все ушли');
    expect((await storedSave(page)).state.notebook).toEqual(expect.arrayContaining(['sokrat_school', 'sokrat_won']));
    await expect(page.getByTestId('ending-retry')).toHaveCount(0);
    await screenshot(page, '16-ending-all-gone', 1600);

    // Концовка сохранена: «Продолжить» возвращает на её экран; «На титул» — на титул.
    await page.reload();
    await waitScene(page, 'title');
    await page.getByTestId('continue').click();
    await waitScene(page, 'ending');
    await page.getByTestId('ending-title').click();
    await waitScene(page, 'title');
  });

  test('hero_leaves у Сократа: две ошибки и выписка вместо вопроса → 0 из 3 → концовка → «Вернуться к последнему спору»', async ({ page }) => {
    await toSokrat(page, sokratSave());
    const composure = page.getByTestId('composure-value');
    await greet(page, SOKRAT_GREETING);
    await advanceToChoices(page);
    // Утверждения — ошибки: каждая стоит Самообладания.
    await chooseByKey(page, 'Место, где я прописан.');
    await advanceToChoices(page);
    await expect(composure).toHaveText('2 из 3');
    await chooseByKey(page, 'Место, за которое я плачу.');
    await advanceToChoices(page);
    await expect(composure).toHaveText('1 из 3');
    // Своей реплики для выписки в первом тезисе нет: она идёт через туннель улик, и вещь вместо
    // вопроса — тоже ошибка, без выбора фразы жильца. Экрана чая нет, сразу концовка.
    await expect(presentButton(page)).toBeVisible();
    await presentEvidence(page, 'Выписка из домовой книги');
    const paper = await advanceToLine(page, 'Бумага знает, что такое дом?');
    expect(paper.some((line) => line.includes('Вы разворачиваете выписку. Печать ЖЭКа видна даже в темноте.'))).toBe(true);
    await expect(choices(page)).toBeHidden();
    await expect(composure).toHaveText('0 из 3');
    const lines = await advanceToScene(page, 'ending');
    expect(lines.some((line) => line.includes('А разве тот, кто записан в книгу последним'))).toBe(true);
    // Вариант концовки — уход из-за Сократа: его вопрос вслед, без третьей чашки.
    expect(lines.some((line) => line.includes('А за свет теперь кто будет платить?'))).toBe(true);
    expect(lines.some((line) => line.includes('Третья чашка остывает'))).toBe(false);
    // На лестнице жилец говорит «безразлично» голосом Сенеки; старой строки «Дует. Безразлично.» нет.
    expect(lines.some((line) => line.includes(STAIRWELL))).toBe(true);
    expect(lines.some((line) => line.includes('Дует. Безразлично.'))).toBe(false);
    await expectEnding(page, 'hero_leaves', 'Жилец уходит');
    // Первая чашка за игру: вернуться к спору можно.
    expect((await storedSave(page)).state.defeats).toBe(1);
    await expect(page.getByTestId('ending-retry')).toHaveText('Вернуться к последнему спору');
    await screenshot(page, '17-ending-hero-leaves', 1600);

    // Концовка сохранена: «Продолжить» после перезагрузки возвращает на её экран.
    await page.reload();
    await waitScene(page, 'title');
    await page.getByTestId('continue').click();
    await waitScene(page, 'ending');

    // Возврат к последнему спору — как после чая: из текущего состояния, Ink помнит попытку.
    await page.getByTestId('ending-retry').click();
    await waitScene(page, 'dispute');
    await finishTyping(page);
    await expect(dialog(page)).toContainText('За плинтусом по-прежнему темно.');
    await expect(composure).toHaveText('3 из 3');
    await expect(page.getByTestId('conviction-value')).toHaveText('100');
    // Опыт и запись за поражение остались; концовка больше не итог — «Продолжить» ведёт в комнату.
    const save = await storedSave(page);
    expect(save.state.ending).toBeNull();
    expect(save.state.location).toBe('room');
    expect(save.state.notebook).toContain('sokrat_hint');
    expect(save.state.defeats).toBe(1);
    // Правило чашек второй раз не звучит, приветствия при повторном визите нет: сразу тезис с кнопкой
    // «Предъявить улику». Одноразовые ошибки на второй попытке исчезли.
    const reopening = await advanceToChoices(page);
    expect(reopening.some((line) => line.includes(TEA_RULE))).toBe(false);
    expect(reopening.some((line) => line.includes(SCHOOL_NOTE))).toBe(false);
    await expect(choice(page, SOKRAT_GREETING)).toHaveCount(0);
    await expect(presentButton(page)).toBeVisible();
    await expect(choice(page, 'Место, где я прописан.')).toHaveCount(0);
    await expect(choice(page, SOKRAT_FREE[0])).toBeEnabled();
  });

  test('трофеи у Сократа: вопрос — сильный ход, утверждение — ошибка; повторный показ — ошибка без хода', async ({ page }) => {
    await toSokrat(page, sokratSave());
    const composure = page.getByTestId('composure-value');
    const conviction = page.getByTestId('conviction');
    await greet(page, SOKRAT_GREETING);
    await advanceToChoices(page);

    // Тетрадь Сенеки в первом тезисе — через туннель улик: Сократ спрашивает, жилец выбирает фразу.
    // Кнопку «Предъявить улику» в этой точке не проверяем: из-за бага сценария (вложенный выбор в условной
    // ветке туннеля) к фразам примешиваются реплики тезиса — см. тест «туннель улик…» в campaign.spec.ts.
    await presentEvidence(page, '«Нравственные письма к Плинтусу»');
    await finishTyping(page);
    await expect(dialog(page)).toHaveAttribute('data-speaker', 'narrator');
    expect(await lineText(page)).toContain('Вы показываете тетрадь Сенеки.');
    const letters = await advanceToChoices(page);
    expect(letters.at(-1)).toContain('Письма к Плинтусу? И плинтус ответил?');
    await expect(choice(page, 'Нет. Адресат молчал три года.')).toBeEnabled();
    // Вопрос — ход: −25.
    await say(page, 'А разве плинтус отвечает тем, кто пишет, а не спрашивает?');
    await advanceToLine(page, 'Разве и я не молчал бы');
    await finishTyping(page);
    await expect(conviction).toHaveAttribute('data-value', '75');
    await expect(composure).toHaveText('3 из 3');
    await advanceToChoices(page);
    await expect(presentButton(page)).toBeVisible();

    // Та же тетрадь второй раз — уже не ход, а отказ «Разве ты уже не показывал мне это?»: ошибка,
    // Убеждённость не меняется.
    await presentEvidence(page, '«Нравственные письма к Плинтусу»');
    const again = await advanceToChoices(page);
    expect(again.some((line) => line.includes('Разве ты уже не показывал мне это?'))).toBe(true);
    expect(again.some((line) => line.includes('Вы показываете тетрадь Сенеки.'))).toBe(false);
    await expect(composure).toHaveText('2 из 3');
    await expect(conviction).toHaveAttribute('data-value', '75');

    // Вопросом — во второй тезис (−20).
    await chooseSequence(page, QUESTIONS_TO_THESIS_4.slice(0, 2));
    await advanceToChoices(page);
    await expect(dialog(page)).toContainText('Справедливо ли выселять того, кто никому не вредит?');
    await expect(conviction).toHaveAttribute('data-value', '55');

    // Партбилет — своя улика второго тезиса. Утверждение вместо вопроса — ошибка, Убеждённость та же.
    await presentEvidence(page, 'Партбилет товарища Рыжего');
    await finishTyping(page);
    expect(await lineText(page)).toContain('Вы кладёте у плинтуса партбилет.');
    await advanceToChoices(page);
    await expect(presentButton(page)).toBeHidden();
    await expect(choice(page, 'Товарищ Рыжий точно знал, что справедливо. Где он теперь?')).toBeEnabled();
    await say(page, 'Товарищ Рыжий знал, что справедливо, и всё равно ушёл.');
    await advanceToLine(page, 'Ты говоришь за него, а он ушёл и возразить не может.');
    await finishTyping(page);
    await expect(composure).toHaveText('1 из 3');
    await expect(conviction).toHaveAttribute('data-value', '55');
    // Ошибка возвращает в точку второго тезиса.
    await advanceToChoices(page);
    await expect(presentButton(page)).toBeVisible();
    await expect(choice(page, SOKRAT_FREE[2])).toBeEnabled();
  });

  test('coexist: продолжение о приёме в общество серое при Риторике 60 и исчезает после второй ошибки за попытку', async ({ page }) => {
    // Логика 65, Риторика 60, без ошибок: реплика видна серой с двумя пометками, недостающая выделена.
    await toSokrat(page, sokratSave({ logic: 65, rhetoric: 60 }));
    await greet(page, SOKRAT_GREETING);
    await chooseSequence(page, QUESTIONS_TO_THESIS_4);
    await advanceToChoices(page);
    // В точке тезиса 4 соседняя реплика с одной Логикой 60 открыта.
    await expect(choice(page, 'Ты знаешь, что ничего не знаешь.')).toBeEnabled();
    await expect(choice(page, MEMBERSHIP)).toHaveCount(0);
    await chooseByKey(page, WHAT_DO_YOU_WANT);
    await advanceToChoices(page);
    await expect(presentButton(page)).toBeHidden();
    const locked = choice(page, MEMBERSHIP);
    await expect(locked).toBeDisabled();
    await expect(locked.locator('.choice-check')).toHaveText(['[Логика 65]', '[Риторика 65]']);
    await expect(locked.locator('.choice-check--unmet')).toHaveText('[Риторика 65]');

    // Логика и Риторика 65, но две ошибки в первом тезисе: в той же вложенной точке реплики нет совсем.
    // Приветствие ошибкой не считается.
    await toSokrat(page, sokratSave({ logic: 65, rhetoric: 65 }));
    await greet(page, SOKRAT_GREETING);
    await advanceToChoices(page);
    await chooseByKey(page, 'Место, где я прописан.');
    await advanceToChoices(page);
    await expect(page.getByTestId('composure-value')).toHaveText('2 из 3');
    await chooseByKey(page, 'Место, за которое я плачу.');
    await advanceToChoices(page);
    await expect(page.getByTestId('composure-value')).toHaveText('1 из 3');
    await chooseSequence(page, [...QUESTIONS_TO_THESIS_4, WHAT_DO_YOU_WANT]);
    await advanceToChoices(page);
    await expect(choice(page, SOKRAT_FREE[5])).toBeEnabled();
    await expect(choice(page, MEMBERSHIP)).toHaveCount(0);
  });

  test('coexist: Логика и Риторика 65 и одна ошибка → приём в общество', async ({ page }) => {
    await toSokrat(page, sokratSave({ logic: 65, rhetoric: 65 }));
    // Грубоватое «Выселять.» — не ошибка: счётчик ошибок за попытку оно не трогает.
    await greet(page, 'Выселять.');
    await advanceToChoices(page);
    await chooseByKey(page, 'Место, где я прописан.');
    await advanceToChoices(page);
    await chooseSequence(page, [...QUESTIONS_TO_THESIS_4, WHAT_DO_YOU_WANT]);
    await advanceToChoices(page);
    const open = choice(page, MEMBERSHIP);
    await expect(open).toBeEnabled();
    await expect(open.locator('.choice-check')).toHaveText(['[Логика 65]', '[Риторика 65]']);
    await expect(open.locator('.choice-check--unmet')).toHaveCount(0);
    await chooseByKey(page, MEMBERSHIP);
    const lines = await advanceToScene(page, 'ending');
    expect(lines.some((line) => line.includes('Кто за то, чтобы принять жильца в действительные члены общества?'))).toBe(true);
    // На собрании все девять, включая слабых полемистов.
    expect(lines.some((line) => line.includes('Эпикур принёс сухари.'))).toBe(true);
    expect(lines.at(-1)).toContain('Кандидатом в члены общества единогласно записан дезинсектор.');
    await expectEnding(page, 'coexist', 'Сосуществование');
    await expect(page.getByTestId('ending-retry')).toHaveCount(0);
    await screenshot(page, '18-ending-coexist', 1600);
  });

  test('all_gone при 65/65 → «Попробовать диспут с Сократом ещё раз» → вторая победа → вопрос вслед → coexist', async ({ page }) => {
    test.setTimeout(240_000);
    await toSokrat(page, sokratSave({ logic: 65, rhetoric: 65 }));
    await greet(page, SOKRAT_GREETING);
    await chooseSequence(page, SOKRAT_FREE);
    await advanceToChoices(page);
    await expect(choice(page, MEMBERSHIP_LATE)).toBeEnabled();
    await chooseByKey(page, LET_GO);
    await advanceToScene(page, 'ending');
    await expectEnding(page, 'all_gone', 'Все ушли');
    // Параметров хватает на «Сосуществование»: переиграть можно только последний диспут.
    const retry = page.getByTestId('ending-retry');
    await expect(retry).toHaveText('Попробовать диспут с Сократом ещё раз');
    await screenshot(page, '16b-ending-all-gone-retry', 1600);
    await retry.click();
    await waitScene(page, 'dispute');
    await finishTyping(page);
    await expect(dialog(page)).toContainText('За плинтусом по-прежнему темно.');
    await expect(page.getByTestId('conviction-value')).toHaveText('100');
    // Старик снова за плинтусом: концовка и флаг ухода сняты, победа и её опыт остались.
    const save = await storedSave(page);
    expect(save.state.ending).toBeNull();
    expect(save.state.flags).not.toContain('sokrat_gone');
    expect(save.state.skills).toEqual({ logic: 70, rhetoric: 70 });
    // Вторая попытка без единой ошибки: вопрос вслед уходящему ведёт к приёму в общество.
    await chooseSequence(page, SOKRAT_FREE);
    await advanceToChoices(page);
    await chooseByKey(page, MEMBERSHIP_LATE);
    const lines = await advanceToScene(page, 'ending');
    expect(lines.some((line) => line.includes('Старик останавливается на самом краю плинтуса'))).toBe(true);
    await expectEnding(page, 'coexist', 'Сосуществование');
    expect((await storedSave(page)).state.flags).not.toContain('sokrat_gone');
  });
});

test.describe('три чашки чая', () => {
  test('три поражения (капитуляция, три ловушки, капитуляция) → hero_leaves «Третья чашка остывает…» без возврата к спору', async ({ page }) => {
    test.setTimeout(360_000);
    await continueFrom(page, campaignSave({ location: 'kitchen' }));
    await waitRoom(page, 'kitchen');
    const composure = page.getByTestId('composure-value');

    // Чашка 1: Сенека, капитуляция в третьем тезисе.
    await hotspot(page, 'sink').click();
    await waitScene(page, 'dispute');
    await greet(page);
    await chooseSequence(page, [
      'Раз вам всё едино, решать буду я. Решаю: вы переезжаете.',
      'Вас ничто не обязывает. Поэтому решаю я.',
      'Ваши суждения тоже в вашей власти. Сочтите переезд благом.',
      'Так сочтите.',
      'Знаете, вы правы. Дом там, где спокойно.',
    ]);
    await advanceToScene(page, 'defeat');
    await expect(page.getByTestId('defeat-cups')).toHaveText('Чашка 1 из 3');
    await page.getByTestId('defeat-retry').click();

    // Чашка 2: снова Сенека, три ловушки — Самообладание 3 → 0; третья — во вложенной точке.
    await waitScene(page, 'dispute');
    await advanceToChoices(page);
    await chooseByKey(page, 'А мне вот не безразлично!');
    await advanceToChoices(page);
    await expect(composure).toHaveText('2 из 3');
    await chooseByKey(page, 'Под раковиной сыро. Какой же это дворец?');
    await advanceToChoices(page);
    await expect(composure).toHaveText('1 из 3');
    await chooseSequence(page, ['Раз вам всё едино, решать буду я. Решаю: вы переезжаете.', 'Тогда что вас обязывает остаться?']);
    await advanceToLine(page, 'Я остаюсь по природе, как вода течёт вниз.');
    await expect(composure).toHaveText('0 из 3');
    await advanceToScene(page, 'defeat');
    await expect(page.getByTestId('defeat-cups')).toHaveText('Чашка 2 из 3');
    expect((await storedSave(page)).state.defeats).toBe(2);
    // Две чашки на карте.
    await page.getByTestId('defeat-leave').click();
    await waitRoom(page, 'kitchen');
    await page.keyboard.press('Escape');
    await waitScene(page, 'map');
    await expectMap(page, { cups: 2, evicted: 0 });
    await screenshot(page, '30-map-two-cups');

    // Чашка 3: Рыжий, капитуляция в третьем тезисе. Экрана чая нет — жилец уходит.
    await page.getByTestId('map-room-kitchen').click();
    await waitRoom(page, 'kitchen');
    await hotspot(page, 'stove').click();
    await waitScene(page, 'dispute');
    // Первый визит к Рыжему — с приветствием и справкой о школе. Правило чашек уже звучало перед спором
    // с Сенекой: перед Рыжим его нет.
    await greet(page, 'Добрый вечер. Я насчёт плиты.');
    const opening = await advanceToChoices(page);
    expect(opening.some((line) => line.includes('Он представляется: товарищ Рыжий'))).toBe(true);
    expect(opening.some((line) => line.includes(`${SCHOOL_NOTE}, что марксизм учит`))).toBe(true);
    expect(opening.some((line) => line.includes(TEA_RULE))).toBe(false);
    await chooseByKey(page, 'Ни то ни другое. Кухня принадлежит тому, кто её моет.');
    await chooseSequence(page, [
      'Зато ежедневный. В три смены, если считать посуду.',
      'Прежде чем голосовать: кто считает голоса?',
      'Кто в комиссии?',
      'Значит, четыре тысячи голосов — это вы, посчитанный четыре тысячи раз.',
      'Ладно. Пусть кухня переходит к массам.',
    ]);
    const lines = await advanceToScene(page, 'ending');
    expect(lines.some((line) => line.includes('Вы идёте пить чай.'))).toBe(true);
    expect(lines.some((line) => line.includes('Третья чашка остывает на столе.'))).toBe(true);
    // Уход не через Сократа: его реплики в концовке нет. Строка про лестницу — та же, что в варианте с Сократом.
    expect(lines.some((line) => line.includes('А за свет теперь кто будет платить?'))).toBe(false);
    expect(lines.some((line) => line.includes(STAIRWELL))).toBe(true);
    await expectEnding(page, 'hero_leaves', 'Жилец уходит');
    // Третья чашка — уход окончательный: вернуться к спору нельзя, только титул.
    await expect(page.getByTestId('ending-retry')).toHaveCount(0);
    await expect(page.getByTestId('ending-title')).toHaveText('На титул');
    const save = await storedSave(page);
    expect(save.state.defeats).toBe(3);
    expect(save.state.notebook).toEqual(expect.arrayContaining(['seneca_school', 'seneca_lost', 'ryzhiy_school', 'ryzhiy_lost']));
    await screenshot(page, '19-ending-three-cups', 1600);

    // И после перезагрузки: «Продолжить» ведёт на тот же экран без возврата; с титула — только новая игра.
    await page.reload();
    await waitScene(page, 'title');
    await page.getByTestId('continue').click();
    await waitScene(page, 'ending');
    await expect(page.getByTestId('ending')).toHaveAttribute('data-ending', 'hero_leaves');
    await expect(page.getByTestId('ending-retry')).toHaveCount(0);
    await page.getByTestId('ending-title').click();
    await waitScene(page, 'title');
    await expect(page.getByTestId('new-game')).toBeVisible();
  });
});
