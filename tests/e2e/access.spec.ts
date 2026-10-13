import { expect, test } from '@playwright/test';
import {
  advanceUntil,
  continueFrom,
  expectMap,
  frame,
  hotspot,
  inspect,
  screenshot,
  storedSave,
  waitRoom,
  waitScene,
} from './helpers';
import { campaignSave, ROOM_RESIDENTS } from './saves';

test.describe('карта квартиры: доступ к комнатам', () => {
  test('комната заперта, пока не ушли двое; после двух побед открывается', async ({ page }) => {
    await continueFrom(page, campaignSave({ gone: ['seneca'], location: 'map' }));
    await waitScene(page, 'map');
    const room = page.getByTestId('map-room-room');
    await expect(room).toBeDisabled();
    await expect(room).toContainText('Заперто');
    await expect(room).toContainText('Откроется, когда уйдут 2 философа. Ушло: 1 из 2.');
    await expect(page.locator('.plan-resident[data-resident="seneca"]')).toHaveAttribute('data-status', 'gone');
    await expect(page.locator('.plan-resident[data-resident="ryzhiy"]')).toHaveAttribute('data-status', 'present');
    // Сократа на плане нет, пока щель за плинтусом закрыта.
    await expect(page.locator('.plan-resident[data-resident="sokrat"]')).toHaveCount(0);
    // Таблицы площадей нет; «Выселено 1 из 8», в легенде восемь прописанных и чашки чая.
    await expectMap(page, { cups: 0, evicted: 1 });
    // Номер запертой комнаты на клавиатуре тоже не открывает.
    await page.keyboard.press('3');
    await page.waitForTimeout(400);
    await expect(page.locator('.stage-frame')).toHaveAttribute('data-scene', 'map');
    await screenshot(page, '10-map-locked');

    // Комнату открывают любые двое, в том числе слабые полемисты.
    await continueFrom(page, campaignSave({ gone: ['seneca', 'wittgenstein'], location: 'map' }));
    await waitScene(page, 'map');
    await expect(room).toBeEnabled();
    await expect(room).not.toContainText('Заперто');
    await page.keyboard.press('3');
    await waitRoom(page, 'room');
    expect((await storedSave(page)).state.location).toBe('room');
    // Сартракан и Ницше на месте, а плинтус пока только осматривается.
    await expect(page.locator('[data-hotspot="carpet"]')).toHaveClass(/hotspot--dispute/);
    await expect(page.locator('[data-hotspot="cupboard"]')).toHaveClass(/hotspot--dispute/);
    await expect(page.locator('[data-hotspot="plinth"]')).not.toHaveClass(/hotspot--dispute/);
    await screenshot(page, '13-room');
  });

  test('плинтус открывается только после ухода всех восьми', async ({ page }) => {
    // Ушли семеро, Ницше в серванте: щель за плинтусом закрыта.
    const seven = ROOM_RESIDENTS.filter((id) => id !== 'nietzsche');
    await continueFrom(page, campaignSave({ gone: seven, location: 'map' }));
    await waitScene(page, 'map');
    await expectMap(page, { cups: 0, evicted: 7 });
    await expect(page.locator('.plan-resident[data-resident="nietzsche"]')).toHaveAttribute('data-status', 'present');
    await expect(page.locator('.plan-resident[data-resident="sokrat"]')).toHaveCount(0);
    await page.getByTestId('map-room-room').click();
    await waitRoom(page, 'room');
    await expect(page.locator('[data-hotspot="cupboard"]')).toHaveClass(/hotspot--dispute/);
    await expect(page.locator('[data-hotspot="plinth"]')).not.toHaveClass(/hotspot--dispute/);
    // Щелчок по плинтусу — только осмотр: из щели спрашивают, со всеми ли вы поговорили.
    const look = await inspect(page, 'plinth');
    expect(look.some((line) => line.includes('Ты уже со всеми поговорил?'))).toBe(true);
    await expect(frame(page)).toHaveAttribute('data-scene', 'room');

    // Ушли все восемь: Сократ появляется на плане и девятой строкой в легенде, плинтус — спор.
    await continueFrom(page, campaignSave({ gone: [...ROOM_RESIDENTS], location: 'map' }));
    await waitScene(page, 'map');
    await expectMap(page, { cups: 0, evicted: 8 });
    await expect(page.locator('.plan-resident[data-resident="sokrat"]')).toHaveAttribute('data-status', 'present');
    await expect(page.locator('.map-resident[data-resident="sokrat"] .map-resident-status')).toHaveText('на месте');
    await screenshot(page, '38-map-all-eight-gone');
    await page.keyboard.press('3');
    await waitRoom(page, 'room');
    await expect(page.locator('[data-hotspot="plinth"]')).toHaveClass(/hotspot--dispute/);
    await expect(page.locator('[data-hotspot="cupboard"]')).not.toHaveClass(/hotspot--dispute/);
    await expect(page.locator('[data-hotspot="carpet"]')).not.toHaveClass(/hotspot--dispute/);
  });

  test('комнаты с отладкой ?hotspots и без; ванная — Диоген, Беркли и Витгенштейн на месте', async ({ page }) => {
    const save = (location: 'kitchen' | 'bathroom' | 'room') => campaignSave({ gone: ['seneca', 'ryzhiy'], location });

    await continueFrom(page, save('bathroom'));
    await waitRoom(page, 'bathroom');
    await expect(page.locator('[data-hotspot="soapdish"]')).toHaveClass(/hotspot--dispute/);
    await expect(page.locator('[data-hotspot="mirror"]')).toHaveClass(/hotspot--dispute/);
    await expect(page.locator('[data-hotspot="tile"]')).toHaveClass(/hotspot--dispute/);
    await screenshot(page, '11-bathroom');
    // Подсветка и подпись при наведении.
    await hotspot(page, 'mirror').hover();
    await expect(page.locator('[data-hotspot="mirror"] .hotspot-label')).toHaveCSS('opacity', '1');
    await expect(page.locator('[data-hotspot="mirror"] .hotspot-label')).toContainText('Беркли Усатый — спор');
    await screenshot(page, '11-bathroom-hover', 500, true);
    await hotspot(page, 'tile').hover();
    await expect(page.locator('[data-hotspot="tile"] .hotspot-label')).toContainText('Витгенштейн Кафельный — спор');
    // С клавиатуры: Tab доходит до хотспота, подпись видна; Enter начинает осмотр.
    await page.mouse.move(5, 5);
    await hotspot(page, 'tap').focus();
    await expect(page.locator('[data-hotspot="tap"] .hotspot-label')).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('dialog')).toBeVisible();

    for (const room of ['kitchen', 'bathroom', 'room'] as const) {
      await continueFrom(page, save(room), '?hotspots');
      await waitRoom(page, room);
      await expect(page.getByTestId('hotspots')).toHaveClass(/hotspots--debug/);
      await expect(page.getByTestId('hotspot-readout')).toBeVisible();
      // Выход на карту в отладке виден как остальные области, своим цветом и с подписью «выход на карту».
      const exit = page.locator(`[data-hotspot="${room === 'kitchen' ? 'door' : 'exit'}"]`);
      await expect(exit).toHaveClass(/hotspot--exit/);
      await expect(exit.locator('.hotspot-debug')).toContainText('выход на карту');
      await screenshot(page, `${room === 'kitchen' ? '05' : room === 'bathroom' ? '12' : '14'}-${room}-hotspots`);
    }
  });

  test('выход на карту: дверь кухни, нижняя кромка кадра в ванной и комнате; кнопка «На карту» тоже на месте', async ({ page }) => {
    await continueFrom(page, campaignSave({ gone: ['seneca', 'ryzhiy'], location: 'kitchen' }));
    await waitRoom(page, 'kitchen');
    await expect(page.getByTestId('room-leave')).toBeVisible();
    // Кухня: нарисованная дверь у левого края ведёт в прихожую.
    const door = page.locator('[data-hotspot="door"]');
    await expect(door).toHaveClass(/hotspot--exit/);
    await expect(door).toHaveAttribute('data-action', 'exit');
    await expect(door.locator('.hotspot-badge')).toBeHidden();
    await hotspot(page, 'door').hover();
    await expect(door.locator('.hotspot-label')).toHaveCSS('opacity', '1');
    await expect(door.locator('.hotspot-name')).toHaveText('Дверь');
    await expect(door.locator('.hotspot-who')).toHaveText('В прихожую');
    await screenshot(page, '41-kitchen-door-hover', 500, true);
    // Пока идёт осмотр, хотспоты выключены — и дверь тоже: щелчок по ней не уводит из комнаты.
    await hotspot(page, 'slipper').click();
    await expect(page.getByTestId('dialog')).toBeVisible();
    await expect(page.locator('.hotspots')).toHaveClass(/hotspots--busy/);
    await hotspot(page, 'door').click({ force: true });
    await page.waitForTimeout(400);
    await expect(frame(page)).toHaveAttribute('data-scene', 'room');
    await advanceUntil(page, async () => !(await page.getByTestId('dialog').isVisible()));
    await expect(page.locator('.hotspots')).not.toHaveClass(/hotspots--busy/);
    // Щелчок по двери — то же, что «На карту»: карта и автосохранение с местом «карта».
    await hotspot(page, 'door').click();
    await waitScene(page, 'map');
    expect((await storedSave(page)).state.location).toBe('map');

    // Ванная: двери в кадре нет — выход «к зрителю», полоса пола у нижней кромки кадра.
    await page.getByTestId('map-room-bathroom').click();
    await waitRoom(page, 'bathroom');
    const exit = page.locator('[data-hotspot="exit"]');
    await expect(exit).toHaveClass(/hotspot--exit/);
    await hotspot(page, 'exit').hover();
    await expect(exit.locator('.hotspot-label')).toHaveCSS('opacity', '1');
    await expect(exit.locator('.hotspot-name')).toHaveText('Выход');
    await expect(exit.locator('.hotspot-who')).toHaveText('К двери');
    await screenshot(page, '42-bathroom-exit-hover', 500, true);
    await hotspot(page, 'exit').click();
    await waitScene(page, 'map');

    // Комната — так же, и с клавиатуры: выход в фокусе, Enter.
    await page.getByTestId('map-room-room').click();
    await waitRoom(page, 'room');
    await page.mouse.move(5, 5);
    await hotspot(page, 'exit').focus();
    await expect(page.locator('[data-hotspot="exit"] .hotspot-label')).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await waitScene(page, 'map');
    expect((await storedSave(page)).state.location).toBe('map');
  });
});
