"use client";

import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ReferenceLine, ResponsiveContainer,
} from "recharts";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";

interface DataPoint {
  measured_at: string;
  systolic: number;
  diastolic: number;
  pulse?: number;
}

interface Props {
  data: DataPoint[];
}

export default function TimeSeriesChart({ data }: Props) {
  const chartData = [...data]
    .sort((a, b) => new Date(a.measured_at).getTime() - new Date(b.measured_at).getTime())
    .map((d) => ({
      ...d,
      date: format(parseISO(d.measured_at), "dd/MM", { locale: ptBR }),
    }));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis dataKey="date" tick={{ fontSize: 12 }} />
        <YAxis domain={[50, 200]} tick={{ fontSize: 12 }} unit=" mmHg" width={70} />
        <Tooltip
          formatter={(value: number, name: string) => [
            `${value} ${name === "pulse" ? "bpm" : "mmHg"}`,
            name === "systolic" ? "Sistólica" : name === "diastolic" ? "Diastólica" : "Pulso",
          ]}
          labelFormatter={(label) => `Data: ${label}`}
        />
        <Legend
          formatter={(value) =>
            value === "systolic" ? "Sistólica" : value === "diastolic" ? "Diastólica" : "Pulso"
          }
        />
        {/* SBC reference lines */}
        <ReferenceLine y={140} stroke="#f97316" strokeDasharray="4 4" label={{ value: "HAS 1", position: "right", fontSize: 10 }} />
        <ReferenceLine y={120} stroke="#84cc16" strokeDasharray="4 4" label={{ value: "Normal", position: "right", fontSize: 10 }} />
        <Line type="monotone" dataKey="systolic" stroke="#ef4444" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
        <Line type="monotone" dataKey="diastolic" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
        <Line type="monotone" dataKey="pulse" stroke="#a855f7" strokeWidth={1.5} dot={{ r: 2 }} strokeDasharray="5 5" />
      </LineChart>
    </ResponsiveContainer>
  );
}
