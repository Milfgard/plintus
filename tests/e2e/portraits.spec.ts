import { expect, test, type Page } from '@playwright/test';
import { PHILOSOPHER_IDS, type PhilosopherId } from '../../src/data/characters';
import type { EvidenceId } from '../../src/data/evidence';
import type { ApartmentRoomId } from '../../src/data/rooms';
import {
  advanceToChoices,
  continueFrom,
  frame,
  greet,
  hotspot,
  presentButton,
  SCHOOL_NOTE,
  screenshot,
  waitRoom,
  waitScene,
} from './helpers';
import { campaignSave, ROOM_RESIDENTS } from './saves';

interface DisputeSetup {
  readonly opponent: PhilosopherId;
  readonly room: ApartmentRoomId;
  readonly hotspot: string;
  readonly gone: readonly PhilosopherId[];
  readonly evidence: readonly EvidenceId[];
  /** Имя скриншота в tests/e2e/screenshots. */
  readonly shot: string;
}

/** Все девять диспутов: где живёт таракан и что нужно, чтобы с ним можно было спорить. */
const DISPUTES: readonly DisputeSetup[] = [
  { opponent: 'seneca', room: 'kitchen', hotspot: 'sink', gone: [], evidence: [], shot: '20-dispute-seneca' },
  {
    opponent: 'ryzhiy',
    room: 'kitchen',
    hotspot: 'stove',
    gone: [],
    evidence: ['slipper', 'zhkh_receipt', 'crumbs'],
    shot: '21-dispute-ryzhiy',
  },
  { opponent: 'diogen', room: 'bathroom', hotspot: 'soapdish', gone: [], evidence: [], shot: '22-dispute-diogen' },
  { opponent: 'berkeley', room: 'bathroom', hotspot: 'mirror', gone: [], evidence: [], shot: '23-dispute-berkeley' },
  { opponent: 'sartrakan', room: 'room', hotspot: 'carpet', gone: ['seneca', 'ryzhiy'], evidence: [], shot: '24-dispute-sartrakan' },
  { opponent: 'sokrat', room: 'room', hotspot: 'plinth', gone: [...ROOM_RESIDENTS], evidence: [], shot: '25-dispute-sokrat' },
  // Слабые полемисты: Эпикур и Витгенштейн доступны сразу, Ницше — в комнате, после двух уходов.
  { opponent: 'epikur', room: 'kitchen', hotspot: 'breadbox', gone: [], evidence: [], shot: '31-dispute-epikur' },
  { opponent: 'wittgenstein', room: 'bathroom', hotspot: 'tile', gone: [], evidence: [], shot: '32-dispute-wittgenstein' },
  { opponent: 'nietzsche', room: 'room', hotspot: 'cupboard', gone: ['seneca', 'ryzhiy'], evidence: [], shot: '33-dispute-nietzsche' },
];

/** Логические пределы из CSS и постановки портретов (tests/tools/art.test.ts считает по ним спрайты). */
const CHOICES_RIGHT = 48 + 1180;
const GAUGE_BOTTOM = 196;

/** Прямоугольник элемента в логических координатах кадра 1920×1080. */
async function logicalBox(page: Page, testId: string): Promise<{ left: number; right: number; top: number; bottom: number }> {
  const stage = await frame(page).boundingBox();
  const box = await page.getByTestId(testId).boundingBox();
  if (stage === null || box === null) throw new Error(`Нет на экране: ${testId}`);
  const scale = stage.width / 1920;
  return {
    left: (box.x - stage.x) / scale,
    right: (box.x + box.width - stage.x) / scale,
    top: (box.y - stage.y) / scale,
    bottom: (box.y + box.height - stage.y) / scale,
  };
}

test.describe('портреты в диспуте на финальном арте', () => {
  test('в списке все девять тараканов игры, каждый по разу', () => {
    const opponents = DISPUTES.map((setup) => setup.opponent);
    expect(opponents).toHaveLength(9);
    expect([...opponents].sort()).toEqual([...PHILOSOPHER_IDS].sort());
  });

  for (const setup of DISPUTES) {
    test(`${setup.opponent}: портрет на полу справа, реплики и шкалы на своих местах`, async ({ page }) => {
      await continueFrom(page, campaignSave({ gone: setup.gone, location: setup.room, evidence: setup.evidence }));
      await waitRoom(page, setup.room);
      await expect(page.locator(`[data-hotspot="${setup.hotspot}"]`)).toHaveClass(/hotspot--dispute/);
      await hotspot(page, setup.hotspot).click();
      await waitScene(page, 'dispute');
      // Первый визит к любому оппоненту начинается с приветствия: пять реплик, кнопки «Предъявить улику» нет.
      await greet(page);
      // После приветствия — справка о школе «из Философского словаря», затем первая точка выбора тезиса.
      const opening = await advanceToChoices(page);
      expect(opening.some((line) => line.includes(SCHOOL_NOTE))).toBe(true);
      // В первой точке выбора тезиса кнопка «Предъявить улику» есть у любого оппонента.
      await expect(presentButton(page)).toBeVisible();

      // Портрет рассчитан на эти пределы (src/data/art.ts, PORTRAIT_STAGING): реплики левее, шкала выше.
      expect((await logicalBox(page, 'choices')).right).toBeLessThanOrEqual(CHOICES_RIGHT);
      expect((await logicalBox(page, 'conviction')).bottom).toBeLessThanOrEqual(GAUGE_BOTTOM);
      // За плинтусом камера наезжает 2,4 с: снимок — когда она на месте.
      await screenshot(page, setup.shot, setup.opponent === 'sokrat' ? 2600 : 900);

      if (setup.opponent === 'ryzhiy') {
        // Панель предъявления: иконки улик вписаны в карманы.
        await presentButton(page).click();
        const panel = page.locator('.panel--inventory');
        await expect(panel).toBeVisible();
        await expect(panel.locator('.inventory-tile')).toHaveCount(4);
        await expect(panel.locator('.inventory-icon').first()).toHaveJSProperty('complete', true);
        await screenshot(page, '26-present-panel', 600, true);
        await page.keyboard.press('Escape');
        await expect(panel).toBeHidden();
      }
    });
  }
});

test.describe('звук', () => {
  test('кнопка «Звук» видна на титуле, переключается и помнит выбор после перезагрузки', async ({ page }) => {
    await page.goto('/');
    await waitScene(page, 'title');
    const toggle = page.getByTestId('hud-sound');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveText('Звук вкл');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await toggle.click();
    await expect(toggle).toHaveText('Звук выкл');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await page.reload();
    await waitScene(page, 'title');
    await expect(page.getByTestId('hud-sound')).toHaveText('Звук выкл');

    await page.getByTestId('hud-sound').click();
    await expect(page.getByTestId('hud-sound')).toHaveText('Звук вкл');
  });
});
