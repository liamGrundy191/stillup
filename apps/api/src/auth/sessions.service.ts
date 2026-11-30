import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { publicUser } from '../users/users.service.js';

export const SESSION_COOKIE = 'session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const sha256 = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string) {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.session.create({
      data: {
        tokenHash: sha256(token),
        userId,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });
    return token;
  }

  async findUser(token: string) {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token), expiresAt: { gt: new Date() } },
      select: { user: { select: publicUser } },
    });
    return session?.user ?? null;
  }

  async delete(token: string) {
    await this.prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async deleteExpired() {
    await this.prisma.session.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  }
}
