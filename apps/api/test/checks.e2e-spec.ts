import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { ChecksService } from '../src/checks/checks.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Checks (e2e)', () => {
  const email = `checks-${Date.now()}@example.com`;
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let checks: ChecksService;
  let userId: string;

  const up = { ranAt: new Date(), success: true, statusCode: 200, responseTimeMs: 12, error: null };
  const down = { ...up, success: false, statusCode: 503, error: 'HTTP 503' };

  const createMonitor = (name: string, data: object = {}) =>
    prisma.monitor.create({
      data: { name, url: 'https://example.com', userId, checkEverySeconds: 60, ...data },
    });
  const claim = () => checks['claimDueMonitors']();
  const record = (monitor: { id: string; url: string; timeoutSeconds: number }, result: object) =>
    checks['recordCheckResult'](result as typeof up, monitor);
  const checkCount = (monitorId: string) => prisma.check.count({ where: { monitorId } });

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot(), PrismaModule],
      providers: [ChecksService],
    }).compile();
    prisma = moduleRef.get(PrismaService);
    checks = moduleRef.get(ChecksService);
    ({ id: userId } = await prisma.user.create({ data: { email, passwordHash: 'unused' } }));
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await moduleRef.close();
  });

  it('claims a due monitor once and schedules its next check', async () => {
    const monitor = await createMonitor('Due');
    const before = Date.now();

    expect((await claim()).map((m) => m.id)).toContain(monitor.id);
    expect((await claim()).map((m) => m.id)).not.toContain(monitor.id);

    const { toCheckOn } = await prisma.monitor.findUniqueOrThrow({ where: { id: monitor.id } });
    expect(toCheckOn.getTime()).toBeGreaterThanOrEqual(before + 59_000);
  });

  it('never claims paused or not-yet-due monitors', async () => {
    const paused = await createMonitor('Paused', { active: false });
    const later = await createMonitor('Later', { toCheckOn: new Date(Date.now() + 60_000) });

    const ids = (await claim()).map((m) => m.id);
    expect(ids).not.toContain(paused.id);
    expect(ids).not.toContain(later.id);
  });

  it('two concurrent claims never hand out the same monitor', async () => {
    const monitors = await Promise.all(
      Array.from({ length: 20 }, (_, i) => createMonitor(`Race ${i}`)),
    );
    const ours = new Set(monitors.map((m) => m.id));

    const [a, b] = await Promise.all([claim(), claim()]);
    const claimed = [...a, ...b].map((m) => m.id).filter((id) => ours.has(id));
    expect(claimed).toHaveLength(20);
    expect(new Set(claimed).size).toBe(20);
  });

  it('records a check and counts consecutive failures', async () => {
    const monitor = await createMonitor('Record');

    await record(monitor, down);
    await record(monitor, down);
    expect(await prisma.monitor.findUniqueOrThrow({ where: { id: monitor.id } })).toMatchObject({
      status: 'DOWN',
      failures: 2,
    });

    await record(monitor, up);
    expect(await prisma.monitor.findUniqueOrThrow({ where: { id: monitor.id } })).toMatchObject({
      status: 'UP',
      failures: 0,
    });
    expect(await checkCount(monitor.id)).toBe(3);
  });

  it('drops a result when the monitor was paused during the check', async () => {
    const monitor = await createMonitor('Paused mid-check');
    await prisma.monitor.update({
      where: { id: monitor.id },
      data: { active: false, status: 'PENDING', failures: 0 },
    });

    await record(monitor, down);

    expect(await prisma.monitor.findUniqueOrThrow({ where: { id: monitor.id } })).toMatchObject({
      status: 'PENDING',
      failures: 0,
    });
    expect(await checkCount(monitor.id)).toBe(0);
  });

  it('drops a result when the url changed during the check', async () => {
    const monitor = await createMonitor('Moved mid-check');
    await prisma.monitor.update({
      where: { id: monitor.id },
      data: { url: 'https://example.org' },
    });

    await record(monitor, down);

    expect(await prisma.monitor.findUniqueOrThrow({ where: { id: monitor.id } })).toMatchObject({
      status: 'PENDING',
    });
    expect(await checkCount(monitor.id)).toBe(0);
  });

  it('quietly drops a result when the monitor was deleted during the check', async () => {
    const monitor = await createMonitor('Deleted mid-check');
    await prisma.monitor.delete({ where: { id: monitor.id } });
    const logError = vi.spyOn(checks['logger'], 'error');

    await expect(record(monitor, up)).resolves.toBeUndefined();
    expect(logError).not.toHaveBeenCalled();
  });
});
