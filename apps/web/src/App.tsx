// Temporary UI kit preview with synthetic data. Replaced by the router in issue #7.
import { ArrowLeft, LogOut, Plus } from 'lucide-react';
import { useState } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AppShell,
  axisProps,
  AuthLayout,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormError,
  IncidentTable,
  LoadingState,
  MonitorList,
  MonitorRow,
  PageHeader,
  RESPONSE_BANDS,
  bandTicks,
  SegmentedControl,
  Select,
  Skeleton,
  Stat,
  StatRow,
  StatusDot,
  TextField,
  useChartColors,
  type MonitorState,
  type Reading,
} from './ui';

const NOW = Date.parse('2026-12-14T10:00:00Z');

// Deterministic fake history: `fails` lists which of the last 20 checks failed.
function readings(base: number, fails: number[] = [], count = 20): Reading[] {
  return Array.from({ length: count }, (_, i) => ({
    at: new Date(NOW - (count - i) * 60_000).toISOString(),
    success: !fails.includes(i),
    responseTimeMs: Math.round(base + ((i * 37) % 60) - 30),
  }));
}

const MONITORS: {
  id: string;
  name: string;
  url: string;
  status: MonitorState;
  readings: Reading[];
  last: number | null;
  uptime: number | null;
  checked: string | null;
}[] = [
  {
    id: '1',
    name: 'Payments API',
    url: 'https://api.example-shop.dev/health',
    status: 'DOWN',
    readings: readings(410, [15, 16, 17, 18, 19]),
    last: null,
    uptime: 96.53,
    checked: '12 s ago',
  },
  {
    id: '2',
    name: 'Marketing site',
    url: 'https://example-shop.dev',
    status: 'UP',
    readings: readings(182, [6]),
    last: 176,
    uptime: 99.93,
    checked: '40 s ago',
  },
  {
    id: '3',
    name: 'Docs',
    url: 'https://docs.example-shop.dev',
    status: 'UP',
    readings: readings(95),
    last: 101,
    uptime: 100,
    checked: '8 s ago',
  },
  {
    id: '4',
    name: 'Image CDN',
    url: 'https://cdn.example-shop.dev/ping.gif',
    status: 'UP',
    readings: readings(640, [9, 10]),
    last: 655,
    uptime: 99.31,
    checked: '1 min ago',
  },
  {
    id: '5',
    name: 'Status webhook',
    url: 'https://hooks.example-shop.dev/stillup',
    status: 'PENDING',
    readings: [],
    last: null,
    uptime: null,
    checked: null,
  },
  {
    id: '6',
    name: 'Old admin panel',
    url: 'https://legacy-admin.example-shop.dev',
    status: 'PAUSED',
    readings: readings(320, [], 7),
    last: 318,
    uptime: 100,
    checked: '3 days ago',
  },
];

const CHART = Array.from({ length: 48 }, (_, i) => ({
  t: new Date(NOW - (48 - i) * 30 * 60_000).toISOString().slice(11, 16),
  avgMs: i > 40 && i < 44 ? null : Math.round(180 + 60 * Math.sin(i / 4) + (i === 30 ? 900 : 0)),
}));

function ResponseChart() {
  const c = useChartColors();
  return (
    <div style={{ height: 260 }}>
      <ResponsiveContainer>
        <ComposedChart data={CHART} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          {RESPONSE_BANDS.map((b) => (
            <ReferenceArea
              key={b.label}
              y1={b.from}
              y2={b.to ?? 1300}
              fill={c[b.field]}
              fillOpacity={0.6}
              ifOverflow="hidden"
              label={{ value: b.label, position: 'insideTopRight', fill: c.inkSoft, fontSize: 11 }}
            />
          ))}
          <CartesianGrid stroke={c.ruleStrong} strokeDasharray="2 3" vertical={false} />
          <XAxis dataKey="t" {...axisProps(c)} interval={7} />
          <YAxis
            {...axisProps(c)}
            domain={[0, 1300]}
            ticks={bandTicks(1300)}
            unit=" ms"
            width={84}
          />
          <Tooltip
            contentStyle={{ background: c.paper, border: `1px solid ${c.rule}`, borderRadius: 2 }}
            labelStyle={{ color: c.inkSoft }}
          />
          <Line
            dataKey="avgMs"
            name="Avg response"
            type="linear"
            stroke={c.pen}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: c.paper, stroke: c.pen, strokeWidth: 2 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

const section = { display: 'grid', gap: 'var(--s4)', marginTop: 'var(--s7)' } as const;

export default function App() {
  const [window, setWindow] = useState<'24h' | '7d'>('24h');
  const [confirming, setConfirming] = useState(false);
  const count = (s: MonitorState) => MONITORS.filter((m) => m.status === s).length;

  return (
    <AppShell
      actions={
        <>
          <span>demo@example.com</span>
          <Button variant="shell" size="sm" icon={<LogOut size={16} aria-hidden />}>
            Log out
          </Button>
        </>
      }
    >
      <PageHeader
        title="Monitors"
        description={
          <>
            <span className="figure">{count('UP')}</span> up ·{' '}
            <span className="figure">{count('DOWN')}</span> down ·{' '}
            <span className="figure">{count('PENDING')}</span> pending ·{' '}
            <span className="figure">{count('PAUSED')}</span> paused · UI kit preview, synthetic
            data
          </>
        }
        actions={
          <Button variant="primary" icon={<Plus size={16} aria-hidden />}>
            Add monitor
          </Button>
        }
      />

      <MonitorList>
        {MONITORS.map((m) => (
          <MonitorRow
            key={m.id}
            status={m.status}
            title={<a href={`#monitor-${m.id}`}>{m.name}</a>}
            url={m.url}
            readings={m.readings}
            lastResponseMs={m.last}
            uptimePct={m.uptime}
            checkedLabel={m.checked}
          />
        ))}
      </MonitorList>

      <section style={section} aria-labelledby="detail">
        <PageHeader
          title={<span id="detail">Payments API</span>}
          description="https://api.example-shop.dev/health · checked every 60 s"
          back={
            <a href="#">
              <ArrowLeft size={14} aria-hidden /> All monitors
            </a>
          }
          actions={
            <>
              <StatusDot status="DOWN" />
              <Button size="sm">Pause</Button>
              <Button size="sm">Edit</Button>
              <Button size="sm" variant="danger" onClick={() => setConfirming(true)}>
                Delete
              </Button>
            </>
          }
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 'var(--text-lg)' }}>Response time</h2>
          <SegmentedControl
            label="Time window"
            value={window}
            onChange={setWindow}
            options={[
              { value: '24h', label: '24 h' },
              { value: '7d', label: '7 d' },
            ]}
          />
        </div>
        <StatRow>
          <Stat label="Uptime" value="96.53" unit="%" tone="DOWN" />
          <Stat label="Average" value={412} unit="ms" />
          <Stat label="p95" value={688} unit="ms" />
          <Stat label="Incidents" value={2} />
        </StatRow>
        <ResponseChart />
        <h2 style={{ fontSize: 'var(--text-lg)' }}>Incidents</h2>
        <IncidentTable
          incidents={[
            { id: 'a', started: '14 Dec, 09:55', duration: null, cause: 'HTTP 503' },
            { id: 'b', started: '13 Dec, 22:10', duration: '6 min', cause: 'Timeout' },
          ]}
        />
      </section>

      <section style={section} aria-labelledby="states">
        <h2 id="states" style={{ fontSize: 'var(--text-lg)' }}>
          States
        </h2>
        <EmptyState title="No monitors yet" action={<Button variant="primary">Add monitor</Button>}>
          Add a URL and StillUp checks it every minute, records how fast it answers, and opens an
          incident after three failed checks in a row.
        </EmptyState>
        <ErrorState onRetry={() => {}} />
        <div style={{ display: 'grid', gap: 'var(--s2)' }}>
          <Skeleton height="3.25rem" />
          <Skeleton height="3.25rem" />
        </div>
        <LoadingState />
      </section>

      <section style={section} aria-labelledby="forms">
        <h2 id="forms" style={{ fontSize: 'var(--text-lg)' }}>
          Forms
        </h2>
        <div style={{ display: 'grid', gap: 'var(--s4)', maxWidth: '28rem' }}>
          <FormError>This address is private and can’t be monitored.</FormError>
          <TextField label="Name" placeholder="Payments API" />
          <TextField
            label="URL"
            defaultValue="ftp://example.com"
            error="Use an http:// or https:// address."
          />
          <Select label="Check every" defaultValue="60">
            <option value="30">30 seconds</option>
            <option value="60">1 minute</option>
            <option value="300">5 minutes</option>
          </Select>
          <div style={{ display: 'flex', gap: 'var(--s2)', flexWrap: 'wrap' }}>
            <Button variant="primary">Save monitor</Button>
            <Button variant="primary" loading>
              Saving
            </Button>
            <Button>Cancel</Button>
            <Button variant="ghost">Ghost</Button>
            <Button disabled>Disabled</Button>
          </div>
        </div>
      </section>

      <section style={section} aria-labelledby="auth">
        <h2 id="auth" style={{ fontSize: 'var(--text-lg)' }}>
          Auth layout
        </h2>
        <div style={{ border: '1px solid var(--rule)', overflow: 'hidden', maxHeight: 520 }}>
          <AuthLayout>
            <h1 style={{ fontSize: 'var(--text-xl)', marginBottom: 'var(--s5)' }}>Log in</h1>
            <div style={{ display: 'grid', gap: 'var(--s4)' }}>
              <TextField label="Email" type="email" autoComplete="email" />
              <TextField label="Password" type="password" autoComplete="current-password" />
              <Button variant="primary">Log in</Button>
            </div>
          </AuthLayout>
        </div>
      </section>

      <ConfirmDialog
        open={confirming}
        title="Delete Payments API?"
        confirmLabel="Delete monitor"
        onConfirm={() => setConfirming(false)}
        onCancel={() => setConfirming(false)}
      >
        Its check history and incidents will be removed. This can’t be undone.
      </ConfirmDialog>
    </AppShell>
  );
}
