const COLORS: Record<string, string> = {
  "Hipotensão": "bg-blue-100 text-blue-800",
  "Ótima": "bg-green-100 text-green-800",
  "Normal": "bg-emerald-100 text-emerald-800",
  "Normal-Alta": "bg-yellow-100 text-yellow-800",
  "Hipertensão Estágio 1": "bg-orange-100 text-orange-800",
  "Hipertensão Estágio 2": "bg-red-100 text-red-700",
  "Hipertensão Estágio 3": "bg-red-200 text-red-900",
};

export function SBCBadge({ classification }: { classification: string }) {
  const color = COLORS[classification] ?? "bg-gray-100 text-gray-700";
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${color}`}>
      {classification}
    </span>
  );
}
