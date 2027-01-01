import { describe, expect, it } from 'vitest';
import { resumeLeaveRequest, type LeaveRequest } from './leave-request.ts';

// add-owner-login design.md §10: the guard's two kinds of request, resumed after the editor lets go.
describe('resumeLeaveRequest', () => {
  function recorder() {
    const calls: string[] = [];
    const router = {
      push: (href: string) => {
        calls.push(`push ${href}`);
      },
    };
    return { calls, router };
  }

  it('opens a navigation’s address', () => {
    const { calls, router } = recorder();
    resumeLeaveRequest({ kind: 'navigate', href: '/posts/x' }, router);
    expect(calls).toEqual(['push /posts/x']);
  });

  it('runs an action, and opens nothing', () => {
    const { calls, router } = recorder();
    const request: LeaveRequest = {
      kind: 'action',
      run: () => {
        calls.push('run');
      },
    };
    resumeLeaveRequest(request, router);
    expect(calls).toEqual(['run']);
  });
});
