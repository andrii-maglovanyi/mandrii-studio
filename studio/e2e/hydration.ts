import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Waits until React has hydrated the editor, so typing reaches React and not the
 * server-rendered field, where it lands in front of the text and stays there. The load event
 * and `networkidle` don't say this: on a loaded machine (two workers beside the other suites)
 * hydration can end later, which turned "Cmd+S and Ctrl+S save from the body" red on CI.
 * React marks each element it has hydrated with its props; Next sends no event of its own.
 */
export async function editorHydrated(page: Page, field: Locator = page.getByRole('textbox', { name: 'Body' })) {
  await expect
    .poll(() => field.evaluate((element) => Object.keys(element).some((key) => key.startsWith('__reactProps'))), {
      message: 'the editor has hydrated',
    })
    .toBe(true);
}
