import { describe, expect, it, vi } from 'vitest';

import { scheduleAfterFirstPaint, StartupSchedulingHost } from './startup-scheduler';

function fakeHost() {
  const frames: FrameRequestCallback[] = [];
  const idle: IdleRequestCallback[] = [];
  const host: StartupSchedulingHost = {
    requestAnimationFrame: callback => (frames.push(callback), frames.length),
    cancelAnimationFrame: vi.fn(),
    requestIdleCallback: callback => (idle.push(callback), idle.length),
    cancelIdleCallback: vi.fn(),
    setTimeout: vi.fn(() => 1),
    clearTimeout: vi.fn(),
  };
  return { host, frames, idle };
}

describe('scheduleAfterFirstPaint', () => {
  it('waits for two frames and an idle opportunity', () => {
    const { host, frames, idle } = fakeHost();
    const task = vi.fn();

    scheduleAfterFirstPaint(task, host);
    expect(task).not.toHaveBeenCalled();
    frames[0](0);
    expect(task).not.toHaveBeenCalled();
    frames[1](16);
    expect(task).not.toHaveBeenCalled();
    idle[0]({ didTimeout: false, timeRemaining: () => 10 });

    expect(task).toHaveBeenCalledOnce();
  });

  it('can be cancelled before deferred work runs', () => {
    const { host, frames } = fakeHost();
    const task = vi.fn();
    const cancel = scheduleAfterFirstPaint(task, host);

    cancel();
    frames[0](0);

    expect(task).not.toHaveBeenCalled();
    expect(host.cancelAnimationFrame).toHaveBeenCalledWith(1);
  });
});
