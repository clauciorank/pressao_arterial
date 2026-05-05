"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { measurementsApi } from "@/lib/api";
import { SBCBadge } from "@/components/SBCBadge";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";

const ARM_LABEL: Record<string, string> = { esquerdo: "Esq.", direito: "Dir." };
const POSITION_LABEL: Record<string, string> = { sentado: "Sentado", deitado: "Deitado", em_pe: "Em pé" };

export default function MeasurementsPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["measurements", page],
    queryFn: () => measurementsApi.list({ page }).then((r) => r.data),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => measurementsApi.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["measurements"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setConfirmDelete(null);
    },
  });

  const totalPages = data ? Math.ceil(data.total / 20) : 1;

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-gray-800">Minhas Medições</h2>
        <Link
          href="/measurements/new"
          className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
        >
          + Nova medição
        </Link>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-gray-400">Carregando...</div>
        ) : !data?.items?.length ? (
          <div className="p-12 text-center text-gray-400">
            Nenhuma medição registrada ainda.{" "}
            <Link href="/measurements/new" className="text-blue-600 underline">Adicionar primeira medição</Link>
          </div>
        ) : (
          <>
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Data</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Sistólica</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Diastólica</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Pulso</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Classificação</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Braço</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Posição</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {data.items.map((m: any) => {
                  const createdAt = new Date(m.created_at);
                  const canEdit = (Date.now() - createdAt.getTime()) < 10 * 60 * 1000;
                  return (
                    <tr key={m.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 text-gray-600">
                        {format(parseISO(m.measured_at), "dd/MM/yy HH:mm", { locale: ptBR })}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-800">{m.systolic}</td>
                      <td className="px-4 py-3 font-medium text-gray-800">{m.diastolic}</td>
                      <td className="px-4 py-3 text-gray-600">{m.pulse ?? "—"}</td>
                      <td className="px-4 py-3"><SBCBadge classification={m.classification} /></td>
                      <td className="px-4 py-3 text-gray-500">{m.arm ? ARM_LABEL[m.arm] : "—"}</td>
                      <td className="px-4 py-3 text-gray-500">{m.position ? POSITION_LABEL[m.position] : "—"}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2 justify-end">
                          {canEdit && (
                            <Link
                              href={`/measurements/${m.id}/edit`}
                              className="text-xs text-blue-600 hover:underline"
                            >
                              Editar
                            </Link>
                          )}
                          <button
                            onClick={() => setConfirmDelete(m.id)}
                            className="text-xs text-red-500 hover:underline"
                          >
                            Excluir
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
                <p className="text-xs text-gray-500">
                  {data.total} medições · página {page} de {totalPages}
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

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 shadow-xl max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-800 mb-2">Confirmar exclusão</h3>
            <p className="text-sm text-gray-500 mb-5">Esta ação não pode ser desfeita.</p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmDelete(null)}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50"
              >
                Cancelar
              </button>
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
