import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/sonner";
import type { SstUnit } from "@/lib/sst";
import {
  ACTION_STATUS_LABELS,
  fetchActionPlans,
  updateActionPlanStatus,
  type SstActionPlan,
} from "@/lib/sst-operations";
import { QuickActionDialog } from "@/pages/sst/operations/QuickActionDialog";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

export function OpsActions({
  companyId,
  units,
  canManage,
  refreshKey,
}: {
  companyId: string;
  units: SstUnit[];
  canManage: boolean;
  refreshKey: number;
}) {
  const [actions, setActions] = useState<SstActionPlan[]>([]);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setActions(await fetchActionPlans(companyId));
    } catch (error) {
      toast.error("Não foi possível carregar as ações", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const changeStatus = async (action: SstActionPlan, status: string) => {
    setBusyId(action.id);
    try {
      await updateActionPlanStatus(action.id, status);
      toast.success("Situação da ação atualizada");
      await load();
    } catch (error) {
      toast.error("Falha ao atualizar a ação", { description: errorMessage(error) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-foreground">Plano de ação da empresa</p>
          <p className="text-xs text-muted-foreground">
            Ações de PGR, riscos, inspeções, não conformidades e acidentes em um único acompanhamento.
          </p>
        </div>
        {canManage && (
          <Button type="button" variant="glow" onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            Nova ação
          </Button>
        )}
      </div>

      {loading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando ações...
        </Card>
      ) : actions.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Nenhuma ação cadastrada. Crie ações a partir do PGR, inspeções, não conformidades ou acidentes.
        </Card>
      ) : (
        <div className="space-y-2">
          {actions.map((action) => {
            const unit = units.find((item) => item.id === action.unit_id);
            return (
              <Card key={action.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">{action.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Origem: {action.origin_type} {unit ? `• ${unit.name}` : ""}
                      {action.due_date ? ` • Prazo: ${new Date(`${action.due_date}T12:00:00`).toLocaleDateString("pt-BR")}` : ""}
                    </p>
                    {action.description && (
                      <p className="mt-2 text-xs text-muted-foreground">{action.description}</p>
                    )}
                    {action.responsible_name && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Responsável: {action.responsible_name}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        action.status === "concluida"
                          ? "default"
                          : action.priority === "alta"
                            ? "destructive"
                            : "outline"
                      }
                    >
                      {action.priority === "alta" ? "Prioridade alta" : action.priority}
                    </Badge>
                    <Badge variant="outline">
                      {ACTION_STATUS_LABELS[action.status] ?? action.status}
                    </Badge>
                    {canManage && (
                      <select
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                        value={action.status}
                        disabled={busyId === action.id}
                        onChange={(event) => void changeStatus(action, event.target.value)}
                      >
                        <option value="pendente">Pendente</option>
                        <option value="em_andamento">Em andamento</option>
                        <option value="concluida">Concluída</option>
                        <option value="cancelada">Cancelada</option>
                      </select>
                    )}
                    {action.status === "concluida" && (
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <QuickActionDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        companyId={companyId}
        defaults={{ originType: "other" }}
        onSaved={() => void load()}
      />
    </div>
  );
}
