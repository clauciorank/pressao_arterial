"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { dashboardApi } from "@/lib/api";
import { SBCBadge } from "@/components/SBCBadge";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";

const TimeSeriesChart = dynamic(() => import("@/components/charts/TimeSeriesChart"), { ssr: false });

const PERIOD_OPTIONS = [
  { label: "7 dias", value: 7 },
  { label: "30 dias", value: 30 },
  { label: "90 dias", value: 90 },
];

export default function DashboardPage() {
  const { user } = useAuth();
  const [period, setPeriod] = useState(30);

  const { data, isLoading } = useQuery({
    queryKey: ["dashboard-stats", period],
    queryFn: () => dashboardApi.stats({ period }).then((r) => r.data),
  });

  const statsCards = data
    ? [
        { label: "Medições no período", value: data.total, unit: "" },
        { label: "Média sistólica", value: data.systolic_avg ?? "—", unit: data.systolic_avg ? " mmHg" : "" },
        { label: "Média diastólica", value: data.diastolic_avg ?? "—", unit: data.diastolic_avg ? " mmHg" : "" },
        { label: "Leituras críticas", value: data.critical_count, unit: "", alert: data.critical_count > 0 },
      ]
    : [];

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">Olá, {user?.name?.split(" ")[0]}</h2>
          <p className="text-gray-500 text-sm mt-0.5">Resumo das suas medições</p>
        </div>
        <div className="flex gap-2">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setPeriod(opt.value)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                period === opt.value
                  ? "bg-blue-600 text-white"
                  : "bg-white text-gray-600 border border-gray-300 hover:bg-gray-50"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40 text-gray-400">Carregando...</div>
      ) : (
        <>
          {/* Stats Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {statsCards.map((card) => (
              <div
                key={card.label}
                className={`bg-white rounded-xl shadow-sm border p-5 ${card.alert ? "border-red-200" : "border-gray-100"}`}
              >
                <p className="text-xs text-gray-500 mb-1">{card.label}</p>
                <p className={`text-2xl font-bold ${card.alert ? "text-red-600" : "text-gray-800"}`}>
                  {card.value}
                  <span className="text-sm font-normal text-gray-500">{card.unit}</span>
                </p>
              </div>
            ))}
          </div>

          {/* Chart */}
          {data?.recent && data.recent.length > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mb-6">
              <h3 className="text-base font-semibold text-gray-700 mb-4">Série temporal</h3>
              <TimeSeriesChart data={data.recent} />
            </div>
          )}

          {/* Classification Distribution */}
          {data?.classification_distribution && Object.keys(data.classification_distribution).length > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mb-6">
              <h3 className="text-base font-semibold text-gray-700 mb-4">Distribuição por classificação</h3>
              <div className="flex flex-wrap gap-3">
                {Object.entries(data.classification_distribution).map(([cls, count]) => (
                  <div key={cls} className="flex items-center gap-2">
                    <SBCBadge classification={cls} />
                    <span className="text-sm text-gray-600">{count as number}x</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent readings */}
          {data?.recent && data.recent.length > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
              <h3 className="text-base font-semibold text-gray-700 mb-4">Últimas leituras</h3>
              <div className="space-y-3">
                {data.recent.map((m: any) => (
                  <div key={m.id} className="flex items-center justify-between py-2 border-b border-gray-50 last:border-0">
                    <div>
                      <span className="text-sm font-medium text-gray-800">
                        {m.systolic}/{m.diastolic} mmHg
                      </span>
                      {m.pulse && <span className="text-xs text-gray-500 ml-2">· {m.pulse} bpm</span>}
                    </div>
                    <div className="flex items-center gap-3">
                      <SBCBadge classification={m.classification} />
                      <span className="text-xs text-gray-400">
                        {format(parseISO(m.measured_at), "dd/MM/yy HH:mm", { locale: ptBR })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data?.total === 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-12 text-center text-gray-400">
              Nenhuma medição no período selecionado.
            </div>
          )}
        </>
      )}
    </div>
  );
}
