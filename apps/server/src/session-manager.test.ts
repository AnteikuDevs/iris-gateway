import { describe, expect, it, vi } from 'vitest';
import type { Instance } from '@prisma/client';
import { restoreInstances, SessionManager, type SessionDriver, type SessionClient } from './session-manager.js';

const makeInstance = (id: string): Instance => ({
  id,
  workspaceId: 'workspace-1',
  label: id,
  phone: null,
  status: 'READY',
  createdAt: new Date('2026-01-01T00:00:00Z'),
});

describe('session recovery', () => {
  it('continues restoring later sessions when one session fails', async () => {
    const instances = [makeInstance('instance-1'), makeInstance('instance-2'), makeInstance('instance-3')];
    const start = vi.fn(async (instance: Instance) => {
      if (instance.id === 'instance-2') throw new Error('BROWSER_START_FAILED');
    });
    const failures: string[] = [];

    await restoreInstances({ start }, instances, async (instance) => { failures.push(instance.id); }, 2);

    expect(start.mock.calls.map(([instance]) => instance.id)).toEqual(['instance-1', 'instance-2', 'instance-3']);
    expect(failures).toEqual(['instance-2']);
  });

  it('destroys clients on shutdown and rejects new sessions afterward', async () => {
    const destroy = vi.fn(async () => {});
    const client: SessionClient = {
      initialize: async () => {},
      isRegistered: async () => true,
      send: async () => {},
      sendPoll: async () => {},
      destroy,
    };
    const driver: SessionDriver = { create: () => client };
    const manager = new SessionManager(driver);
    const instance = makeInstance('instance-1');

    await manager.start(instance);
    await manager.shutdown();

    expect(destroy).toHaveBeenCalledOnce();
    expect(manager.get(instance.id)).toBeUndefined();
    await expect(manager.start(makeInstance('instance-2'))).rejects.toThrow('SESSION_MANAGER_CLOSED');
  });

  it('disconnects an active client without leaving it registered', async () => {
    const disconnect = vi.fn(async () => {});
    const destroy = vi.fn(async () => {});
    const client: SessionClient = {
      initialize: async () => {},
      isRegistered: async () => true,
      send: async () => {},
      sendPoll: async () => {},
      disconnect,
      destroy,
    };
    const manager = new SessionManager({ create: () => client });
    const instance = makeInstance('instance-disconnect');

    await manager.start(instance);
    await manager.disconnect(instance.id);

    expect(disconnect).toHaveBeenCalledOnce();
    expect(manager.get(instance.id)).toBeUndefined();
    expect(destroy).not.toHaveBeenCalled();
    await manager.shutdown();
  });
});

