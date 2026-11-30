import { useEffect, useState } from 'react';

const VARS = {
  ink: '--ink',
  inkSoft: '--ink-soft',
  rule: '--rule',
  ruleStrong: '--rule-strong',
  paper: '--paper-raised',
  pen: '--pen',
  upField: '--up-field',
  warnField: '--warn-field',
  downField: '--down-field',
  downEdge: '--down-edge',
} as const;

export type ChartColors = Record<keyof typeof VARS, string>;

function read(): ChartColors {
  const css = getComputedStyle(document.documentElement);
  return Object.fromEntries(
    Object.entries(VARS).map(([key, name]) => [key, css.getPropertyValue(name).trim()]),
  ) as ChartColors;
}

/**
 * Token colours as plain strings for Recharts (SVG props can't read CSS variables).
 * Re-reads when the system switches between light and dark.
 */
export function useChartColors(): ChartColors {
  const [colors, setColors] = useState(read);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const update = () => setColors(read());
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return colors;
}

/**
 * Response-time bands drawn behind the chart, like the score bands on an obs chart.
 * Use with Recharts `<ReferenceArea y1={from} y2={to} fill={colors[field]} />`.
 */
export const RESPONSE_BANDS = [
  { from: 0, to: 300, field: 'upField', label: 'Fast' },
  { from: 300, to: 1000, field: 'warnField', label: 'Slow' },
  { from: 1000, to: undefined, field: 'downField', label: 'Very slow' },
] as const;

/** Y-axis ticks on the band edges, so every band meets a rule. `max` is the top of the axis. */
export const bandTicks = (max: number) => [0, 300, 1000, ...(max > 1000 ? [max] : [])];

/** Shared props so every chart has the same axes and type. */
export const axisProps = (c: ChartColors) => ({
  stroke: c.rule,
  tick: { fill: c.inkSoft, fontSize: 12, fontFamily: 'var(--font-figure)' },
  tickLine: false,
});
