/** What asks to leave a page (add-owner-login design.md §10): a studio link, or an action such as Sign out. */
export type LeaveRequest = { kind: 'navigate'; href: string } | { kind: 'action'; run: () => void };

/** Carries out a request the page let through: opens the link's address, or runs the action. */
export function resumeLeaveRequest(request: LeaveRequest, router: { push: (href: string) => void }): void {
  if (request.kind === 'navigate') router.push(request.href);
  else request.run();
}
