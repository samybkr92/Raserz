import React, { useState } from 'react';
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Legend,
} from 'recharts';
import { getDriverComparisonData } from '../data/driverTelemetry';
import { driverById } from '../data/roster';

interface DriverTelemetryChartProps {
  driverId: string;
}

export const DriverTelemetryChart: React.FC<DriverTelemetryChartProps> = ({ driverId }) => {
  const [chartType, setChartType] = useState<'radar' | 'bar'>('radar');
  const data = getDriverComparisonData(driverId);
  const driver = driverById(driverId);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const customTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-black/95 border border-white/20 p-2.5 rounded shadow-xl text-xs font-mono-tech flex flex-col gap-1 backdrop-blur-md">
          <div className="font-head font-extrabold uppercase text-white tracking-wider text-xs border-b border-white/10 pb-1">
            {label}
          </div>
          {payload.map((entry: any) => (
            <div key={entry.name} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5" style={{ color: entry.color }}>
                <span className="w-2 h-2 rounded-full inline-block" style={{ background: entry.color }} />
                <span>{entry.name}:</span>
              </span>
              <span className="font-bold text-white">{entry.value} PTS</span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="rz-panel p-3 flex flex-col gap-2.5 border border-white/15 bg-black/80">
      {/* Header and Toggle */}
      <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
        <div className="flex items-center gap-2">
          <span className="w-2 h-3 bg-[#ff2b3d] inline-block skew-x-[-15deg]" />
          <div>
            <div className="font-mono-tech text-[9px] font-bold tracking-[0.25em] text-[#a2a7af] uppercase">
              TELEMETRY COMPARATOR
            </div>
            <div className="font-head font-extrabold text-sm uppercase tracking-wider text-white">
              {driver.name} vs FIELD AVERAGE
            </div>
          </div>
        </div>

        <div className="flex items-center border border-white/15 bg-black p-0.5 rounded">
          <button
            type="button"
            onClick={() => setChartType('radar')}
            className={`px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase transition cursor-pointer ${
              chartType === 'radar'
                ? 'bg-white text-black'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            RADAR
          </button>
          <button
            type="button"
            onClick={() => setChartType('bar')}
            className={`px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase transition cursor-pointer ${
              chartType === 'bar'
                ? 'bg-white text-black'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            BARS
          </button>
        </div>
      </div>

      {/* Main Chart Canvas */}
      <div className="w-full h-44 relative flex items-center justify-center">
        {chartType === 'radar' ? (
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart cx="50%" cy="50%" outerRadius="72%" data={data}>
              <PolarGrid stroke="#262626" />
              <PolarAngleAxis
                dataKey="subject"
                tick={{ fill: '#e5e5e5', fontSize: 10, fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 600 }}
              />
              <PolarRadiusAxis
                angle={30}
                domain={[60, 100]}
                tick={false}
                axisLine={false}
              />
              <Tooltip content={customTooltip} />
              {/* Field Average Baseline */}
              <Radar
                name="Field Average"
                dataKey="fieldAvg"
                stroke="#64748b"
                strokeWidth={1.5}
                strokeDasharray="3 3"
                fill="#64748b"
                fillOpacity={0.2}
              />
              {/* Selected Driver Profile */}
              <Radar
                name={driver.name}
                dataKey="driver"
                stroke="#ff2b3d"
                strokeWidth={2}
                fill="#ff2b3d"
                fillOpacity={0.4}
              />
            </RadarChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
              <XAxis
                dataKey="subject"
                tick={{ fill: '#a3a3a3', fontSize: 9, fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                axisLine={{ stroke: '#333' }}
                tickLine={false}
              />
              <YAxis
                domain={[60, 100]}
                tick={{ fill: '#737373', fontSize: 9, fontFamily: 'Barlow Semi Condensed, sans-serif' }}
                axisLine={{ stroke: '#333' }}
                tickLine={false}
              />
              <Tooltip content={customTooltip} />
              <Legend
                wrapperStyle={{ fontSize: 10, fontFamily: 'Barlow Semi Condensed, sans-serif', paddingTop: 4 }}
                iconSize={8}
              />
              <Bar name={driver.name} dataKey="driver" fill="#ff2b3d" radius={[2, 2, 0, 0]} />
              <Bar name="Field Average" dataKey="fieldAvg" fill="#64748b" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Metric Delta Indicators Grid */}
      <div className="grid grid-cols-5 gap-1 pt-1 border-t border-white/10">
        {data.map((m) => {
          const isPositive = m.delta >= 0;
          return (
            <div
              key={m.subject}
              className="bg-black/90 border border-white/10 p-1.5 flex flex-col items-center text-center"
            >
              <span className="font-mono-tech text-[8px] font-bold text-neutral-400 uppercase truncate w-full">
                {m.subject}
              </span>
              <span className="font-head font-black text-sm text-white leading-none my-0.5">
                {m.driver}
              </span>
              <span
                className={`font-mono-tech text-[9px] font-bold leading-none ${
                  isPositive ? 'text-[#ff2b3d]' : 'text-[#ff1e38]'
                }`}
              >
                {m.deltaPercent}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
