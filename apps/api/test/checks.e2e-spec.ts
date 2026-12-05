import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { ChecksService } from '../src/checks/checks.service.js';
import { MonitorsService } from '../src/monitors/monitors.service.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Checks (e2e)', () => {
  const email = `checks-${Date.now()}@example.com`;
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let checks: ChecksService;
  let monitors: MonitorsService;
  let userId: string;

  const up = { ranAt: new Date(), success: true, statusCode: 200, responseTimeMs: 12, error: null };
  const down = { ...up, success: false, statusCode: 503, error: 'HTTP 503' };

  const createMonitor = (name: string, data: object = {}) =>
    prisma.monitor.create({
      data: { name, url: 'https://example.com', userId, checkEverySeconds: 60, ...data },
    });
  const claim = () => checks['claimDueMonitors']();
  const record = async (
    monitor: { id: string; url: string; timeoutSeconds: number },
    result: object,
  ) => {
    const failures =
      (await prisma.monitor.findUnique({ where: { id: monitor.id } }))?.failures ?? 0;
    return checks['recordCheckResult'](result as typeof up, { ...monitor, failures });
  };
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 5, 14, minute));
  const fail = (minute: number, error = 'HTTP 503') => ({ ...down, ranAt: at(minute), error });
  const succeed = (minute: number) => ({ ...up, ranAt: at(minute) });
  const monitorState = (id: string) => prisma.monitor.findUniqueOrThrow({ where: { id } });
  const incidentsOf = (monitorId: string) =>
    prisma.incident.findMany({ where: { monitorId }, orderBy: { startedAt: 'asc' } });
  const checkCount = (monitorId: string) => prisma.check.count({ where: { monitorId } });

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot(), PrismaModule],
      providers: [ChecksService, MonitorsService],
    }).compile();
    prisma = moduleRef.get(PrismaService);
    checks = moduleRef.get(ChecksService);
    monitors = moduleRef.get(MonitorsService);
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

    await record(monitor, fail(0));
    await record(monitor, fail(1));
    expect(await monitorState(monitor.id)).toMatchObject({ status: 'PENDING', failures: 2 });

    await record(monitor, succeed(2));
    expect(await monitorState(monitor.id)).toMatchObject({ status: 'UP', failures: 0 });
    expect(await checkCount(monitor.id)).toBe(3);
    expect(await incidentsOf(monitor.id)).toHaveLength(0);
  });

  it('opens one incident on the third failure, starting at the first', async () => {
    const monitor = await createMonitor('Outage');

    await record(monitor, fail(0, 'Timeout'));
    await record(monitor, fail(1));
    expect(await incidentsOf(monitor.id)).toHaveLength(0);

    await record(monitor, fail(2, 'ECONNREFUSED'));
    expect(await monitorState(monitor.id)).toMatchObject({ status: 'DOWN', failures: 3 });
    expect(await incidentsOf(monitor.id)).toEqual([
      expect.objectContaining({ startedAt: at(0), resolvedAt: null, cause: 'ECONNREFUSED' }),
    ]);

    await record(monitor, fail(3));
    await record(monitor, fail(4));
    expect(await monitorState(monitor.id)).toMatchObject({ status: 'DOWN', failures: 5 });
    expect(await incidentsOf(monitor.id)).toHaveLength(1);
  });

  it('resolves the incident on the next success', async () => {
    const monitor = await createMonitor('Recovers');
    for (const minute of [0, 1, 2, 3]) await record(monitor, fail(minute));

    await record(monitor, succeed(4));

    expect(await monitorState(monitor.id)).toMatchObject({ status: 'UP', failures: 0 });
    expect(await incidentsOf(monitor.id)).toEqual([
      expect.objectContaining({ startedAt: at(0), resolvedAt: at(4) }),
    ]);
  });

  it('a new outage after recovery opens a second incident', async () => {
    const monitor = await createMonitor('Twice');
    for (const minute of [0, 1, 2]) await record(monitor, fail(minute));
    await record(monitor, succeed(3));
    for (const minute of [4, 5, 6]) await record(monitor, fail(minute));

    const incidents = await incidentsOf(monitor.id);
    expect(incidents.map((i) => [i.startedAt, i.resolvedAt])).toEqual([
      [at(0), at(3)],
      [at(4), null],
    ]);
  });

  it('pausing or moving a down monitor resolves its incident', async () => {
    for (const changes of [{ active: false }, { url: 'https://example.org' }]) {
      const monitor = await createMonitor(`Changed ${JSON.stringify(changes)}`);
      for (const minute of [0, 1, 2]) await record(monitor, fail(minute));

      await monitors.update(userId, monitor.id, changes);

      expect(await monitorState(monitor.id)).toMatchObject({ status: 'PENDING', failures: 0 });
      const [incident] = await incidentsOf(monitor.id);
      expect(incident.resolvedAt).not.toBeNull();
    }
  });

  it('the database refuses a second open incident for one monitor', async () => {
    const monitor = await createMonitor('Unique');
    const open = () =>
      prisma.incident.create({ data: { monitorId: monitor.id, startedAt: at(0), cause: 'x' } });

    await open();
    await expect(open()).rejects.toMatchObject({ code: 'P2002' });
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
