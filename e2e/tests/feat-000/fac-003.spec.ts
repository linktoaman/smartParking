import { expect, test, type Locator, type Page } from '@playwright/test';
import { heading, scenarioSeed, signIn, workspaceNav } from '../../support/foundation';

const seed = scenarioSeed('FAC-003');

async function tabTo(page: Page, target: Locator, direction: 'Tab' | 'Shift+Tab') {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(direction);
  }
  await expect(target).toBeFocused();
}

async function expectVisibleFocus(target: Locator) {
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport();
  await expect.poll(() => target.evaluate((element) => {
    const style = getComputedStyle(element);
    const { width, height } = element.getBoundingClientRect();
    const outline = !['none', 'hidden'].includes(style.outlineStyle) && parseFloat(style.outlineWidth) > 0
      && !['transparent', 'rgba(0, 0, 0, 0)'].includes(style.outlineColor);
    return width > 3 && height > 3 && (outline || style.boxShadow !== 'none');
  })).toBe(true);
}

async function expectCurrentPage(nav: Locator, name: string) {
  await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link').and(nav.locator('[aria-current="page"]'))).toHaveCount(1);
}

for (const viewport of seed.viewports) {
  const example = `${viewport.id} (${viewport.width} by ${viewport.height})`;
  test.describe(example, () => {
    test('The shell is usable with a keyboard at narrow and wide sizes', { tag: ['@FEAT-000', '@FAC-003'] }, async ({ page }) => {
      const skipLink = page.getByRole('link', { name: 'Skip to content', exact: true });
      const nav = workspaceNav(page);
      const main = page.getByRole('main');
      const bookings = nav.getByRole('link', { name: 'Bookings', exact: true });
      const themeButton = page.getByRole('button', { name: 'Dark theme', exact: true });
      const header = page.getByRole('banner');

      await test.step(`Given a fresh browser at the ${example} viewport with a light color preference`, async () => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.emulateMedia({ colorScheme: viewport.color_scheme });
      });
      await test.step('And the demo employee is signed in and viewing Reserve a space', async () => {
        await page.goto('/');
        await signIn(page, seed.actor('demo-employee'));
        await expect(heading(page, 'Reserve a space')).toBeVisible();
        await expect(main).toHaveCSS('color-scheme', 'light');
      });
      await test.step('When the employee uses the keyboard to focus Skip to content', async () => {
        await tabTo(page, skipLink, 'Shift+Tab');
      });
      await test.step('Then the skip link is visible and has a visible focus indicator', async () => {
        await expect(skipLink).toBeVisible();
        await expectVisibleFocus(skipLink);
      });
      await test.step('And only Reserve is marked as the current page in Parking workspace navigation', async () => {
        await expectCurrentPage(nav, 'Reserve');
      });
      await test.step('When the employee activates Skip to content with Enter', async () => {
        await page.keyboard.press('Enter');
      });
      await test.step('Then focus moves to the main content', async () => {
        await expect(main).toBeFocused();
      });
      await test.step('When the employee moves keyboard focus to Bookings', async () => {
        await tabTo(page, bookings, 'Shift+Tab');
      });
      await test.step('Then Bookings has a visible focus indicator', async () => {
        await expectVisibleFocus(bookings);
      });
      await test.step('When the employee opens Bookings with Enter', async () => {
        await page.keyboard.press('Enter');
      });
      await test.step('Then focus moves to the My bookings heading', async () => {
        await expect(heading(page, 'My bookings')).toBeFocused();
      });
      await test.step('And only Bookings is marked as the current page in Parking workspace navigation', async () => {
        await expectCurrentPage(nav, 'Bookings');
      });
      await test.step('When the employee focuses and activates the Dark theme button with the keyboard', async () => {
        await tabTo(page, themeButton, 'Shift+Tab');
        await page.keyboard.press('Enter');
      });
      await test.step('Then the button is visibly focused, reports that it is pressed, and the shell uses the dark theme', async () => {
        await expectVisibleFocus(themeButton);
        await expect(themeButton).toHaveAttribute('aria-pressed', 'true');
        await expect(main).toHaveCSS('color-scheme', 'dark');
        await expect(header).toHaveCSS('color-scheme', 'dark');
      });
      await test.step('And the Office Parking header, navigation, main content, and footer fit without horizontal page scrolling', async () => {
        await expect(header.getByText('Office Parking')).toBeVisible();
        for (const landmark of [header, nav, main, page.getByRole('contentinfo')]) {
          await expect(landmark).toBeVisible();
          await expect.poll(() => landmark.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return rect.left >= 0 && rect.right <= document.documentElement.clientWidth;
          })).toBe(true);
        }
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      });
      await test.step('When the employee activates the Dark theme button again with the keyboard', async () => {
        await page.keyboard.press('Enter');
      });
      await test.step('Then the button reports that it is not pressed and the shell returns to the light theme', async () => {
        await expect(themeButton).toHaveAttribute('aria-pressed', 'false');
        await expect(main).toHaveCSS('color-scheme', 'light');
        await expect(header).toHaveCSS('color-scheme', 'light');
      });
    });
  });
}
