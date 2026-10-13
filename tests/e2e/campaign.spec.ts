import { expect, test } from '@playwright/test';
import {
  advanceToChoices,
  advanceToLine,
  advanceToScene,
  advanceUntil,
  choice,
  choices,
  chooseByKey,
  collectErrors,
  continueFrom,
  dialog,
  DIALOG_HINT,
  expectHudSkills,
  expectMap,
  finishTyping,
  greet,
  GREETINGS_COUNT,
  hotspot,
  inspect,
  lineText,
  openNotebook,
  presentButton,
  presentEvidence,
  say,
  SCHOOL_NOTE,
  screenshot,
  speakerName,
  storedSave,
  TEA_RULE,
  waitRoom,
  waitScene,
} from './helpers';
import { campaignSave } from './saves';

/**
 * Свободный путь к победе над Сенекой без параметров и улик: в каждом тезисе реплика и, после ответа
 * таракана, её продолжение во вложенной точке выбора (30 + 30 + 40).
 */
const SENECA_FREE = [
  ['Раз вам всё едино, решать буду я. Решаю: вы переезжаете.', 'Вас ничто не обязывает. Поэтому решаю я.'],
  ['Ваши суждения тоже в вашей власти. Сочтите переезд благом.', 'Так сочтите.'],
  ['Везде — значит, и на лестничной клетке. Там вы тоже будете дома.', 'Вам безразлично.'],
] as const;

/** Реплика первого тезиса с порогом Логики 20: при старте (15) она серая. */
const SENECA_LOGIC_20 = 'Из «безразлично» не следует «остаюсь». Из него не следует ничего.';

/**
 * Приветствия Сенеки при первом визите: без эффекта, два вежливых (−5 Убеждённости), начитанное
 * (+1 Риторике) и грубое (+5 Убеждённости, но не выше 100).
 */
const SENECA_GREETINGS = {
  neutral: 'Гражданин, вы живёте под моей раковиной.',
  apology: 'Добрый вечер. Простите, что беспокою вас дома.',
  reader: 'Я читал ваши письма. То есть не ваши, но всё же.',
  polite: 'Добрый вечер. Это, кажется, моя простыня.',
  rude: 'Вылезайте оттуда немедленно.',
} as const;

test.describe('кампания: кухня и Сенека', () => {
  test('вступление → карта → осмотр кухни (улика, опыт) → правило чашек перед спором → победа над Сенекой → кухня → карта и навыки в HUD', async ({ page }) => {
    const errors = collectErrors(page);

    await page.goto('/');
    await waitScene(page, 'title');
    await screenshot(page, '01-title');
    await expect(page.getByTestId('title-credit')).toHaveText('Основано на событиях игры Любы Старцевой');
    await page.getByTestId('new-game').click();
    await waitScene(page, 'story');
    await finishTyping(page);
    await expect(dialog(page)).toContainText('Вы возвращаетесь из отпуска');
    // Подсказка в окне диалога: как перейти к следующей строке.
    await expect(dialog(page).locator('.dialog-next')).toHaveText(DIALOG_HINT);
    await screenshot(page, '02-intro');
    // Реплика жильца в сюжете подписана «Вы».
    const beforeHero = await advanceToLine(page, 'Хорошо. Будем разговаривать.');
    await expect(dialog(page)).toHaveAttribute('data-speaker', 'hero');
    await expect(speakerName(page)).toHaveText('Вы');
    const intro = [...beforeHero, ...(await advanceToScene(page, 'map'))];
    // Правила трёх чашек во вступлении нет: его рассказывают перед первым спором.
    expect(intro.some((line) => line.includes(TEA_RULE))).toBe(false);
    expect(intro.some((line) => line.includes('три промаха'))).toBe(false);
    // Автосохранение после вступления: игрок на карте, параметры стартовые.
    const started = await storedSave(page);
    expect(started.state.location).toBe('map');
    expect(started.state.skills).toEqual({ logic: 15, rhetoric: 15 });
    expect(started.state.defeats).toBe(0);
    await expect(page.getByTestId('map-room-room')).toBeDisabled();
    await expect(page.locator('.plan-resident[data-resident="seneca"]')).toHaveAttribute('data-status', 'present');
    await expect(page.locator('.plan-resident[data-resident="epikur"]')).toHaveAttribute('data-status', 'present');
    // Таблицы площадей нет; «Выселено 0 из 8», в легенде восемь прописанных и чашки чая.
    await expectMap(page, { cups: 0, evicted: 0 });
    // Навыки всегда на виду в ряду кнопок: кнопки и панели «Навыки» нет.
    await expectHudSkills(page, { logic: 15, rhetoric: 15 });
    await expect(page.locator('.panel--skills')).toHaveCount(0);
    await screenshot(page, '03-map');

    await page.getByTestId('map-room-kitchen').click();
    await waitRoom(page, 'kitchen');
    expect((await storedSave(page)).state.location).toBe('kitchen');
    // На кухне спорят двое: Сенека под раковиной и Эпикур в хлебнице за холодильником.
    await expect(page.locator('[data-hotspot="sink"]')).toHaveClass(/hotspot--dispute/);
    await expect(page.locator('[data-hotspot="breadbox"]')).toHaveClass(/hotspot--dispute/);
    await screenshot(page, '04-kitchen');

    // Осмотр поверх комнаты: +5 Риторике за радиоточку, улика из холодильника; сцена не меняется.
    const radio = await inspect(page, 'radio');
    expect(radio.some((line) => line.includes('Радиоточка.'))).toBe(true);
    await expect(page.getByTestId('notices')).toContainText('Риторика +5');
    // Блок навыков в HUD обновился сразу, без панели.
    await expectHudSkills(page, { logic: 15, rhetoric: 20 });
    await hotspot(page, 'fridge').click();
    await advanceToLine(page, 'Плательщик один');
    await finishTyping(page);
    await expect(page.getByTestId('notices')).toContainText('Квитанция ЖКХ');
    await expect(page.locator('.stage-frame')).toHaveAttribute('data-scene', 'room');
    await screenshot(page, '06-inspection');
    await advanceUntil(page, async () => !(await dialog(page).isVisible()));
    // Автосохранение после осмотра.
    const inspected = await storedSave(page);
    expect(inspected.state.inventory).toContain('zhkh_receipt');
    expect(inspected.state.skills.rhetoric).toBe(20);
    // Повторный осмотр — другой текст, улика второй раз не выдаётся.
    const again = await inspect(page, 'fridge');
    expect(again.join(' ')).toContain('сыр');

    // Диспут: щелчок по раковине, где живёт Сенека.
    await hotspot(page, 'sink').click();
    await waitScene(page, 'dispute');
    const conviction = page.getByTestId('conviction');
    // Первый визит: строка рассказчика, затем выбор приветствия из пяти реплик — кнопки «Предъявить улику» нет.
    const greeting = await advanceToChoices(page);
    expect(greeting).toHaveLength(1);
    expect(greeting[0]).toContain('сидит таракан, завёрнутый в обрывок простыни');
    await expect(choices(page).locator('.choice')).toHaveCount(GREETINGS_COUNT);
    for (const greeting of Object.values(SENECA_GREETINGS)) await expect(choice(page, greeting)).toBeEnabled();
    // Новая игра перемешивает порядок реплик, но клавиши 1–5 всегда идут по порядку показа.
    expect(await choices(page).locator('.choice').evaluateAll((items) => items.map((item) => item.getAttribute('data-hotkey')))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
    await expect(presentButton(page)).toBeHidden();
    await screenshot(page, '39-dispute-greeting');
    // Нейтральное приветствие Убеждённость не трогает.
    await say(page, SENECA_GREETINGS.neutral);
    await advanceToLine(page, 'Я живу согласно природе. Раковина — обстоятельство.');
    await finishTyping(page);
    await expect(conviction).toHaveAttribute('data-value', '100');
    // Правило трёх чашек — перед первым спором: после представления и справки о школе, прямо перед тезисом.
    const opening = await advanceToLine(page, TEA_RULE);
    expect(opening.some((line) => line.includes('Он представляется: Сенека Прусакович'))).toBe(true);
    expect(opening.at(-1)).toContain(`${SCHOOL_NOTE}: стоики делили мир`);
    // Справка о школе ложится в блокнот: уведомление «Запись в блокноте».
    const schoolNotice = page.getByTestId('notices').locator('.notice', { hasText: 'Школа: стоицизм' });
    await expect(schoolNotice).toContainText('Запись в блокноте');
    await finishTyping(page);
    expect(await lineText(page)).toContain('три промаха в споре, и вы идёте пить чай');
    await screenshot(page, '35-tea-rule');
    const thesis = await advanceToChoices(page);
    expect(thesis).toHaveLength(2);
    expect(thesis[1]).toContain('Мудрецу безразлично, где жить.');
    await expect(page.getByTestId('conviction-value')).toHaveText('100');
    await expect(page.getByTestId('composure-value')).toHaveText('3 из 3');
    // В точке выбора тезиса кнопка «Предъявить улику» есть.
    await expect(presentButton(page)).toBeVisible();

    // Эха нет: после выбора сразу отвечает Сенека, строки «Вы» с выбранным текстом не бывает.
    await chooseByKey(page, SENECA_FREE[0][0]);
    await finishTyping(page);
    await expect(dialog(page)).toHaveAttribute('data-speaker', 'seneca');
    await expect(dialog(page)).not.toContainText(SENECA_FREE[0][0]);
    await expect(conviction).toHaveAttribute('data-value', '100');
    await screenshot(page, '07-choice-answer');
    // Вторую реплику игрок выбирает во вложенной точке: кнопки «Предъявить улику» там нет.
    const answer = [await lineText(page), ...(await advanceToChoices(page))];
    expect(answer.some((line) => line.includes('Переезд относится к безразличному. Но безразличное ни к чему не обязывает.'))).toBe(true);
    expect(answer.some((line) => line.includes(SENECA_FREE[0][0]))).toBe(false);
    await expect(conviction).toHaveAttribute('data-value', '100');
    await expect(presentButton(page)).toBeHidden();
    await expect(choice(page, SENECA_FREE[0][1])).toBeEnabled();
    await screenshot(page, '34-dispute-nested-choice');
    await say(page, SENECA_FREE[0][1]);
    await advanceToLine(page, 'Сенека открывает рот');
    await expect(conviction).toHaveAttribute('data-value', '70');

    // Второй тезис: снова точка тезиса с кнопкой, затем продолжение без неё.
    await advanceToChoices(page);
    await expect(presentButton(page)).toBeVisible();
    await say(page, SENECA_FREE[1][0]);
    await advanceToChoices(page);
    await expect(presentButton(page)).toBeHidden();
    await say(page, SENECA_FREE[1][1]);
    await advanceToLine(page, 'Счёл. Неприятно, но счёл.');
    await expect(conviction).toHaveAttribute('data-value', '40');

    await advanceToChoices(page);
    await say(page, SENECA_FREE[2][0]);
    await advanceToChoices(page);
    await say(page, SENECA_FREE[2][1]);
    const won = await advanceToScene(page, 'room');
    expect(won.some((line) => line.includes('Он повторяет это ещё дважды'))).toBe(true);
    expect(won.some((line) => line.includes('Таракан уходит в вентиляцию'))).toBe(true);

    // После победы — обратно на кухню; раковина — уже осмотр опустевшего места.
    await waitRoom(page, 'kitchen');
    await expect(page.locator('[data-hotspot="sink"]')).not.toHaveClass(/hotspot--dispute/);
    const after = await storedSave(page);
    expect(after.state.flags).toContain('seneca_gone');
    expect(after.state.inventory).toContain('seneca_letters');
    // В блокноте справка о школе из вступления и вывод после победы.
    expect(after.state.notebook).toEqual(expect.arrayContaining(['seneca_school', 'seneca_won']));
    // Победа: +5 к обоим параметрам. Риторика уже 20 после радиоточки.
    expect(after.state.skills).toEqual({ logic: 20, rhetoric: 25 });
    const sink = await inspect(page, 'sink');
    expect(sink[0]).toContain('Под раковиной пусто');
    await screenshot(page, '08-kitchen-after-win');

    // «Продолжить» возвращает в комнату, где игрок был.
    await page.reload();
    await waitScene(page, 'title');
    await page.getByTestId('continue').click();
    await waitRoom(page, 'kitchen');

    // На карте Сенека отмечен убывшим: «Выселено 1 из 8»; поражений не было.
    await page.keyboard.press('Escape');
    await waitScene(page, 'map');
    await expect(page.locator('.plan-resident[data-resident="seneca"]')).toHaveAttribute('data-status', 'gone');
    await expectMap(page, { cups: 0, evicted: 1 });

    // Навыки в HUD: два параметра числом и линейкой; подсказка о пометках «[Логика 40]» — при наведении.
    await expectHudSkills(page, { logic: 20, rhetoric: 25 });
    await expect(page.getByTestId('hud-skills')).toHaveAttribute('title', /\[Логика 40\]/);
    await screenshot(page, '27-hud-skills', 600);

    // Панель «Блокнот»: справка о стоицизме и приём, которым Сенеку убедили.
    const notebook = await openNotebook(page);
    await expect(notebook.locator('.note-title')).toContainText(['Приём: доведение до абсурда', 'Школа: стоицизм']);
    await expect(notebook).toContainText('Остальное они называли безразличным.');
    await page.keyboard.press('Escape');
    await expect(notebook).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('грубое приветствие, ловушка, выписка во втором тезисе и капитуляция → «Вы ушли пить чай», чашка 1 из 3 → «В комнату» и снова к спору без приветствия и правила чашек', async ({ page }) => {
    await continueFrom(page, campaignSave({ location: 'kitchen' }));
    await waitRoom(page, 'kitchen');
    await hotspot(page, 'sink').click();
    await waitScene(page, 'dispute');
    const composure = page.getByTestId('composure-value');
    const conviction = page.getByTestId('conviction');

    // Грубое приветствие: Убеждённости +5, но выше 100 она не растёт.
    await greet(page, SENECA_GREETINGS.rude);
    await advanceToLine(page, 'Крик — суждение о громкости.');
    await finishTyping(page);
    await expect(conviction).toHaveAttribute('data-value', '100');
    await expect(composure).toHaveText('3 из 3');
    // Первый спор в этой игре: правило чашек звучит перед тезисом.
    const opening = await advanceToChoices(page);
    expect(opening.some((line) => line.includes(SCHOOL_NOTE))).toBe(true);
    expect(opening.some((line) => line.includes(TEA_RULE))).toBe(true);
    // Ловушка: спор с посылкой. Самообладание −1, Убеждённости +10 (но выше 100 она не растёт).
    await say(page, 'А мне вот не безразлично!');
    await advanceToChoices(page);
    await expect(composure).toHaveText('2 из 3');
    await expect(conviction).toHaveAttribute('data-value', '100');
    // Ловушка одноразовая: в списке её больше нет.
    await expect(choice(page, 'А мне вот не безразлично!')).toHaveCount(0);

    await say(page, SENECA_FREE[0][0]);
    await advanceToChoices(page);
    await say(page, SENECA_FREE[0][1]);
    await advanceToChoices(page);
    await expect(conviction).toHaveAttribute('data-value', '70');
    // На втором тезисе выписка — своя улика тезиса. Текст выбора-предъявления строкой жильца не звучит.
    await expect(presentButton(page)).toBeVisible();
    await presentEvidence(page, 'Выписка из домовой книги');
    await finishTyping(page);
    await expect(dialog(page)).toHaveAttribute('data-speaker', 'narrator');
    expect(await lineText(page)).toContain('Вы разворачиваете выписку из домовой книги.');
    // Сам жилец ничего не говорит: фразу, с которой он показывает выписку, игрок выбирает во вложенной точке.
    await advanceToChoices(page);
    await expect(presentButton(page)).toBeHidden();
    await expect(choices(page).locator('.choice')).toHaveCount(2);
    await expect(choice(page, 'Вот. Здесь написано, что квартира моя.')).toBeEnabled();
    // Сильный довод звучит строкой жильца, под подписью «Вы».
    await say(page, 'Мудрец не привязан ни к чему внешнему. А у вас постоянная регистрация.');
    // Сенека претерпевает штамп; добить его можно только продолжением во второй вложенной точке — без кнопки.
    const stamp = await advanceToChoices(page);
    expect(stamp.some((line) => line.includes('Я его претерпеваю.'))).toBe(true);
    await expect(conviction).toHaveAttribute('data-value', '70');
    await expect(presentButton(page)).toBeHidden();
    await expect(choice(page, 'Я могу помочь вам выписаться.')).toBeEnabled();
    await say(page, 'Претерпевайте по другому адресу.');
    await advanceToChoices(page);
    await expect(conviction).toHaveAttribute('data-value', '30');
    await expect(dialog(page)).toContainText('Но мудрец везде дома.');

    // Капитуляция в третьем тезисе: поражение сразу, хотя Самообладание ещё есть.
    await say(page, 'Знаете, вы правы. Дом там, где спокойно.');
    const lines = await advanceToScene(page, 'defeat');
    expect(lines.some((line) => line.includes('Вы идёте пить чай'))).toBe(true);
    const card = page.locator('.card');
    await expect(card).toContainText('Вы ушли пить чай');
    await expect(page.getByTestId('defeat-cups')).toHaveText('Чашка 1 из 3');
    // Иллюстрация «чай» в рамке слева от листа, как у концовок.
    await expect(page.getByTestId('card-illustration')).toHaveJSProperty('complete', true);
    // Запись с разбором поражения.
    await expect(card).toContainText('Принять посылку и довести');
    await expect(page.getByTestId('defeat-retry')).toHaveText('Вернуться к спору');
    await expect(page.getByTestId('defeat-leave')).toHaveText('В комнату');
    await screenshot(page, '09-defeat');
    // Поражение сохранено: чашка и запись; параметры за поражение не падают.
    const save = await storedSave(page);
    expect(save.state.defeats).toBe(1);
    expect(save.state.notebook).toContain('seneca_lost');
    expect(save.state.skills).toEqual({ logic: 15, rhetoric: 15 });

    await page.getByTestId('defeat-leave').click();
    await waitRoom(page, 'kitchen');
    // На карте — первая чашка.
    await page.keyboard.press('Escape');
    await waitScene(page, 'map');
    await expectMap(page, { cups: 1, evicted: 0 });
    await page.getByTestId('map-room-kitchen').click();
    await waitRoom(page, 'kitchen');

    // Сенека на месте; повторный спор — второй вход в узел, Самообладание снова полное.
    await hotspot(page, 'sink').click();
    await waitScene(page, 'dispute');
    await finishTyping(page);
    await expect(dialog(page)).toContainText('Под раковиной ничего не изменилось.');
    await expect(composure).toHaveText('3 из 3');
    await expect(choices(page)).toBeHidden();
    // Правило чашек рассказывают один раз за игру: на второй попытке его нет. Приветствия и справки
    // о школе при повторном визите тоже нет: первый же выбор — тезис, с кнопкой «Предъявить улику».
    const reopening = await advanceToChoices(page);
    expect(reopening.some((line) => line.includes(TEA_RULE))).toBe(false);
    expect(reopening.some((line) => line.includes(SCHOOL_NOTE))).toBe(false);
    expect(reopening.at(-1)).toContain('Мудрецу безразлично, где жить.');
    await expect(choice(page, SENECA_GREETINGS.neutral)).toHaveCount(0);
    await expect(presentButton(page)).toBeVisible();
    // Ink помнит одноразовые реплики: использованной ловушки на второй попытке нет, свободная на месте.
    await expect(choice(page, 'А мне вот не безразлично!')).toHaveCount(0);
    await expect(choice(page, SENECA_FREE[0][0])).toBeEnabled();
  });

  test('неожиданные улики: слабая фраза к борной кислоте −5, будильник сбивает Убеждённость, тапок и повторный будильник стоят Самообладания', async ({ page }) => {
    await continueFrom(page, campaignSave({ location: 'kitchen', evidence: ['alarm_clock', 'slipper', 'boric_acid'] }));
    await waitRoom(page, 'kitchen');
    await hotspot(page, 'sink').click();
    await waitScene(page, 'dispute');
    const composure = page.getByTestId('composure-value');
    const conviction = page.getByTestId('conviction');

    await greet(page);
    await advanceToChoices(page);
    // В первом тезисе своих улик нет, но кнопка «Предъявить улику» видна: любая улика что-то вызывает.
    await expect(presentButton(page)).toBeVisible();

    // Борная кислота через туннель улик: после строки рассказчика — выбор фразы жильца (сильная и слабая).
    // Кнопку «Предъявить улику» в этой точке здесь не проверяем: из-за бага сценария к фразам жильца
    // примешиваются реплики тезиса (см. тест «туннель улик…» ниже, помечен как известный сбой).
    // Слабая фраза снимает только 5.
    await presentEvidence(page, 'Банка борной кислоты');
    await finishTyping(page);
    await expect(dialog(page)).toHaveAttribute('data-speaker', 'narrator');
    expect(await lineText(page)).toContain('Вы ставите рядом с сифоном банку борной кислоты.');
    await advanceToChoices(page);
    await expect(choice(page, 'Из санэпидстанции передали. Сказали, вы поймёте.')).toBeEnabled();
    await say(page, 'Это яд. Просто чтобы вы знали.');
    await advanceToLine(page, 'Смерть — не зло, я писал об этом сорок страниц.');
    await finishTyping(page);
    await expect(conviction).toHaveAttribute('data-value', '95');
    await expect(composure).toHaveText('3 из 3');
    // После улики — та же точка выбора первого тезиса, с кнопкой предъявления.
    await advanceToChoices(page);
    await expect(choice(page, SENECA_FREE[0][0])).toBeEnabled();
    await expect(presentButton(page)).toBeVisible();

    // Будильник: «Что это?» — и сильная фраза жильца во вложенной точке.
    await presentEvidence(page, 'Будильник');
    await finishTyping(page);
    expect(await lineText(page)).toContain('Вы ставите на край раковины будильник «Слава».');
    const question = await advanceToChoices(page);
    expect(question.at(-1)).toContain('Что это?');
    await expect(choice(page, 'Будильник. Чтобы вы не проспали выселение.')).toBeEnabled();
    await screenshot(page, '40-present-nested-choice');
    await say(page, 'Время. Вы третий год считаете капли, пусть посчитает он. Сколько у вас осталось?');
    await advanceToLine(page, 'Луций Анней писал');
    await finishTyping(page);
    await expect(conviction).toHaveAttribute('data-value', '65');
    await expect(composure).toHaveText('3 из 3');
    await screenshot(page, '29-present-alarm-clock');
    await advanceToChoices(page);
    await expect(choice(page, SENECA_FREE[0][0])).toBeEnabled();
    await expect(presentButton(page)).toBeVisible();

    // Тапок Сенека упражнением давно отработал: шутка без выбора фразы, Самообладание −1, Убеждённость не меняется.
    await presentEvidence(page, 'Тапок');
    const slipper = await advanceToChoices(page);
    expect(slipper.some((line) => line.includes('Я представлял сорок пятый'))).toBe(true);
    await expect(presentButton(page)).toBeVisible();
    await expect(composure).toHaveText('2 из 3');
    await expect(conviction).toHaveAttribute('data-value', '65');

    // Каждая улика срабатывает в диспуте один раз: повторный будильник — отказ «Вы это уже показывали».
    await presentEvidence(page, 'Будильник');
    const again = await advanceToChoices(page);
    expect(again.some((line) => line.includes('Вы это уже показывали. Повторение относится к безразличному, но я заметил.'))).toBe(true);
    expect(again.some((line) => line.includes('Вы ставите на край раковины будильник'))).toBe(false);
    await expect(presentButton(page)).toBeVisible();
    await expect(composure).toHaveText('1 из 3');
    await expect(conviction).toHaveAttribute('data-value', '65');
  });

  test('туннель улик: после «Что это?» — только две фразы жильца, без реплик тезиса и кнопки «Предъявить улику»', async ({ page }) => {
    // Разговор о вещи в несколько ходов живёт в стежке туннеля (`= alarm_clock_q`): внутри условной
    // ветки Ink не останавливал бы поток на выборах, и к фразам жильца примешивались бы реплики тезиса.
    await continueFrom(page, campaignSave({ location: 'kitchen', evidence: ['alarm_clock'] }));
    await waitRoom(page, 'kitchen');
    await hotspot(page, 'sink').click();
    await waitScene(page, 'dispute');
    await greet(page);
    await advanceToChoices(page);
    await presentEvidence(page, 'Будильник');
    const question = await advanceToChoices(page);
    expect(question.at(-1)).toContain('Что это?');
    await expect(choice(page, 'Время. Вы третий год считаете капли, пусть посчитает он. Сколько у вас осталось?')).toBeEnabled();
    // Состояние после advanceToChoices устоялось: долго ждать не нужно.
    await expect(choices(page).locator('.choice')).toHaveCount(2, { timeout: 2_000 });
    await expect(presentButton(page)).toBeHidden({ timeout: 2_000 });
  });

  test('вежливое приветствие −5; серая реплика [Логика 20]: при Логике 15 не нажимается, при 20 пропускает тезис', async ({ page }) => {
    await continueFrom(page, campaignSave({ location: 'kitchen' }));
    await waitRoom(page, 'kitchen');
    await hotspot(page, 'sink').click();
    await waitScene(page, 'dispute');
    // Вежливое приветствие сразу снимает 5 Убеждённости.
    await greet(page, SENECA_GREETINGS.polite);
    await advanceToLine(page, 'Была ваша. Теперь обстоятельство.');
    await finishTyping(page);
    await expect(page.getByTestId('conviction')).toHaveAttribute('data-value', '95');
    await advanceToChoices(page);

    // Реплика видна, но серая: пометка порога перед текстом, кнопка выключена.
    const locked = choice(page, SENECA_LOGIC_20);
    await expect(locked).toBeDisabled();
    await expect(locked).toHaveClass(/choice--locked/);
    await expect(locked.locator('.choice-check')).toHaveText('[Логика 20]');
    await expect(locked.locator('.choice-check')).toHaveClass(/choice-check--unmet/);
    await expect(locked).toContainText(`[Логика 20] ${SENECA_LOGIC_20}`);
    // Её номер на клавиатуре тоже ничего не делает.
    const hotkey = await locked.getAttribute('data-hotkey');
    expect(hotkey).not.toBeNull();
    await page.keyboard.press(hotkey ?? '');
    await page.waitForTimeout(400);
    await expect(choices(page)).toBeVisible();
    await expect(locked).toBeDisabled();
    await screenshot(page, '28-dispute-locked-reply');

    // Логика 20: та же реплика открыта, снимает 45 и пропускает второй тезис.
    await continueFrom(page, campaignSave({ location: 'kitchen', skills: { logic: 20 } }));
    await waitRoom(page, 'kitchen');
    await hotspot(page, 'sink').click();
    await waitScene(page, 'dispute');
    // Новое сохранение — снова первый визит, с приветствием; нейтральное Убеждённость не трогает.
    await greet(page, SENECA_GREETINGS.neutral);
    await advanceToChoices(page);
    await expect(page.getByTestId('conviction')).toHaveAttribute('data-value', '100');
    const open = choice(page, SENECA_LOGIC_20);
    await expect(open).toBeEnabled();
    await expect(open.locator('.choice-check')).toHaveText('[Логика 20]');
    await expect(open.locator('.choice-check')).not.toHaveClass(/choice-check--unmet/);
    await say(page, SENECA_LOGIC_20);
    const skipped = await advanceToChoices(page);
    expect(skipped.some((line) => line.includes('Остаюсь без основания и без второго тезиса'))).toBe(true);
    await expect(page.getByTestId('conviction')).toHaveAttribute('data-value', '55');
    // Сразу третий тезис; его порог Риторики 30 при Риторике 15 не открыт.
    await expect(dialog(page)).toContainText('Но мудрец везде дома.');
    await expect(choice(page, 'Я вас не выгоняю, я вас переношу.')).toBeDisabled();
    await expect(choice(page, 'Я вас не выгоняю, я вас переношу.').locator('.choice-check')).toHaveText('[Риторика 30]');
    // Удачный ход с порогом даёт +5 параметру: в HUD Логика — 25.
    await expectHudSkills(page, { logic: 25, rhetoric: 15 });
    // Последний тезис снимает 40 из оставшихся 55; его ветка кончается явным переходом к победе.
    await chooseByKey(page, SENECA_FREE[2][0]);
    await advanceToChoices(page);
    await chooseByKey(page, SENECA_FREE[2][1]);
    await advanceToLine(page, 'Он повторяет это ещё дважды');
    await expect(page.getByTestId('conviction')).toHaveAttribute('data-value', '15');
    await advanceToScene(page, 'room');
    expect((await storedSave(page)).state.flags).toContain('seneca_gone');
  });
});
