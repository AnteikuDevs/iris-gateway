import { EventEmitter } from 'node:events';
import type { Instance } from '@prisma/client';

export type InstanceStatus =
  'CREATED' | 'INITIALIZING' | 'QR_PENDING' | 'AUTHENTICATED' | 'READY' | 'DISCONNECTED' | 'ERROR';
export type IncomingMessage = { from: string; body: string };
export type OutgoingPoll = { question: string; options: string[]; allowMultipleAnswers: boolean };
export interface SessionClient {
  initialize(
    onStatus: (status: InstanceStatus, phone?: string) => void,
    onQr: (qr: string) => void,
    onDisconnected: (reason: string) => void,
    onMessage: (message: IncomingMessage) => void,
  ): Promise<void>;
  isRegistered(number: string): Promise<boolean>;
  send(to: string, message: string): Promise<void>;
  sendPoll(to: string, poll: OutgoingPoll): Promise<void>;
  disconnect?(): Promise<void>;
  destroy(): Promise<void>;
}
export interface SessionDriver {
  create(instance: Instance): SessionClient;
  remove?(instance: Instance): Promise<void>;
}
export class MockDriver implements SessionDriver {
  create(): SessionClient {
    return {
      initialize: async () => {},
      isRegistered: async () => true,
      send: async () => {},
      sendPoll: async () => {},
      destroy: async () => {},
    };
  }
}
export class SessionManager extends EventEmitter {
  private clients = new Map<string, SessionClient>();
  private reconnectAttempts = new Map<string, number>();
  private reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private destroying = new Set<string>();
  private closed = false;
  constructor(private readonly driver: SessionDriver) {
    super();
  }
  async start(instance: Instance): Promise<void> {
    if (this.closed) throw new Error('SESSION_MANAGER_CLOSED');
    if (this.clients.has(instance.id)) return;
    const client = this.driver.create(instance);
    this.clients.set(instance.id, client);
    this.emit('status', {
      workspaceId: instance.workspaceId,
      instanceId: instance.id,
      status: 'INITIALIZING' satisfies InstanceStatus,
    });
    try {
      await client.initialize(
        (status, phone) => {
          this.emit('status', {
            workspaceId: instance.workspaceId,
            instanceId: instance.id,
            status,
            ...(phone ? { phone } : {}),
          });
          if (status === 'READY') this.reconnectAttempts.delete(instance.id);
        },
        (qr) => this.emit('qr', { workspaceId: instance.workspaceId, instanceId: instance.id, qr }),
        (reason) => this.scheduleReconnect(instance, reason),
        (message) =>
          this.emit('message', {
            workspaceId: instance.workspaceId,
            instanceId: instance.id,
            ...message,
          }),
      );
      if (this.driver instanceof MockDriver) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        this.emit('status', {
          workspaceId: instance.workspaceId,
          instanceId: instance.id,
          status: 'QR_PENDING' satisfies InstanceStatus,
        });
        this.emit('qr', {
          workspaceId: instance.workspaceId,
          instanceId: instance.id,
          qr: `mock-qr-${instance.id}`,
        });
      }
    } catch (cause) {
      await this.destroy(instance.id).catch(() => {});
      throw cause;
    }
  }
  get(instanceId: string): SessionClient | undefined {
    return this.clients.get(instanceId);
  }
  async restart(instance: Instance): Promise<void> {
    await this.destroy(instance.id);
    await this.start(instance);
  }
  async remove(instance: Instance): Promise<void> {
    await this.destroy(instance.id);
    await this.driver.remove?.(instance);
  }
  async disconnect(instanceId: string): Promise<void> {
    const timer = this.reconnectTimers.get(instanceId);
    if (timer) clearTimeout(timer);
    this.reconnectTimers.delete(instanceId);
    const client = this.clients.get(instanceId);
    if (!client) return;
    this.destroying.add(instanceId);
    try {
      if (client.disconnect) await client.disconnect();
      else await client.destroy();
    } catch {
      await client.destroy().catch(() => {});
    } finally {
      this.clients.delete(instanceId);
      this.destroying.delete(instanceId);
    }
  }
  private scheduleReconnect(instance: Instance, reason: string): void {
    if (this.closed || this.destroying.has(instance.id) || reason === 'LOGOUT') return;
    const attempts = this.reconnectAttempts.get(instance.id) ?? 0;
    const delays = [5_000, 10_000, 20_000, 40_000, 80_000];
    if (attempts >= delays.length) {
      this.emit('status', {
        workspaceId: instance.workspaceId,
        instanceId: instance.id,
        status: 'ERROR' satisfies InstanceStatus,
      });
      return;
    }
    this.reconnectAttempts.set(instance.id, attempts + 1);
    const timer = setTimeout(() => {
      this.reconnectTimers.delete(instance.id);
      void this.destroy(instance.id)
        .then(() => this.start(instance))
        .catch(() =>
          this.emit('status', {
            workspaceId: instance.workspaceId,
            instanceId: instance.id,
            status: 'ERROR' satisfies InstanceStatus,
          }),
        );
    }, delays[attempts]);
    timer.unref?.();
    this.reconnectTimers.set(instance.id, timer);
  }
  async destroy(instanceId: string): Promise<void> {
    const timer = this.reconnectTimers.get(instanceId);
    if (timer) clearTimeout(timer);
    this.reconnectTimers.delete(instanceId);
    const client = this.clients.get(instanceId);
    if (!client) return;
    this.destroying.add(instanceId);
    try {
      await client.destroy();
    } finally {
      this.clients.delete(instanceId);
      this.destroying.delete(instanceId);
    }
  }
  async shutdown(): Promise<void> {
    this.closed = true;
    const timers = [...this.reconnectTimers.values()];
    for (const timer of timers) clearTimeout(timer);
    this.reconnectTimers.clear();
    await Promise.allSettled([...this.clients.keys()].map((id) => this.destroy(id)));
  }
}

export async function restoreInstances(
  manager: Pick<SessionManager, 'start'>,
  instances: Instance[],
  onFailure: (instance: Instance, cause: unknown) => Promise<void>,
  concurrency = 2,
): Promise<void> {
  const batchSize = Math.max(1, Math.floor(concurrency));
  for (let index = 0; index < instances.length; index += batchSize) {
    const batch = instances.slice(index, index + batchSize);
    await Promise.all(
      batch.map(async (instance) => {
        try {
          await manager.start(instance);
        } catch (cause) {
          await onFailure(instance, cause);
        }
      }),
    );
  }
}
