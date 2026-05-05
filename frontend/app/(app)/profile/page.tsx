"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { profileApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const schema = z.object({
  name: z.string().min(2, "Nome muito curto"),
  crm: z.string().regex(/^\d{4,6}\/[A-Z]{2}$/, "Formato: 123456/SP").optional().or(z.literal("")),
  specialty: z.string().optional(),
  phone: z.string().optional(),
});

type FormData = z.infer<typeof schema>;

export default function ProfilePage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: profile } = useQuery({
    queryKey: ["profile"],
    queryFn: () => profileApi.get().then((r) => r.data),
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    if (profile) {
      reset({
        name: profile.name ?? "",
        crm: profile.crm ?? "",
        specialty: profile.specialty ?? "",
        phone: profile.phone ?? "",
      });
    }
  }, [profile, reset]);

  const mutation = useMutation({
    mutationFn: (data: FormData) => profileApi.update(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["profile"] }),
  });

  return (
    <div className="max-w-xl mx-auto">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">Meu Perfil</h2>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="mb-6 pb-5 border-b border-gray-100">
          <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">E-mail</p>
          <p className="text-sm text-gray-700">{profile?.email}</p>
          <p className="text-xs text-gray-400 mt-2 uppercase tracking-wider">Perfil</p>
          <p className="text-sm text-gray-700 capitalize">
            {user?.role === "admin" ? "Administrador" : "Paciente"}
          </p>
        </div>

        <form onSubmit={handleSubmit((d) => mutation.mutate(d))} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nome completo</label>
            <input
              {...register("name")}
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name.message}</p>}
          </div>

          {user?.role === "admin" && (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">CRM</label>
                <input
                  {...register("crm")}
                  placeholder="123456/SP"
                  className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {errors.crm && <p className="text-red-500 text-xs mt-1">{errors.crm.message}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Especialidade</label>
                <input
                  {...register("specialty")}
                  placeholder="Cardiologia"
                  className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Telefone</label>
            <input
              {...register("phone")}
              placeholder="(11) 99999-9999"
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {mutation.isSuccess && (
            <div className="bg-green-50 border border-green-200 text-green-700 rounded-lg px-4 py-3 text-sm">
              Perfil atualizado com sucesso!
            </div>
          )}

          {mutation.isError && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
              {(mutation.error as any)?.response?.data?.detail || "Erro ao atualizar perfil"}
            </div>
          )}

          <button
            type="submit"
            disabled={!isDirty || mutation.isPending}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2.5 rounded-lg text-sm transition-colors disabled:opacity-50 mt-2"
          >
            {mutation.isPending ? "Salvando..." : "Salvar Alterações"}
          </button>
        </form>
      </div>
    </div>
  );
}
