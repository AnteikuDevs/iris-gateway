import { createServer } from 'node:http';
import { Server } from 'socket.io';
import crypto from 'node:crypto';
import { createApp, prisma } from './app.js';
import { env } from './config.js';
import { MockDriver, restoreInstances } from './session-manager.js';
import type { SessionDriver } from './session-manager.js';

let driver: SessionDriver = new MockDriver();
if (env.WA_DRIVER === 'real') {
  const { WhatsAppDriver } = await import('./real-driver.js');
  driver = new WhatsAppDriver();
}
const { app, manager } = createApp(driver);
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: env.CORS_ORIGIN, credentials: true } });
io.use(async (socket, next) => {
  try {
    const cookieHeader = socket.handshake.headers.cookie ?? '';
    const token = cookieHeader.match(/(?:^|;\s*)wag_session=([^;]+)/)?.[1];
    if (!token) return next(new Error('UNAUTHORIZED'));
    const session = await prisma.session.findUnique({
      where: { id: crypto.createHash('sha256').update(decodeURIComponent(token)).digest('hex') },
      include: { user: { include: { workspace: true } }, admin: { include: { workspace: true } } },
    });
    if (!session || session.expiresAt < new Date() || (session.user && !session.user.active))
      return next(new Error('UNAUTHORIZED'));
    const workspaceId = session.admin?.workspace?.id ?? session.user?.workspace?.id;
    if (!workspaceId) return next(new Error('UNAUTHORIZED'));
    socket.data.workspaceId = workspaceId;
    next();
  } catch {
    next(new Error('UNAUTHORIZED'));
  }
});
io.on('connection', (socket) => {
  if (socket.data.workspaceId) void socket.join(`workspace:${socket.data.workspaceId}`);
});
manager.on('status', (event) => {
  io.to(`workspace:${event.workspaceId}`).emit('instance:status', event);
});
manager.on('qr', (event) => io.to(`workspace:${event.workspaceId}`).emit('instance:qr', event));
httpServer.listen(env.PORT, () =>
  console.info(`WA Gateway berjalan di port ${env.PORT} (${env.WA_DRIVER}).`),
);
async function restorePersistedSessions(): Promise<void> {
  try {
    const instances = await prisma.instance.findMany({
      include: { workspace: { include: { user: { select: { active: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    const activeInstances = instances.filter(
      (instance) =>
        instance.workspace.user?.active !== false &&
        env.WA_DRIVER === 'real' &&
        ['READY', 'AUTHENTICATED'].includes(instance.status),
    );
    const resetInstances = instances.filter(
      (instance) =>
        instance.status !== 'CREATED' &&
        !activeInstances.some((active) => active.id === instance.id),
    );
    await Promise.all(
      resetInstances.map((instance) =>
        prisma.instance.updateMany({
          where: { id: instance.id, workspaceId: instance.workspaceId },
          data: { status: 'CREATED' },
        }),
      ),
    );
    if (activeInstances.length === 0) return;
    console.info(
      `Memulihkan ${activeInstances.length} sesi WhatsApp tersimpan (maksimal 2 proses bersamaan).`,
    );
    await restoreInstances(
      manager,
      activeInstances,
      async (instance, cause) => {
        console.error(`Gagal memulihkan sesi ${instance.id}:`, cause);
        await prisma.instance.updateMany({
          where: { id: instance.id, workspaceId: instance.workspaceId },
          data: { status: 'ERROR' },
        });
        manager.emit('status', {
          workspaceId: instance.workspaceId,
          instanceId: instance.id,
          status: 'ERROR',
        });
      },
      2,
    );
  } catch (cause) {
    console.error('Gagal memuat sesi tersimpan:', cause);
  }
}
void restorePersistedSessions();
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    io.close(() => {
      void manager.shutdown().finally(() => {
        void prisma.$disconnect().finally(() => process.exit(0));
      });
    });
  });
