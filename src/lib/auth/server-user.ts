import { prisma } from '@/lib/db/prisma';

export interface ServerUser {
  id: string;
  email: string | null;
  name: string;
  plan: string;
}

export async function upsertUser(id: string, email: string | null, name?: string): Promise<ServerUser | null> {
  try {
    const normalizedEmail = email ? email.trim().toLowerCase() : null;
    const normalizedName = name ? name.trim().slice(0, 120) : undefined;
    const user = await prisma.user.upsert({
      where: { id },
      update: {
        email: normalizedEmail ?? undefined,
        name: normalizedName || undefined,
      },
      create: {
        id,
        email: normalizedEmail ?? undefined,
        name: normalizedName || 'Aether User',
      },
    });
    return { id: user.id, email: user.email, name: user.name, plan: user.plan };
  } catch {
    return null;
  }
}

export async function getUserById(id: string): Promise<ServerUser | null> {
  try {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) return null;
    return { id: user.id, email: user.email, name: user.name, plan: user.plan };
  } catch {
    return null;
  }
}