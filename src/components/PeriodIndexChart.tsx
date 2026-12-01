import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CourseRecord } from '../types/academic';

interface PeriodIndexChartProps {
  courses: CourseRecord[];
  overallAverage: number;
  onNavigateToGrades: () => void;
}

interface PeriodMetricPoint {
  period: string;
  periodIndex: number;
  cumulativeIndex: number;
  uv: number;
  courseCount: number;
  isProjected?: boolean;
}

function parseUnahPeriodSortKey(label: string): number {
  const yearMatch = label.match(/(20\d{2}|19\d{2})/);
  const year = yearMatch ? Number(yearMatch[1]) : 9999;

  const upper = label.toUpperCase();
  let pac = 9;
  if (/\bIII\b|3\s*PAC|PAC\s*3/.test(upper)) pac = 3;
  else if (/\bII\b|2\s*PAC|PAC\s*2/.test(upper)) pac = 2;
  else if (/\bI\b|1\s*PAC|PAC\s*1/.test(upper)) pac = 1;

  return year * 10 + pac;
}

export function PeriodIndexChart({
  courses,
  overallAverage,
  onNavigateToGrades,
}: PeriodIndexChartProps) {
  const { data, hasProjected } = useMemo(() => {
    const approved = courses.filter((c) => c.approved && c.grade >= 65);
    const inProgress = courses.filter((c) => !c.approved && c.grade > 0);

    if (approved.length === 0 && inProgress.length === 0) {
      return { data: [] as PeriodMetricPoint[], hasProjected: false };
    }

    const grouped = new Map<string, CourseRecord[]>();
    for (const c of approved) {
      const label = (c.approvedPeriod || 'Sin período').trim();
      const list = grouped.get(label) ?? [];
      list.push(c);
      grouped.set(label, list);
    }

    const sortedPeriods = Array.from(grouped.keys()).sort((a, b) => {
      const ka = parseUnahPeriodSortKey(a);
      const kb = parseUnahPeriodSortKey(b);
      if (ka !== kb) return ka - kb;
      return a.localeCompare(b);
    });

    let runningWeightedSum = 0;
    let runningUv = 0;

    const points: PeriodMetricPoint[] = sortedPeriods.map((period) => {
      const list = grouped.get(period) ?? [];
      const periodUv = list.reduce((s, c) => s + c.uv, 0);
      const periodWeighted = list.reduce((s, c) => s + c.grade * c.uv, 0);
      runningWeightedSum += periodWeighted;
      runningUv += periodUv;

      return {
        period,
        periodIndex: periodUv > 0 ? Number((periodWeighted / periodUv).toFixed(1)) : 0,
        cumulativeIndex: runningUv > 0 ? Number((runningWeightedSum / runningUv).toFixed(1)) : 0,
        uv: periodUv,
        courseCount: list.length,
        isProjected: false,
      };
    });

    if (inProgress.length > 0) {
      const projUv = inProgress.reduce((s, c) => s + c.uv, 0);
      const projWeighted = inProgress.reduce((s, c) => s + c.grade * c.uv, 0);
      const activeLabel =
        inProgress.find((c) => c.approvedPeriod.trim())?.approvedPeriod.trim() || 'Actual';
      const nextSum = runningWeightedSum + projWeighted;
      const nextUv = runningUv + projUv;

      points.push({
        period: `${activeLabel} (est.)`,
        periodIndex: projUv > 0 ? Number((projWeighted / projUv).toFixed(1)) : 0,
        cumulativeIndex: nextUv > 0 ? Number((nextSum / nextUv).toFixed(1)) : 0,
        uv: projUv,
        courseCount: inProgress.length,
        isProjected: true,
      });
    }

    return { data: points, hasProjected: inProgress.length > 0 };
  }, [courses]);

  const officialPoints = data.filter((p) => !p.isProjected);
  const latest = officialPoints.length > 0 ? officialPoints[officialPoints.length - 1] : null;
  const previous = officialPoints.length > 1 ? officialPoints[officialPoints.length - 2] : null;
  const delta =
    latest && previous ? Number((latest.periodIndex - previous.periodIndex).toFixed(1)) : null;

  return (
    <section
      aria-label="Historial de índices académicos por período"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Evolución de Índice Académico por Período
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Índice ponderado por UV en cada PAC cursado (mínimo de aprobación UNAH: 65%)
          </p>
        </div>

        {data.length > 0 && (
          <div className="flex items-center gap-4 text-xs tabular-nums">
            <span className="text-slate-500">
              Índice oficial:{' '}
              <strong className="font-mono text-slate-900">
                {overallAverage > 0 ? `${overallAverage.toFixed(1)}%` : '—'}
              </strong>
            </span>
            {delta !== null && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span
                  className={`font-mono font-semibold ${
                    delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {delta >= 0 ? `+${delta.toFixed(1)}%` : `${delta.toFixed(1)}%`} vs. PAC anterior
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {data.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-200 rounded-lg space-y-3">
          <p className="text-sm font-semibold text-slate-900">
            Aún no hay períodos con notas registradas
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Registra tus clases aprobadas o en curso con su nota y período (PAC) para visualizar tu evolución académica barra por barra.
          </p>
          <button
            type="button"
            onClick={onNavigateToGrades}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            Registrar Notas
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                barCategoryGap="24%"
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="period"
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 65, 80, 100]}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <ReferenceLine
                  y={65}
                  stroke="#d97706"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Mín. 65%',
                    position: 'insideTopRight',
                    fill: '#b45309',
                    fontSize: 11,
                  }}
                />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0].payload as PeriodMetricPoint;
                    return (
                      <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1">
                        <p className="font-bold text-slate-900">{item.period}</p>
                        <p className="text-slate-700 font-mono tabular-nums">
                          {item.isProjected ? 'Índice anticipado:' : 'Índice del período:'}{' '}
                          <strong className="text-slate-900">{item.periodIndex}%</strong>
                        </p>
                        <p className="text-slate-500 font-mono tabular-nums">
                          {item.isProjected ? 'Índice general proyectado:' : 'Índice acumulado:'}{' '}
                          {item.cumulativeIndex}%
                        </p>
                        <p className="text-slate-500 tabular-nums pt-0.5 border-t border-slate-100">
                          {item.courseCount} {item.courseCount === 1 ? 'clase' : 'clases'} · {item.uv} UV
                        </p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="periodIndex" radius={[6, 6, 0, 0]} maxBarSize={56}>
                  {data.map((entry, idx) => {
                    const lastOfficialIdx = hasProjected ? data.length - 2 : data.length - 1;
                    const fill = entry.isProjected
                      ? '#4f46e5'
                      : idx === lastOfficialIdx
                        ? '#f59e0b'
                        : '#0f172a';
                    return <Cell key={entry.period} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-900 inline-block" aria-hidden="true" />
                Períodos anteriores
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" aria-hidden="true" />
                Último período oficial
              </span>
              {hasProjected && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 inline-block" aria-hidden="true" />
                  Período en curso (anticipado)
                </span>
              )}
            </div>
            <span className="font-mono tabular-nums">
              {officialPoints.length} {officialPoints.length === 1 ? 'período oficial' : 'períodos oficiales'}
              {hasProjected ? ' + 1 en curso' : ''}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
