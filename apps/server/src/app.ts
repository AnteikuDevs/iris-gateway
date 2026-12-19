import crypto from 'node:crypto';
import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import argon2 from 'argon2';
import { z } from 'zod';
import { PrismaClient, type Instance } from '@prisma/client';
import { env } from './config.js';
import { decryptApiKey, encryptApiKey } from './api-key-crypto.js';
import { normalizePhone } from './phone.js';
import { renderTemplate } from './template-render.js';
import { assertInstanceCapacity, ownedInstanceFilter, verifyApiKeyHash } from './authorization.js';
import { findMatchingKeywordRule, formatFaqMenu, selectFaqMenuItem } from './auto-reply.js';
import { MockDriver, SessionManager, type OutgoingPoll, type SessionDriver } from './session-manager.js';

export const prisma = new PrismaClient();
function generateApiKey() {
  const secret = crypto.randomBytes(16).toString('hex');
  return {
    key: `iris-${secret}-wiga`,
    prefix: `iris-${secret.slice(0, 5)}`,
  };
}

export function createApp(driver: SessionDriver = new MockDriver()) {
  const manager = new SessionManager(driver);
  const queues = new Map<string, Promise<void>>();
  const incomingQueues = new Map<string, Promise<void>>();
  const faqContexts = new Map<string, { parentId: string; expiresAt: number }>();
  manager.on('status', (event) => {
    void prisma.instance
      .updateMany({
        where: { id: event.instanceId, workspaceId: event.workspaceId },
        data: {
          status: event.status,
          ...(event.phone ? { phone: event.phone } : {}),
        },
      })
      .catch((cause) => console.error('Gagal menyimpan status instance:', cause));
  });
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());
  const loginLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const sendLimit = rateLimit({
    windowMs: 60_000,
    limit: env.API_RATE_LIMIT_PER_MINUTE,
    keyGenerator: (req) => String(req.headers['x-api-key'] ?? req.ip),
    standardHeaders: false,
    legacyHeaders: true,
  });
  type Principal = { id: string; role: 'admin' | 'user'; workspaceId: string };
  const auth = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const raw = req.cookies?.wag_session as string | undefined;
      if (!raw)
        return res.status(401).json(error('UNAUTHORIZED', 'Silakan masuk terlebih dahulu.'));
      const session = await prisma.session.findUnique({
        where: { id: crypto.createHash('sha256').update(raw).digest('hex') },
        include: {
          admin: { include: { workspace: true } },
          user: { include: { workspace: true } },
        },
      });
      if (!session || session.expiresAt < new Date())
        return res.status(401).json(error('UNAUTHORIZED', 'Sesi tidak valid.'));
      if (session.user && !session.user.active)
        return res.status(403).json(error('USER_DISABLED', 'Akun dinonaktifkan.'));
      const account = session.admin ?? session.user;
      const workspaceId = session.admin?.workspace?.id ?? session.user?.workspace?.id;
      if (!account || !workspaceId)
        return res.status(403).json(error('WORKSPACE_NOT_FOUND', 'Workspace akun belum tersedia.'));
      res.locals.principal = session.admin
        ? ({ id: session.admin.id, role: 'admin', workspaceId } satisfies Principal)
        : ({ id: session.user!.id, role: 'user', workspaceId } satisfies Principal);
      next();
    } catch (e) {
      next(e);
    }
  };
  const requireRole =
    (role: Principal['role']) => (req: Request, res: Response, next: NextFunction) => {
      void auth(req, res, (err?: unknown) => {
        if (err) return next(err);
        if (res.locals.principal?.role !== role)
          return res.status(403).json(error('FORBIDDEN', 'Akses tidak diizinkan.'));
        next();
      });
    };
  const internalError = (res: Response, code: string, message: string, status: number) =>
    res.status(status).json(error(code, message));

  async function enqueueWorkspaceMessage(input: {
    workspaceId: string;
    instanceId: string;
    to: string;
    message?: string;
    poll?: OutgoingPoll;
    apiKeyId?: string;
  }): Promise<void> {
    const client = manager.get(input.instanceId);
    if (!client) return;
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    if (
      (await prisma.messageLog.count({
        where: { instanceId: input.instanceId, createdAt: { gte: today } },
      })) >= env.DAILY_MESSAGE_LIMIT
    )
      return;
    const log = await prisma.messageLog.create({
      data: {
        id: `msg_${randomUUID().replaceAll('-', '').slice(0, 12)}`,
        workspaceId: input.workspaceId,
        instanceId: input.instanceId,
        apiKeyId: input.apiKeyId,
        to: input.to,
        status: 'queued',
      },
    });
    const previous = queues.get(input.instanceId) ?? Promise.resolve();
    const next = previous
      .catch(() => {})
      .then(async () => {
        await new Promise((resolve) =>
          setTimeout(resolve, 1000 + Math.floor(Math.random() * 2001)),
        );
        await prisma.messageLog.updateMany({
          where: { id: log.id, workspaceId: input.workspaceId },
          data: { status: 'sending' },
        });
        try {
          if (input.poll) await client.sendPoll(input.to, input.poll);
          else if (input.message) await client.send(input.to, input.message);
          else throw new Error('EMPTY_OUTGOING_MESSAGE');
          await prisma.messageLog.updateMany({
            where: { id: log.id, workspaceId: input.workspaceId },
            data: { status: 'sent' },
          });
        } catch {
          await prisma.messageLog.updateMany({
            where: { id: log.id, workspaceId: input.workspaceId },
            data: { status: 'failed', errorCode: 'SEND_FAILED' },
          });
        }
      });
    queues.set(input.instanceId, next);
  }

  async function handleIncomingMessage(event: {
    workspaceId: string;
    instanceId: string;
    from: string;
    body: string;
  }): Promise<void> {
    const setting = await prisma.autoReplySetting.findUnique({
      where: { workspaceId: event.workspaceId },
    });
    if (!setting) return;
    let recipient: string;
    try {
      recipient = normalizePhone(event.from.replace(/@c\.us$/, ''));
    } catch {
      return;
    }
    const activeSubmission = await prisma.submissionEntry.findFirst({
      where: {
        workspaceId: event.workspaceId,
        instanceId: event.instanceId,
        senderPhone: recipient,
        status: 'in_progress',
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (activeSubmission) {
      if (event.body.trim().length > 2000) {
        await enqueueWorkspaceMessage({
          workspaceId: event.workspaceId,
          instanceId: event.instanceId,
          to: recipient,
          message: 'Jawaban terlalu panjang. Mohon kirim jawaban maksimal 2000 karakter.',
        });
        return;
      }
      const questions = JSON.parse(activeSubmission.questionsSnapshot) as string[];
      const question = questions[activeSubmission.currentIndex];
      if (!question) {
        await prisma.submissionEntry.updateMany({
          where: { id: activeSubmission.id, workspaceId: event.workspaceId, status: 'in_progress' },
          data: { status: 'completed', completedAt: new Date() },
        });
        return;
      }
      const nextIndex = activeSubmission.currentIndex + 1;
      const completed = nextIndex >= questions.length;
      const now = new Date();
      const advanced = await prisma.$transaction(async (tx) => {
        const claimed = await tx.submissionEntry.updateMany({
          where: {
            id: activeSubmission.id,
            workspaceId: event.workspaceId,
            status: 'in_progress',
            currentIndex: activeSubmission.currentIndex,
            expiresAt: { gt: now },
          },
          data: {
            currentIndex: nextIndex,
            expiresAt: new Date(now.getTime() + 15 * 60_000),
            ...(completed ? { status: 'completed', completedAt: now } : {}),
          },
        });
        if (!claimed.count) return false;
        await tx.submissionAnswer.create({
          data: {
            entryId: activeSubmission.id,
            question,
            answer: event.body.trim(),
            position: activeSubmission.currentIndex,
          },
        });
        return true;
      });
      if (!advanced) return;
      await enqueueWorkspaceMessage({
        workspaceId: event.workspaceId,
        instanceId: event.instanceId,
        to: recipient,
        message: completed
          ? activeSubmission.completionMessage
          : `Pertanyaan ${nextIndex + 1} dari ${questions.length}\n${questions[nextIndex]}`,
      });
      return;
    }
    if (!setting.enabled) return;
    const contextKey = `${event.workspaceId}:${event.instanceId}:${recipient}`;
    const context = faqContexts.get(contextKey);
    if (context && context.expiresAt <= Date.now()) faqContexts.delete(contextKey);
    if (context && context.expiresAt > Date.now()) {
      const children = await prisma.faqQuestion.findMany({
        where: { workspaceId: event.workspaceId, parentId: context.parentId, enabled: true },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      });
      const selectedIndex = selectFaqMenuItem(event.body, children.length);
      if (selectedIndex !== null) {
        const selected = children[selectedIndex];
        const subQuestions = await prisma.faqQuestion.findMany({
          where: { workspaceId: event.workspaceId, parentId: selected.id, enabled: true },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        });
        if (subQuestions.length) {
          faqContexts.set(contextKey, {
            parentId: selected.id,
            expiresAt: Date.now() + 15 * 60_000,
          });
          await enqueueWorkspaceMessage({
            workspaceId: event.workspaceId,
            instanceId: event.instanceId,
            to: recipient,
            message: `${selected.question}\n${formatFaqMenu(subQuestions)}\nBalas dengan nomor pilihan.`,
          });
        } else if (selected.answer) {
          faqContexts.delete(contextKey);
          await enqueueWorkspaceMessage({
            workspaceId: event.workspaceId,
            instanceId: event.instanceId,
            to: recipient,
            message: selected.answer,
          });
        }
        return;
      }
    }

    const rules = await prisma.autoReplyRule.findMany({
      where: {
        workspaceId: event.workspaceId,
        enabled: true,
        OR: [{ instanceId: null }, { instanceId: event.instanceId }],
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      include: {
        poll: { include: { options: { orderBy: { position: 'asc' } } } },
        submission: { include: { questions: { orderBy: { position: 'asc' } } } },
      },
    });
    const matchingRule = findMatchingKeywordRule(event.body, event.instanceId, rules);
    if (matchingRule) {
      if (matchingRule.responseType === 'poll' && matchingRule.poll) {
        await enqueueWorkspaceMessage({
          workspaceId: event.workspaceId,
          instanceId: event.instanceId,
          to: recipient,
          poll: {
            question: matchingRule.poll.question,
            options: matchingRule.poll.options.map((option) => option.text),
            allowMultipleAnswers: matchingRule.poll.allowMultipleAnswers,
          },
        });
      } else if (matchingRule.responseType === 'submission' && matchingRule.submission) {
        const form = matchingRule.submission;
        if (!form.questions.length) return;
        await prisma.submissionEntry.create({
          data: {
            workspaceId: event.workspaceId,
            instanceId: event.instanceId,
            formId: form.id,
            formName: form.name,
            senderPhone: recipient,
            questionsSnapshot: JSON.stringify(form.questions.map((item) => item.question)),
            completionMessage: form.completionMessage,
            expiresAt: new Date(Date.now() + 15 * 60_000),
          },
        });
        await enqueueWorkspaceMessage({
          workspaceId: event.workspaceId,
          instanceId: event.instanceId,
          to: recipient,
          message: `Pertanyaan 1 dari ${form.questions.length}\n${form.questions[0].question}`,
        });
      } else if (matchingRule.responseType === 'text' && matchingRule.response.trim()) {
        await enqueueWorkspaceMessage({
          workspaceId: event.workspaceId,
          instanceId: event.instanceId,
          to: recipient,
          message: matchingRule.response,
        });
      }
      return;
    }

    const questions = await prisma.faqQuestion.findMany({
      where: { workspaceId: event.workspaceId, enabled: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
    const normalizedBody = event.body.trim().toLocaleLowerCase();
    const matchedQuestion = questions.find(
      (item) =>
        (item.keyword ?? item.question).trim() &&
        normalizedBody.includes((item.keyword ?? item.question).trim().toLocaleLowerCase()),
    );
    if (matchedQuestion) {
      const children = await prisma.faqQuestion.findMany({
        where: { workspaceId: event.workspaceId, parentId: matchedQuestion.id, enabled: true },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      });
      if (children.length) {
        faqContexts.set(contextKey, {
          parentId: matchedQuestion.id,
          expiresAt: Date.now() + 15 * 60_000,
        });
        await enqueueWorkspaceMessage({
          workspaceId: event.workspaceId,
          instanceId: event.instanceId,
          to: recipient,
          message: `${matchedQuestion.question}\n${formatFaqMenu(children)}\nBalas dengan nomor pilihan.`,
        });
      } else if (matchedQuestion.answer) {
        await enqueueWorkspaceMessage({
          workspaceId: event.workspaceId,
          instanceId: event.instanceId,
          to: recipient,
          message: matchedQuestion.answer,
        });
      }
      return;
    }

    if ((setting.fallbackEnabled || Boolean(setting.fallbackMessage?.trim())) && setting.fallbackMessage?.trim())
      await enqueueWorkspaceMessage({
        workspaceId: event.workspaceId,
        instanceId: event.instanceId,
        to: recipient,
        message: setting.fallbackMessage,
      });
  }
  manager.on('message', (event) => {
    const key = `${event.workspaceId}:${event.instanceId}:${event.from}`;
    const previous = incomingQueues.get(key) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(() => handleIncomingMessage(event));
    incomingQueues.set(key, next);
    void next
      .catch((cause) => console.error('Gagal memproses pesan masuk untuk auto-reply:', cause))
      .finally(() => {
        if (incomingQueues.get(key) === next) incomingQueues.delete(key);
      });
  });

  app.post('/api/auth/login', loginLimit, async (req, res) => {
    const parsed = z
      .object({ username: z.string().min(1), password: z.string().min(1) })
      .safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Nama pengguna dan kata sandi wajib diisi.', 400);
    const admin = await prisma.admin.findUnique({ where: { username: parsed.data.username } });
    const user = admin
      ? null
      : await prisma.user.findUnique({ where: { username: parsed.data.username } });
    const account = admin ?? user;
    if (
      !account ||
      !(await argon2.verify(account.passwordHash, parsed.data.password)) ||
      (user && !user.active)
    )
      return internalError(res, 'INVALID_CREDENTIALS', 'Nama pengguna atau kata sandi salah.', 401);
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 12 * 60 * 60_000);
    await prisma.session.create({
      data: {
        id: crypto.createHash('sha256').update(token).digest('hex'),
        adminId: admin?.id,
        userId: user?.id,
        expiresAt,
      },
    });
    res.cookie('wag_session', token, {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'strict',
      expires: expiresAt,
      path: '/',
    });
    return res.json({
      success: true,
      data: { role: admin ? 'admin' : 'user', username: account.username },
    });
  });
  app.post('/api/auth/logout', auth, async (_req, res) => {
    const raw = _req.cookies.wag_session as string;
    await prisma.session.deleteMany({
      where: { id: crypto.createHash('sha256').update(raw).digest('hex') },
    });
    res.clearCookie('wag_session', {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
    });
    res.json({ success: true, data: { logged_out: true } });
  });
  app.get('/api/auth/me', auth, async (_req, res) => {
    const { id, role, workspaceId } = res.locals.principal as Principal;
    const account =
      role === 'admin'
        ? await prisma.admin.findUnique({ where: { id }, select: { username: true } })
        : await prisma.user.findUnique({ where: { id }, select: { username: true, name: true } });
    res.json({
      success: true,
      data: {
        role,
        username: account?.username ?? '',
        name: account && 'name' in account ? account.name : account?.username ?? '',
        workspace_id: workspaceId,
      },
    });
  });
  app.get('/api/admin/users', requireRole('admin'), async (_req, res) => {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        name: true,
        active: true,
        createdAt: true,
        workspace: { select: { id: true, _count: { select: { instances: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      success: true,
      data: users.map(({ workspace, ...user }) => ({
        ...user,
        workspaceId: workspace?.id ?? null,
        instanceCount: workspace?._count.instances ?? 0,
      })),
    });
  });
  app.post('/api/admin/users', requireRole('admin'), async (req, res) => {
    const parsed = z
      .object({
        username: z.string().min(3).max(64),
        name: z.string().min(1).max(100),
        password: z.string().min(6),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Data pengguna tidak valid.', 400);
    try {
      const { password, ...details } = parsed.data;
      const user = await prisma.user.create({
        data: {
          ...details,
          passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
          workspace: { create: { autoReplySetting: { create: {} } } },
        },
        select: { id: true, username: true, name: true, active: true, createdAt: true },
      });
      res.status(201).json({ success: true, data: user });
    } catch {
      return internalError(res, 'USERNAME_EXISTS', 'Nama pengguna sudah digunakan.', 409);
    }
  });
  app.patch('/api/admin/users/:id', requireRole('admin'), async (req, res) => {
    const parsed = z.object({ active: z.boolean() }).safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Status pengguna tidak valid.', 400);
    const user = await prisma.user.update({
      where: { id: String(req.params.id) },
      data: parsed.data,
      select: { id: true, username: true, active: true },
    });
    if (!parsed.data.active) await prisma.session.deleteMany({ where: { userId: user.id } });
    res.json({ success: true, data: user });
  });
  app.post('/api/admin/users/:id/instances', requireRole('admin'), async (req, res) => {
    const parsed = z.object({ label: z.string().min(1).max(80) }).safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Nama instance wajib diisi.', 400);
    const userId = String(req.params.id);
    const { key: plainKey, prefix: keyPrefix } = generateApiKey();
    try {
      const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { id: true, active: true, workspace: { select: { id: true } } },
        });
        if (!user) throw new Error('USER_NOT_FOUND');
        if (!user.active) throw new Error('USER_DISABLED');
        if (!user.workspace) throw new Error('WORKSPACE_NOT_FOUND');
        assertInstanceCapacity(
          await tx.instance.count({ where: { workspaceId: user.workspace.id } }),
        );
        const instance = await tx.instance.create({
          data: { workspaceId: user.workspace.id, label: parsed.data.label },
        });
        await tx.apiKey.create({
          data: {
            workspaceId: user.workspace.id,
            instanceId: instance.id,
            name: `${instance.label} API Key`,
            prefix: keyPrefix,
            hash: crypto.createHash('sha256').update(plainKey).digest('hex'),
            encryptedSecret: encryptApiKey(plainKey, env.SESSION_SECRET),
          },
        });
        return instance;
      });
      res.status(201).json({ success: true, data: { ...created, apiKey: plainKey } });
    } catch (cause) {
      if (cause instanceof Error && cause.message === 'INSTANCE_LIMIT')
        return internalError(res, 'INSTANCE_LIMIT', 'Maksimal 2 nomor per pengguna.', 409);
      if (cause instanceof Error && cause.message === 'USER_NOT_FOUND')
        return internalError(res, 'USER_NOT_FOUND', 'Pengguna tidak ditemukan.', 404);
      if (cause instanceof Error && cause.message === 'USER_DISABLED')
        return internalError(
          res,
          'USER_DISABLED',
          'Tidak dapat menambahkan nomor untuk pengguna nonaktif.',
          409,
        );
      if (cause instanceof Error && cause.message === 'WORKSPACE_NOT_FOUND')
        return internalError(res, 'WORKSPACE_NOT_FOUND', 'Workspace pengguna belum tersedia.', 409);
      console.error('Gagal mendaftarkan instance oleh admin:', cause);
      return internalError(res, 'INTERNAL_ERROR', 'Gagal menambahkan nomor untuk pengguna.', 500);
    }
  });
  app.get('/api/instances', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    res.json({
      success: true,
      data: await prisma.instance.findMany({
        where: { workspaceId },
        orderBy: { createdAt: 'desc' },
      }),
    });
  });
  app.post('/api/instances', auth, async (req, res) => {
    const parsed = z.object({ label: z.string().min(1).max(80) }).safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Nama instance wajib diisi.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    const { key: plainKey, prefix: keyPrefix } = generateApiKey();
    const created = await prisma
      .$transaction(async (tx) => {
        assertInstanceCapacity(await tx.instance.count({ where: { workspaceId } }));
        const instance = await tx.instance.create({ data: { workspaceId, label: parsed.data.label } });
        await tx.apiKey.create({
          data: {
            workspaceId,
            instanceId: instance.id,
            name: `${instance.label} API Key`,
            prefix: keyPrefix,
            hash: crypto.createHash('sha256').update(plainKey).digest('hex'),
            encryptedSecret: encryptApiKey(plainKey, env.SESSION_SECRET),
          },
        });
        return instance;
      })
      .catch((e) =>
        e instanceof Error && e.message === 'INSTANCE_LIMIT' ? null : Promise.reject(e),
      );
    if (!created)
      return internalError(res, 'INSTANCE_LIMIT', 'Maksimal 2 nomor per pengguna.', 409);
    res.status(201).json({ success: true, data: { ...created, apiKey: plainKey } });
  });
  app.patch('/api/instances/:id', auth, async (req, res) => {
    const parsed = z.object({ label: z.string().trim().min(1).max(80) }).safeParse(req.body);
    if (!parsed.success) return internalError(res, 'INVALID_BODY', 'Nama device tidak valid.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    const updated = await prisma.instance.updateMany({
      where: ownedInstanceFilter(workspaceId, String(req.params.id)),
      data: { label: parsed.data.label },
    });
    if (!updated.count) return internalError(res, 'INSTANCE_NOT_FOUND', 'Device tidak ditemukan.', 404);
    const instance = await prisma.instance.findFirst({ where: ownedInstanceFilter(workspaceId, String(req.params.id)) });
    return res.json({ success: true, data: instance });
  });
  app.post('/api/instances/:id/disconnect', auth, async (req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const instance = await prisma.instance.findFirst({ where: ownedInstanceFilter(workspaceId, String(req.params.id)) });
    if (!instance) return internalError(res, 'INSTANCE_NOT_FOUND', 'Device tidak ditemukan.', 404);
    await manager.disconnect(instance.id);
    await prisma.instance.updateMany({
      where: { id: instance.id, workspaceId },
      data: { status: 'DISCONNECTED' },
    });
    manager.emit('status', { workspaceId, instanceId: instance.id, status: 'DISCONNECTED' });
    return res.json({ success: true, data: { disconnected: true } });
  });
  app.delete('/api/instances/:id', auth, async (req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const instance = await prisma.instance.findFirst({ where: ownedInstanceFilter(workspaceId, String(req.params.id)) });
    if (!instance) return internalError(res, 'INSTANCE_NOT_FOUND', 'Device tidak ditemukan.', 404);
    await manager.remove(instance);
    await prisma.instance.deleteMany({ where: { id: instance.id, workspaceId } });
    return res.json({ success: true, data: { deleted: true } });
  });
  app.post('/api/instances/:id/connect', auth, async (req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const instance = await prisma.instance.findFirst({
      where: ownedInstanceFilter(workspaceId, String(req.params.id)),
    });
    if (!instance) return internalError(res, 'INSTANCE_NOT_FOUND', 'Device tidak ditemukan.', 404);
    if (['INITIALIZING', 'AUTHENTICATED'].includes(instance.status))
      return res.json({
        success: true,
        data: { status: instance.status, alreadyConnecting: true },
      });
    if (instance.status === 'READY' && manager.get(instance.id))
      return res.json({ success: true, data: { status: 'READY', alreadyReady: true } });
    const start = ['QR_PENDING', 'DISCONNECTED', 'ERROR'].includes(instance.status)
      ? manager.restart(instance)
      : manager.start(instance);
    void start.catch(async (cause) => {
      console.error('Gagal menghubungkan instance:', cause);
      await prisma.instance.updateMany({
        where: { id: instance.id, workspaceId },
        data: { status: 'ERROR' },
      });
      manager.emit('status', { workspaceId, instanceId: instance.id, status: 'ERROR' });
    });
    return res.status(202).json({ success: true, data: { status: 'INITIALIZING' } });
  });
  app.get('/api/keys', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    res.json({
      success: true,
      data: (await prisma.apiKey.findMany({
        where: { workspaceId },
        select: {
          id: true,
          name: true,
          prefix: true,
          instanceId: true,
          createdAt: true,
          revokedAt: true,
          encryptedSecret: true,
          instance: { select: { label: true } },
        },
      })).map(({ encryptedSecret, ...key }) => ({ ...key, canReveal: Boolean(encryptedSecret) })),
    });
  });
  app.post('/api/keys/:id/reveal', auth, async (req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const key = await prisma.apiKey.findFirst({
      where: { id: String(req.params.id), workspaceId, revokedAt: null },
      select: { encryptedSecret: true },
    });
    if (!key) return internalError(res, 'KEY_NOT_FOUND', 'Token aktif tidak ditemukan.', 404);
    if (!key.encryptedSecret)
      return internalError(
        res,
        'KEY_REGENERATE_REQUIRED',
        'Token ini dibuat sebelum fitur salin kapan saja. Generate ulang token device satu kali untuk mengaktifkan fitur ini.',
        409,
      );
    try {
      return res.json({
        success: true,
        data: { token: decryptApiKey(key.encryptedSecret, env.SESSION_SECRET) },
      });
    } catch (cause) {
      console.error('Gagal membuka token API terenkripsi:', cause);
      return internalError(res, 'KEY_UNAVAILABLE', 'Token tidak dapat dibuka. Generate ulang token device.', 500);
    }
  });
  app.post('/api/keys', auth, async (req, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(80).optional(),
        instance_id: z.string().min(1),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Device token tidak valid.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    const instance = await prisma.instance.findFirst({
      where: { id: parsed.data.instance_id, workspaceId },
    });
    if (!instance)
      return internalError(
        res,
        'INSTANCE_NOT_FOUND',
        'Device tidak ditemukan di workspace ini.',
        404,
      );
    const { key, prefix } = generateApiKey();
    const hash = crypto.createHash('sha256').update(key).digest('hex');
    const record = await prisma.$transaction(async (tx) => {
      await tx.apiKey.updateMany({
        where: { workspaceId, instanceId: instance.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return tx.apiKey.create({
        data: {
          workspaceId,
          instanceId: instance.id,
          name: parsed.data.name ?? `${instance.label} API Key`,
          prefix,
          hash,
          encryptedSecret: encryptApiKey(key, env.SESSION_SECRET),
        },
        select: { id: true, name: true, prefix: true, instanceId: true, createdAt: true },
      });
    });
    res.status(201).json({ success: true, data: { ...record, key } });
  });
  app.delete('/api/keys/:id', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const result = await prisma.apiKey.updateMany({
      where: { id: String(_req.params.id), workspaceId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!result.count) return internalError(res, 'KEY_NOT_FOUND', 'API key tidak ditemukan.', 404);
    res.json({ success: true, data: { revoked: true } });
  });

  app.get('/api/templates', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const templates = await prisma.messageTemplate.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: 'desc' },
    });
    res.json({ success: true, data: templates });
  });
  app.post('/api/templates', auth, async (req, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(80),
        content: z.string().trim().min(1).max(4096),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Nama dan isi template wajib diisi.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    try {
      const template = await prisma.messageTemplate.create({
        data: { ...parsed.data, workspaceId },
      });
      return res.status(201).json({ success: true, data: template });
    } catch {
      return internalError(res, 'TEMPLATE_NAME_EXISTS', 'Nama template sudah digunakan.', 409);
    }
  });
  app.patch('/api/templates/:id', auth, async (req, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(80).optional(),
        content: z.string().trim().min(1).max(4096).optional(),
      })
      .refine((value) => Object.keys(value).length > 0)
      .safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Perubahan template tidak valid.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    const result = await prisma.messageTemplate.updateMany({
      where: { id: String(req.params.id), workspaceId },
      data: parsed.data,
    });
    if (!result.count)
      return internalError(res, 'TEMPLATE_NOT_FOUND', 'Template tidak ditemukan.', 404);
    const template = await prisma.messageTemplate.findFirst({
      where: { id: String(req.params.id), workspaceId },
    });
    return res.json({ success: true, data: template });
  });
  app.delete('/api/templates/:id', auth, async (req, res) => {
    const result = await prisma.messageTemplate.deleteMany({
      where: {
        id: String(req.params.id),
        workspaceId: (res.locals.principal as Principal).workspaceId,
      },
    });
    if (!result.count)
      return internalError(res, 'TEMPLATE_NOT_FOUND', 'Template tidak ditemukan.', 404);
    return res.json({ success: true, data: { deleted: true } });
  });

  const pollPayloadSchema = z
    .object({
      name: z.string().trim().min(1).max(80),
      question: z.string().trim().min(1).max(256),
      options: z.array(z.string().trim().min(1).max(100)).min(2).max(12),
      allowMultipleAnswers: z.boolean().default(false),
    })
    .refine((value) => new Set(value.options.map((option) => option.toLocaleLowerCase())).size === value.options.length);
  app.get('/api/polls', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    res.json({
      success: true,
      data: await prisma.pollTemplate.findMany({
        where: { workspaceId },
        include: { options: { orderBy: { position: 'asc' } } },
        orderBy: { updatedAt: 'desc' },
      }),
    });
  });
  app.post('/api/polls', auth, async (req, res) => {
    const parsed = pollPayloadSchema.safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Polling perlu nama, pertanyaan, dan 2–12 pilihan unik.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    const poll = await prisma.pollTemplate.create({
      data: {
        workspaceId,
        name: parsed.data.name,
        question: parsed.data.question,
        allowMultipleAnswers: parsed.data.allowMultipleAnswers,
        options: { create: parsed.data.options.map((text, position) => ({ text, position })) },
      },
      include: { options: { orderBy: { position: 'asc' } } },
    });
    return res.status(201).json({ success: true, data: poll });
  });
  app.patch('/api/polls/:id', auth, async (req, res) => {
    const parsed = pollPayloadSchema.safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Polling perlu nama, pertanyaan, dan 2–12 pilihan unik.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    const current = await prisma.pollTemplate.findFirst({
      where: { id: String(req.params.id), workspaceId },
      select: { id: true },
    });
    if (!current) return internalError(res, 'POLL_NOT_FOUND', 'Polling tidak ditemukan.', 404);
    const poll = await prisma.pollTemplate.update({
      where: { id: current.id },
      data: {
        name: parsed.data.name,
        question: parsed.data.question,
        allowMultipleAnswers: parsed.data.allowMultipleAnswers,
        options: {
          deleteMany: {},
          create: parsed.data.options.map((text, position) => ({ text, position })),
        },
      },
      include: { options: { orderBy: { position: 'asc' } } },
    });
    return res.json({ success: true, data: poll });
  });
  app.delete('/api/polls/:id', auth, async (req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const id = String(req.params.id);
    const current = await prisma.pollTemplate.findFirst({
      where: { id, workspaceId },
      select: { id: true },
    });
    if (!current) return internalError(res, 'POLL_NOT_FOUND', 'Polling tidak ditemukan.', 404);
    const usedByRules = await prisma.autoReplyRule.count({
      where: { workspaceId, pollId: current.id, responseType: 'poll' },
    });
    if (usedByRules)
      return internalError(res, 'POLL_IN_USE', 'Polling masih dipakai aturan auto-reply.', 409);
    await prisma.pollTemplate.delete({ where: { id: current.id } });
    return res.json({ success: true, data: { deleted: true } });
  });

  const submissionFormPayloadSchema = z.object({
    name: z.string().trim().min(1).max(80),
    questions: z.array(z.string().trim().min(1).max(500)).min(1).max(20),
    completionMessage: z.string().trim().max(1000).default('Terima kasih! Data Anda sudah kami terima.'),
  });
  app.get('/api/submission-forms', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    res.json({
      success: true,
      data: await prisma.submissionForm.findMany({
        where: { workspaceId },
        include: { questions: { orderBy: { position: 'asc' } } },
        orderBy: { updatedAt: 'desc' },
      }),
    });
  });
  app.post('/api/submission-forms', auth, async (req, res) => {
    const parsed = submissionFormPayloadSchema.safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Form submission perlu nama dan minimal satu pertanyaan.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    const form = await prisma.submissionForm.create({
      data: {
        workspaceId,
        name: parsed.data.name,
        completionMessage: parsed.data.completionMessage,
        questions: { create: parsed.data.questions.map((question, position) => ({ question, position })) },
      },
      include: { questions: { orderBy: { position: 'asc' } } },
    });
    return res.status(201).json({ success: true, data: form });
  });
  app.patch('/api/submission-forms/:id', auth, async (req, res) => {
    const parsed = submissionFormPayloadSchema.safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Form submission perlu nama dan minimal satu pertanyaan.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    const current = await prisma.submissionForm.findFirst({
      where: { id: String(req.params.id), workspaceId }, select: { id: true },
    });
    if (!current) return internalError(res, 'SUBMISSION_FORM_NOT_FOUND', 'Form submission tidak ditemukan.', 404);
    const form = await prisma.submissionForm.update({
      where: { id: current.id },
      data: {
        name: parsed.data.name,
        completionMessage: parsed.data.completionMessage,
        questions: {
          deleteMany: {},
          create: parsed.data.questions.map((question, position) => ({ question, position })),
        },
      },
      include: { questions: { orderBy: { position: 'asc' } } },
    });
    return res.json({ success: true, data: form });
  });
  app.delete('/api/submission-forms/:id', auth, async (req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const id = String(req.params.id);
    const form = await prisma.submissionForm.findFirst({ where: { id, workspaceId }, select: { id: true } });
    if (!form) return internalError(res, 'SUBMISSION_FORM_NOT_FOUND', 'Form submission tidak ditemukan.', 404);
    const [rules, entries] = await Promise.all([
      prisma.autoReplyRule.count({ where: { workspaceId, submissionId: id, responseType: 'submission' } }),
      prisma.submissionEntry.count({ where: { workspaceId, formId: id } }),
    ]);
    if (rules || entries)
      return internalError(res, 'SUBMISSION_FORM_IN_USE', 'Form masih digunakan aturan atau menyimpan data submission.', 409);
    await prisma.submissionForm.delete({ where: { id } });
    return res.json({ success: true, data: { deleted: true } });
  });
  app.get('/api/submission-records/export', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    await prisma.submissionEntry.updateMany({
      where: { workspaceId, status: 'in_progress', expiresAt: { lte: new Date() } },
      data: { status: 'expired' },
    });
    const entries = await prisma.submissionEntry.findMany({
      where: { workspaceId },
      include: {
        answers: { orderBy: { position: 'asc' } },
        instance: { select: { label: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const csvCell = (value: string | number | Date | null | undefined) => {
      let text = value instanceof Date ? value.toISOString() : String(value ?? '');
      if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const fixedHeaders = [
      'ID Submission', 'Nama Form', 'Nomor Responder', 'Device', 'Status', 'Waktu Mulai', 'Waktu Selesai',
    ];
    const maxAnswers = entries.reduce((max, entry) => Math.max(max, entry.answers.length), 0);
    const answerHeaders = Array.from({ length: maxAnswers }, (_, index) => [
      `Pertanyaan ${index + 1}`, `Jawaban ${index + 1}`,
    ]).flat();
    const rows = [
      [...fixedHeaders, ...answerHeaders],
      ...entries.map((entry) => {
        const status = entry.status === 'completed'
          ? 'Selesai'
          : entry.status === 'expired'
            ? 'Kedaluwarsa'
            : 'Sedang berjalan';
        const answers = entry.answers.flatMap((answer) => [answer.question, answer.answer]);
        while (answers.length < answerHeaders.length) answers.push('');
        return [
          entry.id,
          entry.formName,
          entry.senderPhone,
          entry.instance?.label ?? 'Device dihapus',
          status,
          entry.createdAt,
          entry.completedAt,
          ...answers,
        ];
      }),
    ];
    const csv = `\uFEFFsep=;\r\n${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
    const fileDate = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="submission-responder-${fileDate}.csv"`);
    return res.send(csv);
  });
  app.get('/api/submission-records', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const now = new Date();
    await prisma.submissionEntry.updateMany({
      where: { workspaceId, status: 'in_progress', expiresAt: { lte: now } },
      data: { status: 'expired' },
    });
    res.json({
      success: true,
      data: await prisma.submissionEntry.findMany({
        where: { workspaceId },
        select: {
          id: true,
          formName: true,
          senderPhone: true,
          status: true,
          createdAt: true,
          completedAt: true,
          answers: {
            select: { id: true, question: true, answer: true, position: true },
            orderBy: { position: 'asc' },
          },
          instance: { select: { label: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    });
  });

  app.get('/api/auto-reply/settings', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const setting = await prisma.autoReplySetting.upsert({
      where: { workspaceId },
      create: { workspaceId },
      update: {},
    });
    res.json({
      success: true,
      data: {
        ...setting,
        fallbackEnabled: setting.fallbackEnabled || Boolean(setting.fallbackMessage?.trim()),
      },
    });
  });
  app.put('/api/auto-reply/settings', auth, async (req, res) => {
    const parsed = z
      .object({
        enabled: z.boolean(),
        fallbackEnabled: z.boolean().default(false),
        fallbackMessage: z.string().trim().max(1000).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Pengaturan auto-reply tidak valid.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    const fallbackMessage = parsed.data.fallbackEnabled
      ? parsed.data.fallbackMessage?.trim() || null
      : null;
    if (parsed.data.fallbackEnabled && !fallbackMessage)
      return internalError(res, 'INVALID_BODY', 'Isi balasan default terlebih dahulu.', 400);
    const settingData = {
      enabled: parsed.data.enabled,
      fallbackEnabled: parsed.data.fallbackEnabled,
      fallbackMessage,
    };
    const setting = await prisma.autoReplySetting.upsert({
      where: { workspaceId },
      create: { workspaceId, ...settingData },
      update: settingData,
    });
    return res.json({ success: true, data: setting });
  });
  app.get('/api/auto-reply/rules', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    res.json({
      success: true,
      data: await prisma.autoReplyRule.findMany({
        where: { workspaceId },
        orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
        include: {
          poll: { select: { id: true, name: true, question: true } },
          submission: { select: { id: true, name: true } },
        },
      }),
    });
  });
  app.post('/api/auto-reply/rules', auth, async (req, res) => {
    const parsed = z
      .object({
        keyword: z.string().trim().min(1).max(100),
        matchMode: z.enum(['exact', 'contains', 'begins_with', 'ends_with']).default('contains'),
        responseType: z.enum(['text', 'poll', 'submission']).default('text'),
        response: z.string().trim().max(2000).optional(),
        pollId: z.string().nullable().optional(),
        submissionId: z.string().nullable().optional(),
        instanceId: z.string().nullable().optional(),
        priority: z.number().int().min(0).max(100).default(0),
      })
      .refine((value) => {
        if (value.responseType === 'poll') return Boolean(value.pollId);
        if (value.responseType === 'submission') return Boolean(value.submissionId);
        return Boolean(value.response?.trim());
      })
      .safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Aturan perlu balasan teks atau polling yang dipilih.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    if (
      parsed.data.instanceId &&
      !(await prisma.instance.findFirst({
        where: { id: parsed.data.instanceId, workspaceId },
        select: { id: true },
      }))
    )
      return internalError(
        res,
        'INSTANCE_NOT_FOUND',
        'Device tidak ditemukan di workspace ini.',
        404,
      );
    if (parsed.data.responseType === 'poll' && !(await prisma.pollTemplate.findFirst({
      where: { id: parsed.data.pollId!, workspaceId }, select: { id: true },
    })))
      return internalError(res, 'POLL_NOT_FOUND', 'Polling tidak ditemukan di workspace ini.', 404);
    if (parsed.data.responseType === 'submission' && !(await prisma.submissionForm.findFirst({
      where: { id: parsed.data.submissionId!, workspaceId }, select: { id: true },
    })))
      return internalError(res, 'SUBMISSION_FORM_NOT_FOUND', 'Form submission tidak ditemukan di workspace ini.', 404);
    const rule = await prisma.autoReplyRule.create({
      data: {
        ...parsed.data,
        response: parsed.data.responseType === 'text' ? parsed.data.response!.trim() : '',
        pollId: parsed.data.responseType === 'poll' ? parsed.data.pollId! : null,
        submissionId: parsed.data.responseType === 'submission' ? parsed.data.submissionId! : null,
        workspaceId,
      },
    });
    return res.status(201).json({ success: true, data: rule });
  });
  app.patch('/api/auto-reply/rules/:id', auth, async (req, res) => {
    const parsed = z
      .object({
        keyword: z.string().trim().min(1).max(100).optional(),
        matchMode: z.enum(['exact', 'contains', 'begins_with', 'ends_with']).optional(),
        responseType: z.enum(['text', 'poll', 'submission']).optional(),
        response: z.string().trim().max(2000).optional(),
        pollId: z.string().nullable().optional(),
        submissionId: z.string().nullable().optional(),
        instanceId: z.string().nullable().optional(),
        enabled: z.boolean().optional(),
        priority: z.number().int().min(0).max(100).optional(),
      })
      .refine((value) => Object.keys(value).length > 0)
      .safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Perubahan aturan auto-reply tidak valid.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    const current = await prisma.autoReplyRule.findFirst({
      where: { id: String(req.params.id), workspaceId },
      select: { id: true, response: true, responseType: true, pollId: true, submissionId: true, instanceId: true },
    });
    if (!current)
      return internalError(res, 'AUTO_REPLY_NOT_FOUND', 'Aturan auto-reply tidak ditemukan.', 404);
    const responseType = parsed.data.responseType ?? current.responseType;
    const pollId = parsed.data.pollId !== undefined ? parsed.data.pollId : current.pollId;
    const submissionId = parsed.data.submissionId !== undefined ? parsed.data.submissionId : current.submissionId;
    const response = parsed.data.response ?? current.response;
    if (responseType === 'text' && !response.trim())
      return internalError(res, 'INVALID_BODY', 'Isi balasan teks wajib diisi.', 400);
    if (responseType === 'poll' && !pollId)
      return internalError(res, 'INVALID_BODY', 'Pilih polling untuk balasan ini.', 400);
    if (responseType === 'poll' && !(await prisma.pollTemplate.findFirst({
      where: { id: pollId!, workspaceId }, select: { id: true },
    })))
      return internalError(res, 'POLL_NOT_FOUND', 'Polling tidak ditemukan di workspace ini.', 404);
    if (responseType === 'submission' && !submissionId)
      return internalError(res, 'INVALID_BODY', 'Pilih form submission untuk balasan ini.', 400);
    if (responseType === 'submission' && !(await prisma.submissionForm.findFirst({
      where: { id: submissionId!, workspaceId }, select: { id: true },
    })))
      return internalError(res, 'SUBMISSION_FORM_NOT_FOUND', 'Form submission tidak ditemukan di workspace ini.', 404);
    const instanceId = parsed.data.instanceId !== undefined ? parsed.data.instanceId : current.instanceId;
    if (
      instanceId &&
      !(await prisma.instance.findFirst({
        where: { id: instanceId, workspaceId },
        select: { id: true },
      }))
    )
      return internalError(
        res,
        'INSTANCE_NOT_FOUND',
        'Device tidak ditemukan di workspace ini.',
        404,
      );
    const result = await prisma.autoReplyRule.updateMany({
      where: { id: String(req.params.id), workspaceId },
      data: {
        ...parsed.data,
        responseType,
        response: responseType === 'text' ? response.trim() : '',
        pollId: responseType === 'poll' ? pollId : null,
        submissionId: responseType === 'submission' ? submissionId : null,
      },
    });
    if (!result.count)
      return internalError(res, 'AUTO_REPLY_NOT_FOUND', 'Aturan auto-reply tidak ditemukan.', 404);
    return res.json({
      success: true,
      data: await prisma.autoReplyRule.findFirst({
        where: { id: String(req.params.id), workspaceId },
      }),
    });
  });
  app.delete('/api/auto-reply/rules/:id', auth, async (req, res) => {
    const result = await prisma.autoReplyRule.deleteMany({
      where: {
        id: String(req.params.id),
        workspaceId: (res.locals.principal as Principal).workspaceId,
      },
    });
    if (!result.count)
      return internalError(res, 'AUTO_REPLY_NOT_FOUND', 'Aturan auto-reply tidak ditemukan.', 404);
    return res.json({ success: true, data: { deleted: true } });
  });

  app.get('/api/faqs', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    res.json({
      success: true,
      data: await prisma.faqQuestion.findMany({
        where: { workspaceId },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      }),
    });
  });
  app.post('/api/faqs', auth, async (req, res) => {
    const parsed = z
      .object({
        question: z.string().trim().min(1).max(300),
        answer: z.string().trim().max(2000).nullable().optional(),
        keyword: z.string().trim().max(100).nullable().optional(),
        parentId: z.string().nullable().optional(),
        position: z.number().int().min(0).max(1000).default(0),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Pertanyaan FAQ tidak valid.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    if (parsed.data.parentId) {
      const parent = await prisma.faqQuestion.findFirst({
        where: { id: parsed.data.parentId, workspaceId },
        select: { id: true, parentId: true },
      });
      if (!parent)
        return internalError(
          res,
          'FAQ_PARENT_NOT_FOUND',
          'Pertanyaan induk tidak ditemukan di workspace ini.',
          404,
        );
    }
    const faq = await prisma.faqQuestion.create({ data: { ...parsed.data, workspaceId } });
    return res.status(201).json({ success: true, data: faq });
  });
  app.patch('/api/faqs/:id', auth, async (req, res) => {
    const parsed = z
      .object({
        question: z.string().trim().min(1).max(300).optional(),
        answer: z.string().trim().max(2000).nullable().optional(),
        keyword: z.string().trim().max(100).nullable().optional(),
        parentId: z.string().nullable().optional(),
        position: z.number().int().min(0).max(1000).optional(),
        enabled: z.boolean().optional(),
      })
      .refine((value) => Object.keys(value).length > 0)
      .safeParse(req.body);
    if (!parsed.success)
      return internalError(res, 'INVALID_BODY', 'Perubahan FAQ tidak valid.', 400);
    const { workspaceId } = res.locals.principal as Principal;
    if (parsed.data.parentId) {
      let cursorId: string | null = parsed.data.parentId;
      const selfId = String(req.params.id);
      while (cursorId) {
        if (cursorId === selfId)
          return internalError(res, 'FAQ_CYCLE', 'Pertanyaan tidak dapat menjadi anak dari turunannya.', 409);
        const ancestor: { id: string; parentId: string | null } | null = await prisma.faqQuestion.findFirst({
          where: { id: cursorId, workspaceId },
          select: { id: true, parentId: true },
        });
        if (!ancestor)
          return internalError(res, 'FAQ_PARENT_NOT_FOUND', 'Pertanyaan induk tidak ditemukan di workspace ini.', 404);
        cursorId = ancestor.parentId;
      }
    }
    const result = await prisma.faqQuestion.updateMany({
      where: { id: String(req.params.id), workspaceId },
      data: parsed.data,
    });
    if (!result.count)
      return internalError(res, 'FAQ_NOT_FOUND', 'Pertanyaan FAQ tidak ditemukan.', 404);
    return res.json({
      success: true,
      data: await prisma.faqQuestion.findFirst({
        where: { id: String(req.params.id), workspaceId },
      }),
    });
  });
  app.delete('/api/faqs/:id', auth, async (req, res) => {
    const result = await prisma.faqQuestion.deleteMany({
      where: {
        id: String(req.params.id),
        workspaceId: (res.locals.principal as Principal).workspaceId,
      },
    });
    if (!result.count)
      return internalError(res, 'FAQ_NOT_FOUND', 'Pertanyaan FAQ tidak ditemukan.', 404);
    return res.json({ success: true, data: { deleted: true } });
  });

  const apiKeyAuth = async (req: Request, res: Response, next: NextFunction) => {
    const raw = req.header('X-API-Key');
    if (!raw) return internalError(res, 'MISSING_API_KEY', 'Header X-API-Key wajib diisi.', 401);
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    const key = await prisma.apiKey.findUnique({
      where: { hash },
      include: { workspace: { include: { user: true } }, instance: true },
    });
    if (!verifyApiKeyHash(raw, key?.hash ?? null) || !key)
      return internalError(res, 'INVALID_API_KEY', 'API key tidak valid.', 401);
    if (key.revokedAt) return internalError(res, 'API_KEY_REVOKED', 'API key telah dicabut.', 403);
    if (key.workspace.user && !key.workspace.user.active)
      return internalError(res, 'USER_DISABLED', 'Akun dinonaktifkan.', 403);
    if (!key.instanceId || !key.instance || key.instance.workspaceId !== key.workspaceId)
      return internalError(
        res,
        'API_KEY_DEVICE_REQUIRED',
        'API key lama belum terikat ke device. Buat API key baru untuk device yang dituju.',
        403,
      );
    res.locals.apiIdentity = {
      workspaceId: key.workspaceId,
      keyId: key.id,
      instanceId: key.instanceId,
    };
    next();
  };
  const handleMessageSend = async (
    req: Request,
    res: Response,
    identity: { workspaceId: string; keyId?: string; instanceId?: string },
  ) => {
    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? {
            ...req.body,
            phone: req.body.phone ?? req.body.phone_number ?? req.body.to ?? req.body.number,
          }
        : req.body;
    const parsed = z
      .object({
        phone: z.string().max(20),
        message: z.preprocess(
          (value) => (value === null ? undefined : value),
          z.string().min(1).max(4096).optional(),
        ),
        // Clients often serialize an unset optional field as null or an empty string.
        // Treat those values as omitted so a plain `message` request remains valid.
        template_id: z.preprocess(
          (value) => (value === null || value === '' ? undefined : value),
          z.string().min(1).optional(),
        ),
        parameters: z.preprocess(
          (value) => (value === null ? undefined : value),
          z.record(z.string(), z.string().max(1000)).optional(),
        ),
        instance_id: z.preprocess(
          (value) => (value === null || value === '' ? undefined : value),
          z.string().optional(),
        ),
      })
      .safeParse(body);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
        .join('; ');
      return internalError(
        res,
        'INVALID_BODY',
        `Body tidak valid${details ? ` (${details})` : ''}. Gunakan phone (atau phone_number, to, number) dan message, atau template_id. Pastikan Content-Type: application/json.`,
        400,
      );
    }
    if (Boolean(parsed.data.message) === Boolean(parsed.data.template_id))
      return internalError(
        res,
        'INVALID_BODY',
        'Kirim tepat salah satu: message untuk teks langsung atau template_id untuk template.',
        400,
      );
    let message = parsed.data.message;
    if (parsed.data.template_id) {
      const template = await prisma.messageTemplate.findFirst({
        where: { id: parsed.data.template_id, workspaceId: identity.workspaceId },
        select: { content: true },
      });
      if (!template)
        return internalError(res, 'TEMPLATE_NOT_FOUND', 'Template tidak ditemukan di workspace ini.', 404);
      const rendered = renderTemplate(template.content, parsed.data.parameters);
      if (rendered.missing.length)
        return internalError(res, 'TEMPLATE_PARAMETERS_MISSING', `Parameter template belum diisi: ${rendered.missing.join(', ')}.`, 400);
      message = rendered.message;
      if (!message.trim() || message.length > 4096)
        return internalError(res, 'INVALID_BODY', 'Hasil template kosong atau melebihi 4096 karakter.', 400);
    }
    let to: string;
    try {
      to = normalizePhone(parsed.data.phone);
    } catch {
      return internalError(res, 'INVALID_PHONE', 'Format nomor telepon tidak valid.', 400);
    }
    if (
      identity.instanceId &&
      parsed.data.instance_id &&
      parsed.data.instance_id !== identity.instanceId
    )
      return internalError(
        res,
        'INSTANCE_KEY_MISMATCH',
        'API key ini hanya dapat mengirim melalui device yang terikat dengannya.',
        403,
      );
    const requestedInstanceId = identity.instanceId ?? parsed.data.instance_id;
    let instance: Instance | null;
    if (requestedInstanceId) {
      instance = await prisma.instance.findFirst({
        where: ownedInstanceFilter(identity.workspaceId, requestedInstanceId),
      });
      if (!instance)
        return internalError(res, 'INSTANCE_NOT_FOUND', 'Instance tidak ditemukan.', 404);
      if (instance.status !== 'READY')
        return internalError(res, 'SESSION_NOT_READY', 'Sesi belum siap.', 503);
    } else
      instance = await prisma.instance.findFirst({
        where: { workspaceId: identity.workspaceId, status: 'READY' },
        orderBy: { createdAt: 'asc' },
      });
    if (!instance) return internalError(res, 'SESSION_NOT_READY', 'Tidak ada sesi yang siap.', 503);
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const dailyCount = await prisma.messageLog.count({
      where: { instanceId: instance.id, createdAt: { gte: today } },
    });
    if (dailyCount >= env.DAILY_MESSAGE_LIMIT)
      return internalError(res, 'RATE_LIMITED', 'Batas pengiriman harian tercapai.', 429);
    const client = manager.get(instance.id);
    if (!client)
      return internalError(res, 'SESSION_NOT_READY', 'Sesi belum aktif di server ini.', 503);
    const messageId = `msg_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    let registered: boolean;
    try {
      registered = await client.isRegistered(to);
    } catch {
      return internalError(
        res,
        'SESSION_NOT_READY',
        'Tidak dapat memverifikasi nomor saat ini.',
        503,
      );
    }
    if (!registered) {
      await prisma.messageLog.create({
        data: {
          id: messageId,
          workspaceId: identity.workspaceId,
          instanceId: instance.id,
          apiKeyId: identity.keyId,
          to,
          status: 'failed',
          errorCode: 'NUMBER_NOT_REGISTERED',
        },
      });
      return internalError(res, 'NUMBER_NOT_REGISTERED', 'Nomor tidak terdaftar di WhatsApp.', 404);
    }
    const log = await prisma.messageLog.create({
      data: {
        id: messageId,
        workspaceId: identity.workspaceId,
        instanceId: instance.id,
        apiKeyId: identity.keyId,
        to,
        status: 'queued',
      },
    });
    const previous = queues.get(instance.id) ?? Promise.resolve();
    const next = previous
      .catch(() => {})
      .then(async () => {
        await new Promise((resolve) =>
          setTimeout(resolve, 1000 + Math.floor(Math.random() * 2001)),
        );
        await prisma.messageLog.updateMany({
          where: { id: log.id, workspaceId: identity.workspaceId },
          data: { status: 'sending' },
        });
        try {
          await client.send(to, message!);
          await prisma.messageLog.updateMany({
            where: { id: log.id, workspaceId: identity.workspaceId },
            data: { status: 'sent' },
          });
        } catch {
          await prisma.messageLog.updateMany({
            where: { id: log.id, workspaceId: identity.workspaceId },
            data: { status: 'failed', errorCode: 'SEND_FAILED' },
          });
        }
      });
    queues.set(instance.id, next);
    res.json({
      success: true,
      data: {
        message_id: log.id,
        instance_id: instance.id,
        to,
        status: 'queued',
        created_at: log.createdAt.toISOString(),
      },
    });
  };
  app.post('/api/messages/send', sendLimit, auth, async (req, res) =>
    handleMessageSend(req, res, { workspaceId: (res.locals.principal as Principal).workspaceId }),
  );
  app.get('/api/messages/logs', auth, async (_req, res) => {
    const { workspaceId } = res.locals.principal as Principal;
    const logs = await prisma.messageLog.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        to: true,
        status: true,
        errorCode: true,
        createdAt: true,
        updatedAt: true,
        instance: { select: { label: true } },
      },
    });
    res.json({
      success: true,
      data: logs.map(({ id, createdAt, updatedAt, instance, ...log }) => ({
        message_id: id,
        ...log,
        instance_label: instance?.label ?? 'Device dihapus',
        created_at: createdAt.toISOString(),
        updated_at: updatedAt.toISOString(),
      })),
    });
  });
  app.post('/api/v1/messages/send', sendLimit, apiKeyAuth, async (req, res) =>
    handleMessageSend(
      req,
      res,
      res.locals.apiIdentity as {
        workspaceId: string;
        keyId: string;
        instanceId: string;
      },
    ),
  );
  app.get('/api/v1/messages/:message_id', apiKeyAuth, async (_req, res) => {
    const { workspaceId, instanceId } = res.locals.apiIdentity as {
      workspaceId: string;
      instanceId: string;
    };
    const message = await prisma.messageLog.findFirst({
      where: { id: String(_req.params.message_id), workspaceId, instanceId },
    });
    if (!message) return internalError(res, 'MESSAGE_NOT_FOUND', 'Pesan tidak ditemukan.', 404);
    res.json({
      success: true,
      data: {
        message_id: message.id,
        status: message.status,
        updated_at: message.updatedAt.toISOString(),
      },
    });
  });
  app.get('/api/v1/instances', apiKeyAuth, async (_req, res) => {
    const { workspaceId, instanceId } = res.locals.apiIdentity as {
      workspaceId: string;
      instanceId: string;
    };
    const instances = await prisma.instance.findMany({
      where: { workspaceId, id: instanceId },
      select: { id: true, label: true, status: true },
    });
    res.json({ success: true, data: instances.map(({ id, ...i }) => ({ instance_id: id, ...i })) });
  });
  app.get('/api/v1/templates', apiKeyAuth, async (_req, res) => {
    const { workspaceId } = res.locals.apiIdentity as { workspaceId: string; instanceId: string };
    const templates = await prisma.messageTemplate.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, name: true, content: true, updatedAt: true },
    });
    return res.json({ success: true, data: templates });
  });
  app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    void _next;
    return internalError(res, 'INTERNAL_ERROR', 'Terjadi kesalahan pada server.', 500);
  });
  return { app, manager };
}
function error(code: string, message: string) {
  return { success: false, error: { code, message } };
}
