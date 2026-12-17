import whatsappWeb from 'whatsapp-web.js';
import { randomBytes } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { Instance } from '@prisma/client';
import type { SessionClient, SessionDriver } from './session-manager.js';
import { env } from './config.js';

export class WhatsAppDriver implements SessionDriver {
  async remove(instance: Instance): Promise<void> {
    const basePath = resolve(env.WA_SESSION_DIR);
    const sessionPath = resolve(basePath, `session-${instance.id}`);
    if (dirname(sessionPath) !== basePath) throw new Error('INVALID_SESSION_PATH');
    await rm(sessionPath, { recursive: true, force: true });
  }

  create(instance: Instance): SessionClient {
    const { Client, LocalAuth, Poll } = whatsappWeb;
    const authStrategy = new LocalAuth({ clientId: instance.id, dataPath: env.WA_SESSION_DIR });
    const client = new Client({
      authStrategy,
      puppeteer: {
        headless: true,
        executablePath: env.PUPPETEER_EXECUTABLE_PATH || undefined,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      },
    });
    return {
      initialize: async (onStatus, onQr, onDisconnected, onMessage) => {
        await mkdir(env.WA_SESSION_DIR, { recursive: true });
        client.on('qr', (qr) => {
          console.info(`QR WhatsApp dihasilkan untuk device ${instance.id}.`);
          onStatus('QR_PENDING');
          onQr(qr);
        });
        client.on('authenticated', () => onStatus('AUTHENTICATED'));
        client.on('ready', () => {
          const phone = client.info?.wid?.user?.replace(/\D/g, '');
          onStatus('READY', phone || undefined);
        });
        client.on('auth_failure', (reason) => {
          console.warn(`Autentikasi WhatsApp gagal untuk device ${instance.id}: ${String(reason)}`);
          onStatus('ERROR');
        });
        client.on('disconnected', (reason) => {
          console.warn(`WhatsApp terputus untuk device ${instance.id}: ${String(reason)}`);
          onStatus('DISCONNECTED');
          onDisconnected(String(reason));
        });
        client.on('message', (message) => {
          if (message.fromMe || !message.body.trim()) return;
          void (async () => {
            let from = message.from;
            if (from.endsWith('@lid')) {
              const [contact] = await client.getContactLidAndPhone([from]);
              if (!contact?.pn) {
                console.warn(`Pengirim @lid tidak dapat dipetakan untuk device ${instance.id}.`);
                return;
              }
              from = contact.pn;
            }
            if (!from.endsWith('@c.us')) return;
            onMessage({ from, body: message.body });
          })().catch(() => {
            console.error(`Gagal membaca pengirim pesan masuk untuk device ${instance.id}.`);
          });
        });
        await client.initialize();
      },
      isRegistered: async (number) => Boolean(await client.getNumberId(number)),
      send: async (to, message) => {
        await client.sendMessage(`${to}@c.us`, message);
      },
      sendPoll: async (to, poll) => {
        await client.sendMessage(
          `${to}@c.us`,
          new Poll(poll.question, poll.options, {
            allowMultipleAnswers: poll.allowMultipleAnswers,
            messageSecret: [...randomBytes(32)],
          }),
        );
      },
      disconnect: async () => {
        await client.logout();
      },
      destroy: async () => {
        await client.destroy();
      },
    };
  }
}
