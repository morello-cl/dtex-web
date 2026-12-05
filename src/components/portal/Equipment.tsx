import type { EquipmentView } from "@/lib/portal/equipment";

function Rows({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="space-y-1.5 text-sm">
      {rows.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-3">
          <dt className="text-muted">{r.label}</dt>
          <dd className="text-right text-mufin-ink">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function EquipmentList({ items }: { items: EquipmentView[] }) {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-mufin-ink">Equipos</h1>
        <p className="mt-1 text-sm text-muted">Tus equipos y cómo están configurados. Para cambiar la configuración, pídelo a soporte MUFIN.</p>
      </header>
      {items.length === 0 ? (
        <p className="rounded-2xl border border-mufin-border bg-white p-6 text-sm text-muted">Tu comercio todavía no tiene equipos registrados.</p>
      ) : (
        <ul className="grid items-start gap-4 lg:grid-cols-2">
          {items.map((e) => (
            <li key={e.key} className="rounded-2xl border border-mufin-border bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold text-mufin-ink">{e.title}</h2>
                  <p className="text-sm text-muted">{e.subtitle}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${e.active ? "bg-accent-50 text-accent-600" : "bg-mufin-bg text-muted"}`}>{e.status}</span>
              </div>
              {e.facts.length > 0 && (
                <div className="mt-4">
                  <Rows rows={e.facts} />
                </div>
              )}
              <h3 className="mt-4 border-t border-mufin-border pt-3 text-sm font-semibold text-mufin-ink">Caja y jornada</h3>
              <div className="mt-2">
                <Rows rows={e.settings} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
