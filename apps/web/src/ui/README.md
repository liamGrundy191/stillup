# UI kit

The look of StillUp lives here, so pages only compose components. **Pages don't write CSS**: if something looks wrong or is missing, it's a kit change.

Import everything from `./ui` (or `../ui`):

```tsx
import { AppShell, PageHeader, Button, MonitorList, MonitorRow } from '../ui';
```

`global.css` is imported once in `main.tsx`. It loads the fonts and tokens and styles the browser defaults (selection, focus ring, scrollbars).

## The idea

Monitoring drawn as a hospital **observation chart**: readings taken at a fixed interval, plotted on a ruled grid, moving through coloured bands until a threshold calls for action.

- **Three bands do every state job:** sage = up, ochre = pending, coral-red = down. Each has a `-field` (pale fill), `-edge` (outline / plotted line) and `-ink` (text) token in `tokens.css`.
- **State is never colour alone:** up is a solid cell, pending is dashed, down is doubled, paused is struck through.
- **Every number** is Atkinson Hyperlegible Mono at one size with tabular figures, so columns line up. Wrap loose figures in `<span className="figure">`.
- Light and dark follow the system setting.

## Components

| Component                             | Use it for                                 | Notes                                                                                                                                                                                                                                                          |
| ------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AppShell`                            | Every logged-in page                       | `actions` = right side of the navy band (email + log out). `brand={(content, className) => <Link to="/" className={className}>{content}</Link>}` makes the wordmark a router link.                                                                             |
| `AuthLayout`                          | Login / register                           | One card on a ruled background. Put the `<h1>` and the form inside.                                                                                                                                                                                            |
| `PageHeader`                          | Page title row                             | `title`, `description`, `actions` (buttons), `back` (a link).                                                                                                                                                                                                  |
| `Button`                              | Actions                                    | `variant`: `primary` (one per screen), `secondary` (default), `ghost`, `danger` (outline), `dangerSolid`, `shell` (inside the navy band). `loading` shows a spinner and disables it. `icon={<Plus size={16} aria-hidden />}` with an icon from `lucide-react`. |
| `buttonClass(variant, size)`          | A router `<Link>` that looks like a button | `<Link to="/monitors/new" className={buttonClass('primary')}>`                                                                                                                                                                                                 |
| `TextField`                           | Text inputs                                | Takes all `<input>` props plus `label`, `error`, `hint`. `error` turns it red and links the message for screen readers.                                                                                                                                        |
| `Select`                              | Dropdowns                                  | Same as `TextField`, with `<option>` children.                                                                                                                                                                                                                 |
| `FormError`                           | A form-level error (server said no)        | Put it above the fields.                                                                                                                                                                                                                                       |
| `StatusDot`                           | A monitor's state                          | `status`: `'UP' \| 'DOWN' \| 'PENDING' \| 'PAUSED'`. A paused monitor is `PAUSED` here even though the DB status is `PENDING`: map it as `m.isActive ? m.status : 'PAUSED'`. `hideLabel` keeps the word for screen readers only.                               |
| `ReadingsStrip`                       | The last checks as cells                   | `readings`: `{ at, success, responseTimeMs }[]`, **oldest first**. The 3rd failure in a row is outlined (where the incident opens). The newest cell animates in when it's new.                                                                                 |
| `MonitorList` + `MonitorRow`          | The dashboard table                        | `title={<Link to={`/monitors/${m.id}`}>{m.name}</Link>}`: the whole row becomes clickable. Down rows get the red band; sort them first yourself. Stacks on phones.                                                                                             |
| `StatRow` + `Stat`                    | Uptime / avg / p95 / incidents             | `value={null}` shows "—". `tone="DOWN"` turns the value red (e.g. uptime under 99 %).                                                                                                                                                                          |
| `SegmentedControl`                    | 24 h / 7 d toggle                          | Radio buttons underneath, so arrow keys work. Generic over the value type.                                                                                                                                                                                     |
| `IncidentTable`                       | Incident history                           | Pass pre-formatted strings; `duration: null` = ongoing (sits in the red band).                                                                                                                                                                                 |
| `ConfirmDialog`                       | "Delete monitor?"                          | Controlled: you own `open`. Native `<dialog>`: Esc and focus trapping come free. `pending` while the request runs.                                                                                                                                             |
| `EmptyState`                          | No data yet                                | `title`, children (one sentence), `action` (a button).                                                                                                                                                                                                         |
| `ErrorState`                          | A query failed                             | `onRetry={() => refetch()}`, `retrying={isRefetching}`.                                                                                                                                                                                                        |
| `LoadingState`, `Skeleton`, `Spinner` | Loading                                    | `LoadingState` for a whole page; `Skeleton height="3.25rem"` rows for lists.                                                                                                                                                                                   |

## Charts (Recharts)

Recharts draws SVG, which can't read CSS variables, so `useChartColors()` reads the tokens as plain colours and updates when the theme changes.

```tsx
const c = useChartColors();
const max = 1300; // e.g. round your data max up to the next 100

<ResponsiveContainer height={260}>
  <ComposedChart data={points}>
    {RESPONSE_BANDS.map((b) => (
      <ReferenceArea
        key={b.label}
        y1={b.from}
        y2={b.to ?? max}
        fill={c[b.field]}
        fillOpacity={0.6}
        ifOverflow="hidden"
        label={{ value: b.label, position: 'insideTopRight', fill: c.inkSoft, fontSize: 11 }}
      />
    ))}
    <CartesianGrid stroke={c.ruleStrong} strokeDasharray="2 3" vertical={false} />
    <XAxis dataKey="t" {...axisProps(c)} />
    <YAxis {...axisProps(c)} domain={[0, max]} ticks={bandTicks(max)} unit=" ms" width={84} />
    <Line
      type="linear"
      dataKey="avgMs"
      stroke={c.pen}
      strokeWidth={2}
      dot={false}
      activeDot={{ r: 4, fill: c.paper, stroke: c.pen }}
    />
  </ComposedChart>
</ResponsiveContainer>;
```

The bands behind the line are the obs chart's score bands (under 300 ms fast, under 1 s slow, above that very slow), and `bandTicks` puts a rule on every band edge. No dots on normal points: at phone width they merge into a beaded line. `App.tsx` has a working example until #7 replaces it.
