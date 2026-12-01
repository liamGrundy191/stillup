import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateMonitor, UpdateMonitor } from './monitors.schemas.js';

export const publicMonitor = {
  id: true,
  name: true,
  url: true,
  checkEverySeconds: true,
  timeoutSeconds: true,
  active: true,
  status: true,
  createdAt: true,
} as const;
export type PublicMonitor = Prisma.MonitorGetPayload<{ select: typeof publicMonitor }>;

@Injectable()
export class MonitorsService {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, input: CreateMonitor) {
    return this.prisma.monitor.create({ data: { ...input, userId }, select: publicMonitor });
  }

  findAll(userId: string) {
    return this.prisma.monitor.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: publicMonitor,
    });
  }

  findOne(id: string, userId: string) {
    return this.prisma.monitor.findUniqueOrThrow({ where: { id, userId }, select: publicMonitor });
  }

  async update(userId: string, id: string, changes: UpdateMonitor) {
    const current = await this.findOne(id, userId);
    const urlChanged = changes.url !== undefined && changes.url !== current.url;
    const pausing = changes.active === false;
    const resuming = changes.active === true && !current.active;

    const data: Prisma.MonitorUncheckedUpdateInput = { ...changes };
    if (urlChanged || pausing) {
      data.status = 'PENDING';
      data.failures = 0;
    }
    if (urlChanged || resuming) {
      data.toCheckOn = new Date();
    }

    return this.prisma.monitor.update({ where: { id, userId }, data, select: publicMonitor });
  }

  remove(id: string, userId: string) {
    return this.prisma.monitor.delete({ where: { id, userId }, select: publicMonitor });
  }
}
