import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  Prisma,
  type Check,
  type Monitor,
  type MonitorStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlockedAddressError, safeFetch } from '../ssrf/ssrf.js';

type DueMonitor = Pick<Monitor, 'id' | 'url' | 'timeoutSeconds' | 'failures'>;
type CheckType = Pick<Check, 'ranAt' | 'success' | 'statusCode' | 'error' | 'responseTimeMs'>;
const MAX_REDIRECTS = 5;
const CLAIM_LIMIT = 100;
const MAX_FAILURES = 3;

type Decision = {
  failures: number;
  status: MonitorStatus | undefined;
  incident: 'open' | 'resolve' | 'none';
};

export function decide(failuresBefore: number, success: boolean): Decision {
  if (success) {
    return { failures: 0, status: 'UP', incident: 'resolve' };
  }
  const failures = failuresBefore + 1;
  if (failures === MAX_FAILURES) {
    return { failures, status: 'DOWN', incident: 'open' };
  }
  return { failures, status: undefined, incident: 'none' };
}

export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'Unknown error';
  if (error.name === 'TimeoutError') return 'Timeout';
  const { cause } = error;
  if (cause instanceof BlockedAddressError) return cause.message;
  if (cause instanceof Error && 'code' in cause && typeof cause.code === 'string') {
    return cause.code;
  }
  if (cause instanceof Error) return cause.message;
  return error.message;
}

export async function checkMonitor(monitor: DueMonitor): Promise<CheckType> {
  const ranAt = new Date();
  try {
    const signal = AbortSignal.timeout(monitor.timeoutSeconds * 1000);
    let url = monitor.url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await safeFetch(url, {
        redirect: 'manual',
        signal,
        headers: {
          'User-Agent': 'StillUp/1.0 (uptime monitor)',
        },
      });
      await res.body?.cancel();

      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        url = new URL(location, url).href;
        continue;
      }

      const success = res.status >= 200 && res.status < 400;
      const check: CheckType = {
        ranAt,
        responseTimeMs: Date.now() - ranAt.getTime(),
        error: success ? null : `HTTP ${res.status}`,
        statusCode: res.status,
        success: success,
      };
      return check;
    }
    return {
      ranAt,
      success: false,
      responseTimeMs: null,
      error: 'Too many redirects',
      statusCode: null,
    };
  } catch (error) {
    return {
      ranAt,
      success: false,
      responseTimeMs: null,
      error: describeError(error),
      statusCode: null,
    };
  }
}

export async function handleIncident(
  tx: Prisma.TransactionClient,
  monitorId: string,
  incident: Decision['incident'],
  result: CheckType,
) {
  if (incident === 'resolve') {
    await tx.incident.updateMany({
      where: { monitorId, resolvedAt: null },
      data: { resolvedAt: result.ranAt },
    });
  } else if (incident === 'open') {
    const lastChecks = await tx.check.findMany({
      select: { ranAt: true },
      where: { monitorId },
      orderBy: { ranAt: 'desc' },
      take: MAX_FAILURES,
    });
    await tx.incident.create({
      data: { monitorId, cause: result.error!, startedAt: lastChecks.pop()!.ranAt },
    });
  }
}

@Injectable()
export class ChecksService {
  private running = false;
  private readonly logger = new Logger(ChecksService.name);
  constructor(private readonly prisma: PrismaService) {}

  private async claimDueMonitors(): Promise<DueMonitor[]> {
    return this.prisma.$queryRaw`
    UPDATE "Monitor"
    SET "toCheckOn" = (now() AT TIME ZONE 'UTC') + "checkEverySeconds" * interval '1 second'
    WHERE id IN (
      SELECT id FROM "Monitor"
      WHERE "toCheckOn" <= (now() AT TIME ZONE 'UTC') AND "active" = TRUE
      ORDER BY "toCheckOn"
      LIMIT ${CLAIM_LIMIT}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, url, failures ,"timeoutSeconds"`;
  }

  private async recordCheckResult(result: CheckType, monitor: DueMonitor) {
    const decision = decide(monitor.failures, result.success);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.monitor.update({
          where: { id: monitor.id, active: true, url: monitor.url },
          data: { failures: decision.failures, status: decision.status },
        });
        await tx.check.create({ data: { ...result, monitorId: monitor.id } });
        await handleIncident(tx, monitor.id, decision.incident, result);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return;
      this.logger.error(error);
    }
  }

  private async worker(dueMonitors: DueMonitor[]) {
    let monitor;
    while ((monitor = dueMonitors.shift())) {
      const checkRes = await checkMonitor(monitor);
      await this.recordCheckResult(checkRes, monitor);
    }
  }

  @Cron(CronExpression.EVERY_10_SECONDS)
  async tick() {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      const dueMonitors = await this.claimDueMonitors();
      const monitorCount = dueMonitors.length;
      if (monitorCount === 0) {
        this.logger.log(`Tick ran with no Monitors to check`);
        return;
      }
      const startTime = Date.now();
      await Promise.all(Array.from({ length: 10 }, () => this.worker(dueMonitors)));
      const totalTimeMs = Date.now() - startTime;
      this.logger.log(`Checked ${monitorCount} monitors in ${totalTimeMs} ms`);
    } catch (error) {
      this.logger.error(error);
    } finally {
      this.running = false;
    }
  }
}
