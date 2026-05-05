"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { measurementsApi } from "@/lib/api";
import { format } from "date-fns";

const schema = z
  .object({
    systolic: z.coerce.number().int().min(60).max(300),
    diastolic: z.coerce.number().int().min(30).max(200),
    pulse: z.coerce.number().int().min(30).max(250).optional().or(z.literal("")),
    measured_at: z.string(),
    arm: z.enum(["esquerdo", "direito", ""]).optional(),
    position: z.enum(["sentado", "deitado", "em_pe", ""]).optional(),
    notes: z.string().max(500).optional(),
  })
  .refine((d) => d.systolic > d.diastolic, {
    message: "Sistólica deve ser maior que diastólica",
    path: ["systolic"],
  });

type FormData = z.infer<typeof schema>;

export default function NewMeasurementPage() {
  const router = useRouter();
  const qc = useQueryClient();

  const nowLocal = format(new Date(), "yyyy-MM-dd'T'HH:mm");

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { measured_at: nowLocal },
  });

  const mutation = useMutation({
    mutationFn: (data: any) => measurementsApi.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["measurements"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      router.push("/measurements");
    },
  });

  const onSubmit = (data: FormData) => {
    const payload = {
      ...data,
      pulse: data.pulse === "" ? null : data.pulse,
      arm: data.arm === "" ? null : data.arm,
      position: data.position === "" ? null : data.position,
      measured_at: data.measured_at ? new Date(data.measured_at).toISOString() : undefined,
    };
    mutation.mutate(payload);
  };

  return (
    <div className="max-w-xl mx-auto">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">Nova Medição</h2>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Sistólica (mmHg) <span className="text-red-500">*</span>
              </label>
              <input
                {...register("systolic")}
                type="number"
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="120"
              />
              {errors.systolic && <p className="text-red-500 text-xs mt-1">{errors.systolic.message}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Diastólica (mmHg) <span className="text-red-500">*</span>
              </label>
              <input
                {...register("diastolic")}
                type="number"
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="80"
              />
              {errors.diastolic && <p className="text-red-500 text-xs mt-1">{errors.diastolic.message}</p>}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Pulso (bpm)</label>
            <input
              {...register("pulse")}
              type="number"
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="72"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Data e hora <span className="text-red-500">*</span>
            </label>
            <input
              {...register("measured_at")}
              type="datetime-local"
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Braço</label>
              <select
                {...register("arm")}
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="">— Não informado</option>
                <option value="esquerdo">Esquerdo</option>
                <option value="direito">Direito</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Posição</label>
              <select
                {...register("position")}
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="">— Não informado</option>
                <option value="sentado">Sentado</option>
                <option value="deitado">Deitado</option>
                <option value="em_pe">Em pé</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Observações</label>
            <textarea
              {...register("notes")}
              rows={3}
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              placeholder="Contexto da medição, sintomas, medicamentos..."
            />
          </div>

          {mutation.isError && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
              {(mutation.error as any)?.response?.data?.detail || "Erro ao salvar medição"}
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => router.back()}
              className="flex-1 px-4 py-2.5 border border-gray-300 rounded-lg text-sm hover:bg-gray-50 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || mutation.isPending}
              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-medium py-2.5 rounded-lg text-sm transition-colors disabled:opacity-50"
            >
              {mutation.isPending ? "Salvando..." : "Salvar Medição"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
