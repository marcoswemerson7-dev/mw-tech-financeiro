import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download } from "lucide-react";

export type Column<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  exportValue?: (row: T) => string | number;
  align?: "left" | "right" | "center";
  className?: string;
};

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function exportRowsCsv<T>(filename: string, columns: Column<T>[], rows: T[]) {
  const usable = columns.filter((c) => c.exportValue || c.sortValue);
  const lines = [usable.map((c) => csvCell(c.label)).join(";")];
  for (const row of rows) lines.push(usable.map((c) => csvCell((c.exportValue ?? c.sortValue)!(row))).join(";"));
  const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Tabela padrão do MW TECH Control: ordenação por coluna, paginação, linhas zebradas e exportação CSV. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty,
  pageSize = 15,
  exportName,
  initialSort,
  minWidth = 720,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
  pageSize?: number;
  exportName?: string;
  initialSort?: { key: string; dir: "asc" | "desc" };
  minWidth?: number;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    const column = sort && columns.find((c) => c.key === sort.key);
    if (!column?.sortValue) return rows;
    const get = column.sortValue;
    const factor = sort!.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * factor;
      return String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" }) * factor;
    });
  }, [rows, columns, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = sorted.slice(current * pageSize, current * pageSize + pageSize);

  if (!rows.length) return <>{empty}</>;

  function toggle(column: Column<T>) {
    if (!column.sortValue) return;
    setPage(0);
    setSort((s) => (s?.key === column.key ? { key: column.key, dir: s.dir === "asc" ? "desc" : "asc" } : { key: column.key, dir: "asc" }));
  }

  const alignClass = (a?: string) => (a === "right" ? "text-right" : a === "center" ? "text-center" : "text-left");

  return (
    <div className="mw-datatable">
      <div className="overflow-x-auto">
        <table className="w-full text-[13.5px]" style={{ minWidth }}>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80">
              {columns.map((c) => {
                const active = sort?.key === c.key;
                const Icon = !active ? ArrowUpDown : sort!.dir === "asc" ? ArrowUp : ArrowDown;
                return (
                  <th key={c.key} className={`px-5 py-3 text-[11.5px] font-semibold uppercase tracking-wide text-slate-500 ${alignClass(c.align)}`} aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined}>
                    {c.sortValue ? (
                      <button type="button" onClick={() => toggle(c)} className={`inline-flex items-center gap-1.5 uppercase hover:text-slate-900 ${active ? "text-slate-900" : ""}`}>
                        {c.label}
                        <Icon size={12} className={active ? "opacity-100" : "opacity-40"} />
                      </button>
                    ) : c.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={rowKey(row)} className="border-b border-slate-100 last:border-0 even:bg-slate-50/50 hover:bg-slate-50">
                {columns.map((c) => (
                  <td key={c.key} className={`px-5 py-2.5 text-slate-700 ${alignClass(c.align)} ${c.className ?? ""}`}>{c.render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-[12.5px] text-slate-500">
        <span>
          {sorted.length === 1 ? "1 registro" : `${sorted.length} registros`}
          {pages > 1 ? ` · mostrando ${current * pageSize + 1}–${Math.min(sorted.length, (current + 1) * pageSize)}` : ""}
        </span>
        <div className="flex items-center gap-2">
          {exportName ? (
            <button type="button" onClick={() => exportRowsCsv(exportName, columns, sorted)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50">
              <Download size={14} /> Exportar CSV
            </button>
          ) : null}
          {pages > 1 ? (
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Página anterior" disabled={current === 0} onClick={() => setPage(current - 1)} className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white disabled:opacity-40"><ChevronLeft size={15} /></button>
              <span className="min-w-16 text-center font-semibold text-slate-700">{current + 1} / {pages}</span>
              <button type="button" aria-label="Próxima página" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white disabled:opacity-40"><ChevronRight size={15} /></button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
