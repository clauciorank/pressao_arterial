"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { setAuthToken } from "@/lib/api";

const adminLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/patients", label: "Pacientes" },
  { href: "/profile", label: "Meu Perfil" },
];

const patientLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/measurements", label: "Medições" },
  { href: "/measurements/new", label: "Nova Medição" },
  { href: "/profile", label: "Meu Perfil" },
];

export function Sidebar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const links = user?.role === "admin" ? adminLinks : patientLinks;

  const handleLogout = () => {
    logout();
    setAuthToken(null);
    router.replace("/login");
  };

  return (
    <aside className="w-64 min-h-screen bg-white border-r border-gray-200 flex flex-col">
      <div className="p-6 border-b border-gray-100">
        <h1 className="text-xl font-bold text-blue-700">BP Monitor</h1>
        <p className="text-sm text-gray-500 mt-1 truncate">{user?.name}</p>
        <span className="text-xs text-gray-400 capitalize">{user?.role === "admin" ? "Administrador" : "Paciente"}</span>
      </div>

      <nav className="flex-1 p-4 space-y-1">
        {links.map((link) => {
          const active = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`flex items-center px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? "bg-blue-50 text-blue-700"
                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-gray-100">
        <button
          onClick={handleLogout}
          className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors"
        >
          Sair
        </button>
      </div>
    </aside>
  );
}
