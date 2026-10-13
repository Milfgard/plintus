import { expect, test, type Page } from '@playwright/test';
import {
  advanceToChoices,
  advanceToScene,
  choice,
  choices,
  chooseSequence,
  continueFrom,
  expectHudSkills,
  greet,
  hotspot,
  presentButton,
  say,
  screenshot,
  storedSave,
  waitRoom,
  waitScene,
} from './helpers';
import { campaignSave } from './saves';

/** Свободный путь к третьему тезису: в каждом тезисе реплика и её продолжение во вложенной точке (30 + 30). */
const TO_THESIS_3 = [
  'Уточним слово. «Другие» — это я или все, кроме вас?',
  'Тогда ваш ад переезжает с вами в любую комнату. Ковёр ни при чём.',
  '«Свободен» и «не могу» стоят в одной фразе. В каком смысле свободен?',
  'Тогда и «не могу» возьмём в метафизическом. А физически дверь вон там.',
] as const;

/** Нейтральное приветствие: ни Убеждённости, ни навыков не трогает. */
const GREETING = 'Добрый вечер. Я по поводу ковра.';

/** Комната открыта (ушли двое), спор с Сартраканом за ковром начат, приветствие выбрано. */
async function toSartrakan(page: Page): Promise<void> {
  await continueFrom(page, campaignSave({ gone: ['seneca', 'ryzhiy'], location: 'room' }));
  await waitRoom(page, 'room');
  await hotspot(page, 'carpet').click();
  await waitScene(page, 'dispute');
  await greet(page, GREETING);
}

test.describe('Сартракан: выбор реплики в узлах победы и поражения', () => {
  test('победа: в sartrakan_win жилец выбирает, как отдать коробок; без кнопки «Предъявить улику»', async ({ page }) => {
    await toSartrakan(page);
    await chooseSequence(page, [...TO_THESIS_3, 'Смысл не дан или не создан? Вы сами учили, что его создают.', 'Создайте его в переезде.']);
    const won = await advanceToChoices(page);
    expect(won.some((line) => line.includes('Заманчиво. У меня давно не было проекта. Только окурок.'))).toBe(true);
    expect(won.at(-1)).toContain('Я не принимаю наград. Это принцип.');
    await expect(page.getByTestId('conviction')).toHaveAttribute('data-value', '0');
    // Выбор в узле исхода — вложенная точка без реплик предъявления: кнопки нет.
    await expect(choices(page).locator('.choice')).toHaveCount(2);
    await expect(choice(page, 'Это просто коробок.')).toBeEnabled();
    await expect(presentButton(page)).toBeHidden();
    await screenshot(page, '43-sartrakan-win-choice');
    await say(page, 'Тогда возьмите как вещь без значения.');

    const after = await advanceToScene(page, 'room');
    expect(after.some((line) => line.includes('Он кладёт коробок в карман водолазки'))).toBe(true);
    expect(after.some((line) => line.includes('Коробок остаётся у вас.'))).toBe(false);
    expect(after.at(-1)).toContain('Сартракан уходит в щель под дверью');
    await waitRoom(page, 'room');
    await expect(page.locator('[data-hotspot="carpet"]')).not.toHaveClass(/hotspot--dispute/);
    const save = await storedSave(page);
    expect(save.state.flags).toContain('sartrakan_gone');
    expect(save.state.notebook).toEqual(expect.arrayContaining(['sartrakan_school', 'sartrakan_won']));
    // Победа: +5 к обоим навыкам; «вещь без значения» — ещё +1 Логике.
    expect(save.state.skills).toEqual({ logic: 21, rhetoric: 20 });
    await expectHudSkills(page, { logic: 21, rhetoric: 20 });
  });

  test('поражение: капитуляция в третьем тезисе → в sartrakan_lose ответ на приглашение → чашка 1 из 3', async ({ page }) => {
    await toSartrakan(page);
    await chooseSequence(page, [...TO_THESIS_3, 'Вы правы. Всё бессмысленно, и выселение тоже.']);
    const lost = await advanceToChoices(page);
    expect(lost.some((line) => line.includes('Садитесь. Теперь нас за ковром двое'))).toBe(true);
    expect(lost.at(-1)).toContain('Приходите завтра, пострадаем.');
    await expect(choices(page).locator('.choice')).toHaveCount(2);
    await expect(choice(page, 'Во сколько?')).toBeEnabled();
    await expect(presentButton(page)).toBeHidden();
    await say(page, 'Не приду.');

    const tea = await advanceToScene(page, 'defeat');
    expect(tea.some((line) => line.includes('Придёте. Вы живёте за стеной'))).toBe(true);
    expect(tea.some((line) => line.includes('Вы идёте на кухню и ставите чайник раньше времени.'))).toBe(true);
    await expect(page.getByTestId('defeat-cups')).toHaveText('Чашка 1 из 3');
    const save = await storedSave(page);
    expect(save.state.defeats).toBe(1);
    expect(save.state.notebook).toContain('sartrakan_lost');
    // Поражение параметров не отнимает; «Не приду.» — +1 Риторике.
    expect(save.state.skills).toEqual({ logic: 15, rhetoric: 16 });
  });
});
