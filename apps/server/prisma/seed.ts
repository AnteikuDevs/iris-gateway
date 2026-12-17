import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import { env } from '../src/config.js';

const prisma = new PrismaClient();

async function seedWorkspaceExamples(workspaceId: string) {
  await prisma.autoReplySetting.upsert({
    where: { workspaceId },
    update: {},
    create: {
      workspaceId,
      enabled: false,
      fallbackMessage: 'Terima kasih telah menghubungi kami. Silakan tulis kebutuhan Anda.',
    },
  });

  const templates = [
    {
      name: 'Contoh: Salam pelanggan',
      content: 'Halo {{name}}, selamat datang di IRIS WIGA. Ada yang bisa kami bantu?',
    },
    {
      name: 'Contoh: Informasi pesanan',
      content: 'Halo {{name}}, {{description}}. Terima kasih telah menghubungi kami.',
    },
    {
      name: 'Contoh: Tindak lanjut',
      content:
        'Halo {{name}}, kami ingin menindaklanjuti {{description}}. Apakah ada yang bisa kami bantu?',
    },
  ];
  for (const template of templates) {
    const exists = await prisma.messageTemplate.findFirst({
      where: { workspaceId, name: template.name },
      select: { id: true },
    });
    if (!exists) await prisma.messageTemplate.create({ data: { workspaceId, ...template } });
  }

  const rules = [
    {
      keyword: 'halo',
      response:
        'Halo! Terima kasih sudah menghubungi IRIS WIGA. Ketik “layanan” untuk melihat pilihan bantuan.',
      priority: 20,
    },
    {
      keyword: 'harga',
      response: 'Untuk informasi harga terbaru, beri tahu nama produk atau layanan yang Anda cari.',
      priority: 10,
    },
    {
      keyword: 'alamat',
      response: 'Silakan hubungi admin kami untuk mendapatkan alamat dan petunjuk lokasi terbaru.',
      priority: 10,
    },
  ];
  for (const rule of rules) {
    const exists = await prisma.autoReplyRule.findFirst({
      where: { workspaceId, instanceId: null, keyword: rule.keyword },
      select: { id: true },
    });
    if (!exists)
      await prisma.autoReplyRule.create({ data: { workspaceId, ...rule, enabled: true } });
  }

  const findOrCreateQuestion = async (data: {
    question: string;
    keyword?: string | null;
    answer?: string | null;
    parentId?: string | null;
    position: number;
  }) => {
    const existing = await prisma.faqQuestion.findFirst({
      where: { workspaceId, parentId: data.parentId ?? null, question: data.question },
      select: { id: true },
    });
    if (existing) return existing;
    return prisma.faqQuestion.create({ data: { workspaceId, ...data, enabled: true } });
  };

  const serviceRoot = await findOrCreateQuestion({
    question: 'Contoh: Informasi layanan',
    keyword: 'layanan',
    position: 0,
  });
  const serviceOptions = [
    { question: 'Lihat jenis layanan', position: 0 },
    {
      question: 'Hubungi admin',
      answer: 'Silakan tulis nama dan kebutuhan Anda. Admin kami akan membantu.',
      position: 1,
    },
  ];
  const serviceBranch = await findOrCreateQuestion({
    ...serviceOptions[0],
    parentId: serviceRoot.id,
  });
  await findOrCreateQuestion({
    question: 'Paket layanan',
    answer: 'Kami menyediakan layanan konsultasi, pendampingan, dan dukungan operasional.',
    parentId: serviceBranch.id,
    position: 0,
  });
  await findOrCreateQuestion({
    question: 'Konsultasi',
    answer: 'Ceritakan kebutuhan Anda. Tim kami akan mengarahkan ke layanan yang sesuai.',
    parentId: serviceBranch.id,
    position: 1,
  });
  await findOrCreateQuestion({
    ...serviceOptions[1],
    parentId: serviceRoot.id,
  });
  await findOrCreateQuestion({
    question: 'Contoh: Jam operasional',
    keyword: 'jam operasional',
    answer: 'Layanan tersedia pada hari kerja, pukul 08.00–16.00 WIB.',
    position: 1,
  });
}

try {
  const passwordHash = await argon2.hash(env.ADMIN_PASSWORD, { type: argon2.argon2id });
  const admin = await prisma.admin.upsert({
    where: { username: env.ADMIN_USERNAME },
    update: {},
    create: { username: env.ADMIN_USERNAME, passwordHash },
  });
  await prisma.workspace.upsert({
    where: { adminId: admin.id },
    update: {},
    create: { adminId: admin.id, autoReplySetting: { create: {} } },
  });

  const workspaces = await prisma.workspace.findMany({ select: { id: true } });
  for (const workspace of workspaces) await seedWorkspaceExamples(workspace.id);
  console.info(
    `Contoh template, auto-reply, dan alur responder disiapkan untuk ${workspaces.length} workspace.`,
  );
} finally {
  await prisma.$disconnect();
}
