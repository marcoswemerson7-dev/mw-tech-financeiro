import { useSearchParams } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { getAccounts, getMovements, registerMovement, type Account, type Movement } from "../lib/finance";
import { getExpenses, payExpense } from "../services/expenses";
import { deactivateCounterparty, getCounterparties, saveCounterparty, type Counterparty } from "../services/counterparties";
import { DataTable, type Column } from "../components/DataTable";
import { ActionButton, Badge, Empty, FinancialAmount, PageHeader, Toast, formatDate, money } from "../components/UI";

type K = "clientes" | "receitas" | "contas-receber" | "retiradas";

const titles: Record<K, string> = {
  clientes: "Clientes e fornecedores",
  receitas: "Receitas",
  "contas-receber": "Contas pendentes",
  retiradas: "Retiradas",
};

const subtitles: Record<K, string> = {
  clientes: "Cadastro único de clientes, fornecedores e parceiros usados nos lançamentos.",
  receitas: "Entradas registradas no financeiro da empresa.",
  "contas-receber": "Contas em aberto com vencimento, valor e baixa rápida.",
  retiradas: "Retiradas e pró-labore registrados no período.",
};

export default function DataPage({ kind }: { kind: K }) {
  const [params, setParams] = useSearchParams();
  const [parties, setParties] = useState<Counterparty[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [search, setSearch] = useState("");
  const [editParty, setEditParty] = useState<Partial<Counterparty> | null>(null);
  const [movementOpen, setMovementOpen] = useState(false);
  useEffect(() => { if (kind === "receitas" && params.get("novo") === "1") { setMovementOpen(true); const next = new URLSearchParams(params); next.delete("novo"); setParams(next, {replace: true}); } }, [kind, params, setParams]);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  async function load() {
    const [partyRows, movementRows, expenseRows, accountRows] = await Promise.all([
      getCounterparties().catch(() => []),
      getMovements(500).catch(() => []),
      getExpenses().catch(() => []),
      getAccounts().catch(() => []),
    ]);
    setParties(partyRows);
    setMovements(movementRows);
    setExpenses(expenseRows);
    setAccounts(accountRows);
  }

  useEffect(() => {
    void load();
  }, [kind]);

  const visibleParties = useMemo(
    () => parties.filter((x) => JSON.stringify(x).toLowerCase().includes(search.toLowerCase())),
    [parties, search],
  );
  const visibleMovements = useMemo(
    () =>
      movements.filter(
        (x) =>
          (kind === "receitas" ? x.tipo === "entrada" : x.tipo === "saida" && x.descricao.toLowerCase().includes("retirada")) &&
          JSON.stringify(x).toLowerCase().includes(search.toLowerCase()),
      ),
    [kind, movements, search],
  );
  const visibleExpenses = useMemo(
    () => expenses.filter((x) => x.status === "pendente" && JSON.stringify(x).toLowerCase().includes(search.toLowerCase())),
    [expenses, search],
  );

  async function saveParty(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    try {
      const values: any = Object.fromEntries(new FormData(e.currentTarget));
      const saved = await saveCounterparty({ ...values, id: editParty?.id });
      setEditParty(null);
      setParties((current) =>
        editParty?.id
          ? current.map((party) => party.id === editParty.id ? saved : party)
          : [...current, saved].sort((a, b) => a.nome.localeCompare(b.nome)),
      );
      setToast(editParty?.id ? "Alterações salvas com sucesso." : "Cadastro financeiro salvo com sucesso.");
      setTimeout(() => setToast(""), 2600);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function saveMovement(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    try {
      const values: any = Object.fromEntries(new FormData(e.currentTarget));
      const party = parties.find((x) => x.id === values.parte_id);
      const tipo = kind === "receitas" ? "entrada" : "saida";
      const prefix = kind === "receitas" ? "Recebido de" : "Retirada para";
      const result = await registerMovement({
        tipo,
        data: values.data,
        conta_id: values.conta_id,
        valor: Number(values.valor),
        descricao: `${prefix} ${party?.nome || "parte financeira"} - ${values.descricao}`,
        observacao: values.observacao || "",
      });
      setMovementOpen(false);
      const account = accounts.find((item) => item.id === values.conta_id);
      setMovements((current) => [{
        id: String((result as any)?.id || crypto.randomUUID()),
        tipo,
        data: String(values.data),
        conta_id: String(values.conta_id || ""),
        valor: Number(values.valor),
        descricao: `${prefix} ${party?.nome || "parte financeira"} - ${values.descricao}`,
        observacao: String(values.observacao || ""),
        created_at: new Date().toISOString(),
        contas_bancarias: account ? { nome: account.nome } : null,
      } as Movement, ...current]);
      setToast("Registro salvo com sucesso.");
      setTimeout(() => setToast(""), 2600);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function removeParty(id: string) {
    if (!confirm("Inativar este cadastro financeiro?")) return;
    await deactivateCounterparty(id);
    setParties((current) => current.filter((party) => party.id !== id));
    setToast("Cadastro financeiro excluído com sucesso.");
    setTimeout(() => setToast(""), 2600);
  }

  async function markExpensePaid(expense: any) {
    const accountId = expense.conta_id || accounts[0]?.id;
    if (!accountId) return alert("Cadastre uma conta antes de pagar a despesa.");
    await payExpense({
      despesa_id: expense.id,
      conta_id: accountId,
      valor_pago: Number(expense.valor),
      data_pagamento: new Date().toISOString().slice(0, 10),
      observacao: "Pagamento registrado pela tela de pendências.",
    });
    setExpenses((current) => current.map((item) => item.id === expense.id ? { ...item, status: "pago", conta_id: accountId } : item));
    setToast("Despesa paga com sucesso.");
    setTimeout(() => setToast(""), 2600);
  }

  return (
    <div className="space-y-5">
      <Toast message={toast} />
      <PageHeader
        title={titles[kind]}
        subtitle={subtitles[kind]}
        actions={kind === "clientes" ? (
          <ActionButton onClick={() => setEditParty({ tipo: "cliente" })}><Plus size={18} /> Novo cadastro</ActionButton>
        ) : kind !== "contas-receber" ? (
          <ActionButton onClick={() => setMovementOpen(true)}><Plus size={18} /> Novo registro</ActionButton>
        ) : undefined}
      />

      <div className="relative rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <Search className="absolute left-7 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={kind === "clientes" ? "Buscar por nome, documento ou e-mail..." : "Buscar..."} className="h-11 w-full rounded-xl border border-slate-200 pl-10 pr-3 text-sm outline-none focus:border-slate-400" />
      </div>

      {kind === "clientes" ? (
        <PartyTable rows={visibleParties} edit={setEditParty} remove={removeParty} onCreate={() => setEditParty({ tipo: "cliente" })} />
      ) : kind === "contas-receber" ? (
        <ExpenseTable rows={visibleExpenses} pay={markExpensePaid} />
      ) : (
        <MovementTable rows={visibleMovements} onCreate={() => setMovementOpen(true)} />
      )}

      {editParty && (
        <Modal title={editParty.id ? "Editar cadastro" : "Novo cadastro"} close={() => setEditParty(null)}>
          <form onSubmit={saveParty} className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome / Razão social" wide><input name="nome" required defaultValue={editParty.nome || ""} className="input" /></Field>
            <Field label="Tipo">
              <select name="tipo" required defaultValue={editParty.tipo || "cliente"} className="input">
                <option value="cliente">Cliente</option>
                <option value="fornecedor">Fornecedor</option>
                <option value="orgao_publico">Órgão público</option>
                <option value="outro">Outro</option>
              </select>
            </Field>
            <Field label="CPF / CNPJ"><input name="documento" defaultValue={editParty.documento || ""} className="input" /></Field>
            <Field label="Observação" wide><textarea name="observacao" defaultValue={editParty.observacao || ""} className="input" /></Field>
            {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
            <Actions cancel={() => setEditParty(null)} text="Salvar" />
          </form>
        </Modal>
      )}

      {movementOpen && (
        <Modal title={kind === "receitas" ? "Nova receita" : "Nova retirada"} close={() => setMovementOpen(false)}>
          <form onSubmit={saveMovement} className="grid gap-4 sm:grid-cols-2">
            <Field label="Data"><input name="data" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></Field>
            <Field label="Conta">
              <select name="conta_id" required className="input">
                <option value="">Selecione</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.nome} - {money(a.saldo_atual)}</option>)}
              </select>
            </Field>
            <Field label="Parte financeira">
              <select name="parte_id" className="input">
                <option value="">Selecione</option>
                {parties.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </Field>
            <Field label="Valor"><input name="valor" type="number" min="0.01" step="0.01" required className="input" /></Field>
            <Field label="Descrição" wide><input name="descricao" required className="input" /></Field>
            <Field label="Observação" wide><textarea name="observacao" className="input" /></Field>
            {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
            <Actions cancel={() => setMovementOpen(false)} text="Salvar" />
          </form>
        </Modal>
      )}
    </div>
  );
}

const tableBox = "overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm";
const ymd = (v?: string) => String(v || "").slice(0, 10);

function PartyTable({ rows, edit, remove, onCreate }: { rows: Counterparty[]; edit: (x: Counterparty) => void; remove: (id: string) => void; onCreate: () => void }) {
  const columns: Column<Counterparty>[] = [
    { key: "nome", label: "Nome", sortValue: (x) => x.nome, render: (x) => <span className="font-semibold text-slate-900">{x.nome}</span> },
    { key: "tipo", label: "Tipo", sortValue: (x) => x.tipo, render: (x) => <span className="capitalize">{x.tipo.replace("_", " ")}</span> },
    { key: "documento", label: "Documento", sortValue: (x) => x.documento || "", render: (x) => <span className="tabular-nums">{x.documento || "—"}</span> },
    { key: "status", label: "Status", sortValue: (x) => (x.ativo ? "ativo" : "inativo"), render: (x) => <Badge status={x.ativo ? "ativo" : "inativo"} /> },
    { key: "acoes", label: "Ações", align: "right", render: (x) => <div className="flex justify-end gap-1"><button title="Editar" onClick={() => edit(x)} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Pencil size={16} /></button><button title="Desativar" onClick={() => remove(x.id)} className="grid size-8 place-items-center rounded-lg text-rose-500 hover:bg-rose-50"><Trash2 size={16} /></button></div> },
  ];
  return <div className={tableBox}><DataTable columns={columns} rows={rows} rowKey={(x) => x.id} exportName="clientes" initialSort={{ key: "nome", dir: "asc" }}
    empty={<Empty title="Nenhum cliente cadastrado" text="Cadastre clientes e fornecedores para vinculá-los aos lançamentos." action={<ActionButton onClick={onCreate}><Plus size={17} /> Novo cadastro</ActionButton>} />} /></div>;
}

function MovementTable({ rows, onCreate }: { rows: Movement[]; onCreate: () => void }) {
  const columns: Column<Movement>[] = [
    { key: "data", label: "Data", sortValue: (x) => ymd(x.data), exportValue: (x) => formatDate(x.data), render: (x) => <span className="tabular-nums text-slate-500">{formatDate(x.data)}</span> },
    { key: "descricao", label: "Descrição", sortValue: (x) => x.descricao || "", render: (x) => <span className="font-semibold text-slate-900">{x.descricao}</span> },
    { key: "tipo", label: "Tipo", sortValue: (x) => x.tipo, render: (x) => <span className="capitalize">{x.tipo}</span> },
    { key: "valor", label: "Valor", align: "right", sortValue: (x) => Number(x.valor) || 0, render: (x) => <span className="font-semibold tabular-nums"><FinancialAmount value={x.valor} kind={x.tipo} /></span> },
    { key: "status", label: "Status", render: () => <Badge status="pago" /> },
  ];
  return <div className={tableBox}><DataTable columns={columns} rows={rows} rowKey={(x) => x.id} exportName="lancamentos" initialSort={{ key: "data", dir: "desc" }}
    empty={<Empty title="Nenhum lançamento no período" text="Registre o primeiro lançamento para acompanhar aqui." action={<ActionButton onClick={onCreate}><Plus size={17} /> Novo registro</ActionButton>} />} /></div>;
}

function ExpenseTable({ rows, pay }: { rows: any[]; pay: (x: any) => void }) {
  const columns: Column<any>[] = [
    { key: "venc", label: "Vencimento", sortValue: (x) => ymd(x.data_vencimento), exportValue: (x) => formatDate(x.data_vencimento), render: (x) => <span className="tabular-nums text-slate-500">{formatDate(x.data_vencimento)}</span> },
    { key: "descricao", label: "Descrição", sortValue: (x) => x.descricao || "", render: (x) => <span className="font-semibold text-slate-900">{x.descricao}</span> },
    { key: "valor", label: "Valor", align: "right", sortValue: (x) => Number(x.valor) || 0, render: (x) => <span className="font-semibold tabular-nums"><FinancialAmount value={x.valor} kind="pendente" /></span> },
    { key: "status", label: "Status", sortValue: (x) => x.status || "", render: (x) => <Badge status={x.status} /> },
    { key: "acoes", label: "Ações", align: "right", render: (x) => <button onClick={() => pay(x)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"><CheckCircle2 size={15} /> Dar baixa</button> },
  ];
  return <div className={tableBox}><DataTable columns={columns} rows={rows} rowKey={(x) => x.id} exportName="contas-pendentes" initialSort={{ key: "venc", dir: "asc" }}
    empty={<Empty title="Nenhuma conta pendente" text="Tudo em dia. As contas em aberto aparecem aqui com o vencimento." icon={<CheckCircle2 size={20} />} />} /></div>;
}

function Modal({ title, close, children }: { title: string; close: () => void; children: any }) {
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4"><div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white shadow-2xl"><div className="sticky top-0 z-10 flex justify-between border-b bg-white px-7 py-5"><h3 className="text-xl font-bold">{title}</h3><button type="button" onClick={close}><X /></button></div><div className="p-7">{children}</div></div></div>;
}

function Field({ label, children, wide }: { label: string; children: any; wide?: boolean }) {
  return <label className={`text-sm font-medium ${wide ? "sm:col-span-2" : ""}`}>{label}{children}</label>;
}

function Actions({ cancel, text }: { cancel: () => void; text: string }) {
  return <div className="flex justify-end gap-3 sm:col-span-2"><button type="button" onClick={cancel} className="rounded-xl border px-4 py-2">Cancelar</button><button className="rounded-xl bg-blue-600 px-5 py-2 text-white">{text}</button></div>;
}
