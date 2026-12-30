import type { Locator, Page } from '@playwright/test';

/** A row's visible menu button: the table's on a laptop, the compact row's on a phone. */
export function menuButton(page: Page, name: string) {
  return page.getByRole('button', { name: `Actions for ${name}` }).filter({ visible: true });
}

/** The toasts' landmark (Base UI's viewport, labelled "Notifications"). */
export function toastRegion(page: Page) {
  return page.getByRole('region', { name: 'Notifications' });
}

/** A success toast: a polite one, so it is in the accessibility tree under its text. */
export function successToast(page: Page, text: string) {
  return toastRegion(page).getByRole('dialog', { name: text, exact: true });
}

/**
 * A failure toast as it shows on screen. Base UI hides urgent toasts from assistive tech
 * until they are focused and announces them through its own alert region instead
 * (`failureAnnouncement`), so this finds it by its text.
 */
export function failureToast(page: Page, text: string) {
  return page.locator('[data-slot="toast"]').filter({ hasText: text });
}

/** Base UI's urgent announcement of a failure toast. */
export function failureAnnouncement(page: Page, text: string) {
  return page.getByRole('alert').filter({ hasText: text });
}

/**
 * A toast's Dismiss button. Base UI hides an urgent toast from assistive tech until it is
 * focused (it is announced through the alert region instead), so this includes hidden
 * elements; a pointer reaches the button either way.
 */
export function dismissButton(toast: Locator) {
  return toast.getByRole('button', { name: 'Dismiss', includeHidden: true });
}
