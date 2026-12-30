import { useCallback, useEffect, useState } from "react";
import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { useAuth } from "@/hooks/auth-context";
import { invalidateAuditorCache } from "@/lib/auditor";
import { fetchTrashBatches, restoreBatch, type TrashBatch } from "@/lib/auditor-reset";

const TABELA_LABEL: Record<string, string> = {
  qa_documents: "FV/OS (documentos)",
  qa_document_items: "Itens avaliados",
  qa_cases: "Tratativas",
  qa_case_events: "Histórico",
  qa_redo: "Refazer",
  qa_reports: "Relatórios",
  qa_actions: "Planos de ação",
};

function formatarData(valor: string): string {
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) {
    return valor;
  }
  return data.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function resumoLote(tabelas: Record<string, number>): string {
  return Object.entries(tabelas)
    .filter(([, total]) => total > 0)
    .map(([tabela, total]) => `${total} ${TABELA_LABEL[tabela] ?? tabela}`)
    .join(" · ");
}

/**
 * Lixeira do Qualy Auditor: mostra os lotes de exclusão guardados pelo servidor
 * e permite restaurá-los. A lixeira não tem exclusão pelo aplicativo.
 */
export function AuditorTrash({ onRestored, label }: { onRestored?: () => void; label?: string }) {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const [lotes, setLotes] = useState<TrashBatch[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [restaurando, setRestaurando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      setLotes(await fetchTrashBatches(30));
    } catch (problema) {
      setErro(problema instanceof Error ? problema.message : "Não foi possível ler a lixeira.");
      setLotes([]);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void carregar();
    }
  }, [open, carregar]);

  const restaurar = async (lote: TrashBatch) => {
    setRestaurando(lote.batch_id);
    try {
      const resultado = await restoreBatch(lote.batch_id);
      invalidateAuditorCache();
      toast.success("Lote restaurado", {
        description:
          resultado.skipped > 0
            ? `${resultado.restored} registro(s) devolvido(s); ${resultado.skipped} não puderam ser restaurados (continuam na lixeira).`
            : `${resultado.restored} registro(s) devolvido(s) ao Qualy Auditor.`,
      });
      await carregar();
      onRestored?.();
    } catch (problema) {
      toast.error("Não foi possível restaurar", {
        description:
          problema instanceof Error ? problema.message : "Verifique se o seu perfil tem permissão de gestor.",
      });
    } finally {
      setRestaurando(null);
    }
  };

  if (profile?.role !== "gestor") {
    return null;
  }

  return (
    <>
      <Button type="button" variant="glass" size="sm" onClick={() => setOpen(true)}>
        <Trash2 className="h-3.5 w-3.5" />
        {label ?? "Lixeira"}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Lixeira do Qualy Auditor</DialogTitle>
            <DialogDescription>
              Toda exclusão feita no módulo é copiada para cá antes de sair. Escolha um lote para
              devolver os registros ao Qualy Auditor. Nada aqui é apagado pelo aplicativo.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
            {carregando && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando lotes…
              </p>
            )}

            {!carregando && erro && (
              <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                {erro}
              </p>
            )}

            {!carregando && !erro && lotes.length === 0 && (
              <p className="rounded-md border border-border/60 px-3 py-3 text-xs text-muted-foreground">
                Nenhum lote de exclusão registrado até agora.
              </p>
            )}

            {!carregando &&
              !erro &&
              lotes.map((lote) => {
                const linhaBase = lote.batch_id.startsWith("baseline-");
                const restaurado = lote.pending === 0;
                return (
                  <div
                    key={lote.batch_id}
                    className="rounded-lg border border-border/60 bg-background/40 px-3 py-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground">
                          {linhaBase ? "Cópia de segurança — " : ""}
                          {formatarData(lote.deleted_at)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {linhaBase
                            ? `${lote.total} registro(s) guardados · restaurar devolve apenas o que estiver faltando`
                            : `${lote.total} registro(s) no lote · ${lote.pending} pendente(s) de restauração`}
                        </p>
                        <p className="mt-0.5 break-words text-[10px] text-muted-foreground">
                          {resumoLote(lote.tables)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant={restaurado ? "outline" : "default"}
                        size="sm"
                        disabled={restaurado || restaurando !== null}
                        onClick={() => void restaurar(lote)}
                      >
                        {restaurando === lote.batch_id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        {restaurado ? "Restaurado" : linhaBase ? "Restaurar ausentes" : "Restaurar"}
                      </Button>
                    </div>
                  </div>
                );
              })}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
