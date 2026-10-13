import { expect, test } from '@playwright/test';
import {
  advanceToChoices,
  advanceToLine,
  advanceToScene,
  choice,
  collectErrors,
  continueFrom,
  dialog,
  expectMap,
  finishTyping,
  greet,
  hotspot,
  inspect,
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
import { campaignSave } from './saves';

/** Эпикур — слабый полемист: один тезис, победа за один удачный ход (−100). */
test.describe('слабый полемист: Эпикур в хлебнице за холодильником', () => {
  test('крошки → мгновенная победа: Убеждённость 100 → 0 одним ходом, на карте «Выселено 1 из 8»', async ({ page }) => {
    const errors = collectErrors(page);
    await continueFrom(page, campaignSave({ location: 'kitchen', evidence: ['crumbs'] }));
    await waitRoom(page, 'kitchen');
    // Хлебницы на фоне не видно: спор начинается щелчком по щели за холодильником.
    const breadbox = page.locator('[data-hotspot="breadbox"]');
    await expect(breadbox).toHaveClass(/hotspot--dispute/);
    await hotspot(page, 'breadbox').hover();
    await expect(breadbox.locator('.hotspot-label')).toContainText('Эпикур Хлебницкий — спор');
    await hotspot(page, 'breadbox').click();
    await waitScene(page, 'dispute');

    // Первый визит: приветствие (кнопки «Предъявить улику» в нём нет), затем знакомство со справкой о школе,
    // правило чашек (первый спор в этой игре) и единственный тезис.
    const intro = await greet(page, 'Добрый вечер. Вы живёте в моей хлебнице. И утащили её за холодильник.');
    expect(intro.at(-1)).toContain('В щели за холодильником стоит хлебница');
    const opening = await advanceToChoices(page);
    expect(opening.some((line) => line.includes('Садитесь, сухарь на двоих делится.'))).toBe(true);
    expect(opening.some((line) => line.includes(`Он представляется: Эпикур Хлебницкий. ${SCHOOL_NOTE}`))).toBe(true);
    expect(opening.at(-2)).toContain(TEA_RULE);
    expect(opening.at(-1)).toContain('Удовольствие — высшее благо. Хлебница — высшее удовольствие.');
    await expect(page.getByTestId('conviction-value')).toHaveText('100');
    await expect(page.getByTestId('composure-value')).toHaveText('3 из 3');
    await expect(presentButton(page)).toBeVisible();

    // Дорожка крошек до лестничной клетки: своя улика тезиса, фразы жильца нет. Убеждённость обнуляется
    // одной строкой, Самообладание не тронуто.
    await presentEvidence(page, 'Хлебные крошки');
    await finishTyping(page);
    await expect(dialog(page)).toHaveAttribute('data-speaker', 'narrator');
    expect(await lineText(page)).toContain('Вы высыпаете из спичечного коробка дорожку крошек');
    await expect(page.getByTestId('conviction')).toHaveAttribute('data-value', '100');
    await advanceToLine(page, 'Дорожка кончается на лестничной клетке.');
    await finishTyping(page);
    await expect(page.getByTestId('conviction')).toHaveAttribute('data-value', '0');
    await expect(page.getByTestId('composure-value')).toHaveText('3 из 3');
    await screenshot(page, '36-epikur-crumbs');

    // Сразу уход Эпикура: второго хода нет, движок переходит в epikur_win и возвращает на кухню.
    const won = await advanceToScene(page, 'room');
    expect(won.some((line) => line.includes('Эпикур Хлебницкий выходит из хлебницы'))).toBe(true);
    expect(won.at(-1)).toContain('Сухарь он оставляет вам, разломив ровно пополам.');
    await waitRoom(page, 'kitchen');
    await expect(breadbox).not.toHaveClass(/hotspot--dispute/);
    const save = await storedSave(page);
    expect(save.state.flags).toContain('epikur_gone');
    expect(save.state.notebook).toEqual(expect.arrayContaining(['epikur_school', 'epikur_won']));
    expect(save.state.defeats).toBe(0);
    // Победа над слабым полемистом: +5 Риторике.
    expect(save.state.skills).toEqual({ logic: 15, rhetoric: 20 });
    // На месте спора — осмотр опустевшей хлебницы.
    const look = await inspect(page, 'breadbox');
    expect(look[0]).toContain('Хлебница так и стоит за холодильником.');
    // Сенека под раковиной на месте.
    await expect(page.locator('[data-hotspot="sink"]')).toHaveClass(/hotspot--dispute/);

    // Карта: Эпикур убыл, «Выселено 1 из 8»; щель за плинтусом закрыта, Сократа в легенде нет.
    await page.keyboard.press('Escape');
    await waitScene(page, 'map');
    await expect(page.locator('.plan-resident[data-resident="epikur"]')).toHaveAttribute('data-status', 'gone');
    await expect(page.locator('.map-resident[data-resident="epikur"]')).toHaveClass(/map-resident--gone/);
    await expect(page.locator('.map-resident[data-resident="epikur"] .map-resident-where')).toHaveText(
      'кухня, в хлебнице, задвинутой за холодильник',
    );
    await expectMap(page, { cups: 0, evicted: 1 });
    // Одного ушедшего мало: комната заперта до двух.
    await expect(page.getByTestId('map-room-room')).toBeDisabled();
    await screenshot(page, '37-map-epikur-gone');

    expect(errors).toEqual([]);
  });

  test('без улик: «Чего вы здесь боитесь?» → продолжение во вложенной точке без кнопки предъявления → победа', async ({ page }) => {
    await continueFrom(page, campaignSave({ location: 'kitchen' }));
    await waitRoom(page, 'kitchen');
    await hotspot(page, 'breadbox').click();
    await waitScene(page, 'dispute');
    await greet(page);
    await advanceToChoices(page);
    await expect(presentButton(page)).toBeVisible();

    await say(page, 'Эпикур учил, что удовольствие — это отсутствие страдания. Чего вы здесь боитесь?');
    const fear = await advanceToChoices(page);
    expect(fear.some((line) => line.includes('Что хлеб кончится.'))).toBe(true);
    await expect(page.getByTestId('conviction')).toHaveAttribute('data-value', '100');
    // Вложенная точка: продолжения, кнопки «Предъявить улику» нет.
    await expect(presentButton(page)).toBeHidden();
    await expect(choice(page, 'Хлеб я вам обещаю.')).toBeEnabled();
    await say(page, 'На лестнице хлеб не кончается. Его там нет. Бояться нечего.');
    await advanceToLine(page, 'Я три года жил рядом с хлебом');
    await expect(page.getByTestId('conviction')).toHaveAttribute('data-value', '0');
    await advanceToScene(page, 'room');
    await waitRoom(page, 'kitchen');
    expect((await storedSave(page)).state.flags).toContain('epikur_gone');
  });
});
