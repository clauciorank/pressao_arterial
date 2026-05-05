"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { patientsApi, measurementsApi } from "@/lib/api";
import { SBCBadge } from "@/components/SBCBadge";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";

const TimeSeriesChart = dynamic(() => import("@/components/charts/TimeSeriesChart"), { ssr: false });

export default function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const { data: patient } = useQuery({
    queryKey: ["patient", id],
    queryFn: () => patientsApi.get(id).then((r) => r.data),
  });

  const { data: measurements } = useQuery({
    queryKey: ["measurements", "patient", id, page],
    queryFn: () => measurementsApi.list({ patient_id: id, page }).then((r) => r.data),
  });

  const deleteMutation = useMutation({
    mutationFn: (mId: string) => measurementsApi.delete(mId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["measurements", "patient", id] });
      setConfirmDelete(null);
    },
  });

  const totalPages = measurements ? Math.ceil(measurements.total / 20) : 1;
  const recent10 = measurements?.items?.slice(0, 10) ?? [];

  return (
    <div className="max-w-5xl mx-auto">
      <button
        onClick={() => router.back()}
        className="text-sm text-blue-600 hover:underline mb-4 flex items-center gap-1"
      >
        ← Voltar para pacientes
      </button>

      {patient && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 mb-6">
          <h2 className="text-xl font-bold text-gray-800">{patient.name}</h2>
          <p className="text-sm text-gray-500">{patient.email}</p>
          {patient.phone && <p className="text-sm text-gray-500">Tel: {patient.phone}</p>}
        </div>
      )}

      {recent10.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mb-6">
          <h3 className="text-base font-semibold text-gray-700 mb-4">Últimas 10 medições</h3>
          <TimeSeriesChart data={recent10} />
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-50">
          <h3 className="text-base font-semibold text-gray-700">Histórico completo</h3>
        </div>

        {!measurements?.items?.length ? (
          <div className="p-12 text-center text-gray-400">Nenhuma medição registrada.</div>
        ) : (
          <>
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Data</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Sistólica</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Diastólica</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Pulso</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Classificação</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {measurements.items.map((m: any) => (
                  <tr key={m.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-600">
                      {format(parseISO(m.measured_at), "dd/MM/yy HH:mm", { locale: ptBR })}
                    </td>
                    <td className="px-4 py-3 font-medium">{m.systolic}</td>
                    <td className="px-4 py-3 font-medium">{m.diastolic}</td>
                    <td className="px-4 py-3 text-gray-500">{m.pulse ?? "—"}</td>
                    <td className="px-4 py-3"><SBCBadge classification={m.classification} /></td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setConfirmDelete(m.id)}
                        className="text-xs text-red-500 hover:underline"
                      >
                        Excluir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
                <p className="text-xs text-gray-500">
                  {measurements.total} medições · página {page} de {totalPages}
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="px-3 py-1.5 text-xs border border-gray-300 rounded-md disabled:opacity-40 hover:bg-gray-50"
                  >
                    Anterior
                  </button>
                  <button
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="px-3 py-1.5 text-xs border border-gray-300 rounded-md disabled:opacity-40 hover:bg-gray-50"
                  >
                    Próxima
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 shadow-xl max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-800 mb-2">Confirmar exclusão</h3>
            <p className="text-sm text-gray-500 mb-5">Esta ação não pode ser desfeita.</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmDelete(null)} className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">Cancelar</button>
              <button
                onClick={() => deleteMutation.mutate(confirmDelete)}
                disabled={deleteMutation.isPending}
                className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700 disabled:opacity-50"
              >
                {deleteMutation.isPending ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
