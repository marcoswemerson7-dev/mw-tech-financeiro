import { useCallback, useEffect, useState } from "react";
import { daysToExpire, getOverview, markNotificationsRead, maskCnpj } from "../../services/certidoes";

export type CertBellItem = { key: string; id?: string; nivel: "info" | "atencao" | "critico"; titulo: string; mensagem: string; cnpj: string };

const THRESHOLDS = [30, 15, 7, 1];
const POLL_MS = 10 * 60 * 1000;

/**
 * Notificações da Central de Certidões para o sino: as geradas pela rotina diária
 * (renovações, positivas, vencimentos) e os alertas 30/15/7/1 dias calculados do arquivo.
 */
export function useCertidoesNotifications(enabled: boolean) {
  const [items, setItems] = useState<CertBellItem[]>([]);

  const load = useCallback(async () => {
    if (!enabled || !import.meta.env.VITE_MW_SUPABASE_URL) return;
    try {
      const { documents, notifications } = await getOverview();
      const server: CertBellItem[] = notifications.map((n) => ({ key: "n:" + n.id, id: n.id, nivel: n.nivel, titulo: n.titulo, mensagem: n.mensagem, cnpj: n.cnpj }));
      const computed: CertBellItem[] = [];
      for (const d of documents) {
        if (!d.arquivo_id || !d.validade) continue;
        const days = daysToExpire(d.validade);
        if (days === null || days > 30) continue;
        if (server.some((s) => s.cnpj === d.cnpj && s.titulo.startsWith(d.nome))) continue;
        const threshold = THRESHOLDS.filter((t) => days <= t).sort((a, b) => a - b)[0];
        computed.push({
          key: `v:${d.id}:${days < 0 ? "vencida" : threshold}`,
          nivel: days <= 7 ? "critico" : "atencao",
          titulo: days < 0 ? `${d.nome} vencida` : `${d.nome} vence em ${days} dia(s)`,
          mensagem: `${d.razao_social || maskCnpj(d.cnpj)} · validade ${d.validade.split("-").reverse().join("/")}`,
          cnpj: d.cnpj,
        });
      }
      setItems([...server, ...computed]);
    } catch {
      // Arquivo indisponível: o sino continua mostrando os demais avisos.
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [enabled, load]);

  const dismiss = useCallback(async (item: CertBellItem) => {
    setItems((cur) => cur.filter((x) => x.key !== item.key));
    if (item.id) await markNotificationsRead([item.id]).catch(() => undefined);
  }, []);

  return { items, dismiss, reload: load };
}
