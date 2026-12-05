import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isMonitorable } from '../ssrf/ssrf.js';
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

async function assertMonitorable(url: string) {
  if (!(await isMonitorable(url))) {
    throw new BadRequestException("This address is private and can't be monitored");
  }
}

@Injectable()
export class MonitorsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, input: CreateMonitor) {
    await assertMonitorable(input.url);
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
    if (urlChanged && changes.url) await assertMonitorable(changes.url);

    const data: Prisma.MonitorUncheckedUpdateInput = { ...changes };
    if (urlChanged || resuming) {
      data.toCheckOn = new Date();
    }
    if (urlChanged || pausing) {
      data.status = 'PENDING';
      data.failures = 0;
      const results = await this.prisma.$transaction([
        this.prisma.monitor.update({ where: { id, userId }, data, select: publicMonitor }),
        this.prisma.incident.updateMany({
          where: {
            monitorId: id,
            resolvedAt: null,
          },
          data: {
            resolvedAt: new Date(),
          },
        }),
      ]);
      return results[0];
    }

    return this.prisma.monitor.update({ where: { id, userId }, data, select: publicMonitor });
  }

  remove(id: string, userId: string) {
    return this.prisma.monitor.delete({ where: { id, userId }, select: publicMonitor });
  }
}
