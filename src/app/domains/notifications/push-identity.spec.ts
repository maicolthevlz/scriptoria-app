import { describe, expect, it, vi } from 'vitest';
import { PushIdentityCoordinator } from './push-identity';

function setup(permission = true) {
  const port = { login: vi.fn(async (_id: string) => undefined), logout: vi.fn(async () => undefined),
    optIn: vi.fn(async () => undefined), optOut: vi.fn(async () => undefined), hasPermission: vi.fn(async () => permission) };
  return { port, coordinator: new PushIdentityCoordinator(port) };
}

describe('native push identity lifecycle', () => {
  it('logs out an unknown persisted SDK identity on a signed-out restart', async () => {
    const { port, coordinator } = setup();
    await coordinator.sync(null, true);
    expect(port.logout).toHaveBeenCalledOnce();
    expect(port.optOut).toHaveBeenCalled();
    expect(port.optIn).not.toHaveBeenCalled();
  });
  it('serializes login A, logout and login B', async () => {
    const { port, coordinator } = setup();
    await Promise.all([coordinator.sync('A', true), coordinator.sync(null, false), coordinator.sync('B', true)]);
    expect(port.login.mock.calls).toEqual([['A'], ['B']]);
    expect(port.logout).toHaveBeenCalledTimes(3);
    expect(port.logout.mock.invocationCallOrder[1]).toBeGreaterThan(port.login.mock.invocationCallOrder[0]);
  });
  it('does not prompt for permission during background sync', async () => {
    const { port, coordinator } = setup(false);
    await coordinator.sync('A', true);
    expect(port.optIn).not.toHaveBeenCalled();
  });
  it('applies opt-out without relogging the same user', async () => {
    const { port, coordinator } = setup();
    await coordinator.sync('A', true);
    await coordinator.sync('A', false);
    expect(port.login).toHaveBeenCalledOnce();
    expect(port.optOut.mock.invocationCallOrder.at(-1)).toBeGreaterThan(port.optIn.mock.invocationCallOrder[0]);
  });
  it('recovers the queue after SDK failure', async () => {
    const { port, coordinator } = setup();
    port.login.mockRejectedValueOnce(new Error('offline'));
    await expect(coordinator.sync('A', true)).rejects.toThrow();
    await coordinator.sync('B', true);
    expect(port.login).toHaveBeenLastCalledWith('B');
  });
});
