import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Pencil, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { useAuth } from "@/hooks/auth-context";
import type { SstUnit } from "@/lib/sst";
import {
  AUTHORIZATION_KIND_LABELS,
  AUTHORIZATION_STATUS_LABELS,
  createWorkAuthorization,
  fetchAuthorizationRisks,
  fetchRisks,
  fetchWorkAuthorizations,
  replaceAuthorizationRisks,
  updateWorkAuthorization,
  type SstRisk,
  type SstWorkAuthorization,
} from "@/lib/sst-operations";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";
const TEXTAREA_CLASS =
  "flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function localDateTime(value: string | null): string {
  return value ? new Date(value).toISOString().slice(0, 16) : "";
}

interface AuthForm {
  id: string | null;
  kind: string;
  title: string;
  unitId: string;
  workDescription: string;
  area: string;
  startAt: string;
  endAt: string;
  responsible: string;
  team: string;
  risksSummary: string;
  controls: string;
  ppe: string;
  status: string;
  riskIds: string[];
}

const EMPTY_AUTH: AuthForm = {
  id: null,
  kind: "apr",
  title: "",
  unitId: "",
  workDescription: "",
  area: "",
  startAt: "",
  endAt: "",
  responsible: "",
  team: "",
  risksSummary: "",
  controls: "",
  ppe: "",
  status: "rascunho",
  riskIds: [],
};

export function OpsAuthorizations({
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
  const { profile } = useAuth();
  const [authorizations, setAuthorizations] = useState<SstWorkAuthorization[]>([]);
  const [riskOptions, setRiskOptions] = useState<SstRisk[]>([]);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<AuthForm>(EMPTY_AUTH);
  const [saving, setSaving] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [authorizationRows, riskRows] = await Promise.all([
        fetchWorkAuthorizations(companyId),
        fetchRisks(companyId),
      ]);
      setAuthorizations(authorizationRows);
      setRiskOptions(riskRows);
    } catch (error) {
      toast.error("Não foi possível carregar as autorizações", {
        description: errorMessage(error),
      });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const openForm = async (authorization?: SstWorkAuthorization) => {
    if (!authorization) {
      setForm(EMPTY_AUTH);
      setDialogOpen(true);
      return;
    }
    try {
      const links = await fetchAuthorizationRisks(authorization.id);
      setForm({
        id: authorization.id,
        kind: authorization.kind,
        title: authorization.title,
        unitId: authorization.unit_id ?? "",
        workDescription: authorization.work_description ?? "",
        area: authorization.area ?? "",
        startAt: localDateTime(authorization.start_at),
        endAt: localDateTime(authorization.end_at),
        responsible: authorization.responsible_name ?? "",
        team: authorization.team ?? "",
        risksSummary: authorization.risks_summary ?? "",
        controls: authorization.controls ?? "",
        ppe: authorization.ppe ?? "",
        status: authorization.status,
        riskIds: links.map((link) => link.risk_id),
      });
      setDialogOpen(true);
    } catch (error) {
      toast.error("Falha ao abrir a autorização", { description: errorMessage(error) });
    }
  };

  const toggleRisk = (riskId: string) => {
    setForm((current) => ({
      ...current,
      riskIds: current.riskIds.includes(riskId)
        ? current.riskIds.filter((id) => id !== riskId)
        : [...current.riskIds, riskId],
    }));
  };

  const save = async () => {
    if (!form.title.trim()) {
      toast.warning("Informe o título da autorização.");
      return;
    }
    const startAt = form.startAt ? new Date(form.startAt).toISOString() : null;
    const endAt = form.endAt ? new Date(form.endAt).toISOString() : null;
    if (startAt && endAt && new Date(endAt) <= new Date(startAt)) {
      toast.warning("O término deve ser posterior ao início.");
      return;
    }
    setSaving(true);
    try {
      let id = form.id;
      if (id) {
        await updateWorkAuthorization(id, {
          kind: form.kind,
          title: form.title,
          unitId: form.unitId || null,
          workDescription: form.workDescription,
          area: form.area,
          startAt,
          endAt,
          responsibleName: form.responsible,
          team: form.team,
          risksSummary: form.risksSummary,
          controls: form.controls,
          ppe: form.ppe,
          status: form.status,
        });
        toast.success("Autorização atualizada");
      } else {
        const created = await createWorkAuthorization({
          companyId,
          kind: form.kind,
          title: form.title,
          unitId: form.unitId || null,
          workDescription: form.workDescription,
          area: form.area,
          startAt,
          endAt,
          responsibleName: form.responsible,
          team: form.team,
          risksSummary: form.risksSummary,
          controls: form.controls,
          ppe: form.ppe,
        });
        id = created.id;
        if (form.status !== "rascunho") {
          await updateWorkAuthorization(created.id, { status: form.status });
        }
        toast.success("Autorização criada");
      }
      await replaceAuthorizationRisks(id, companyId, form.riskIds);
      setDialogOpen(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar a autorização", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const approve = async (authorization: SstWorkAuthorization) => {
    if (!profile?.userId) return;
    setApprovingId(authorization.id);
    try {
      await updateWorkAuthorization(authorization.id, {
        status: "aprovada",
        approvedBy: profile.userId,
        approvedAt: new Date().toISOString(),
      });
      toast.success("Autorização aprovada");
      await load();
    } catch (error) {
      toast.error("Falha ao aprovar a autorização", { description: errorMessage(error) });
    } finally {
      setApprovingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-foreground">APR, AST e Permissão de Trabalho</p>
          <p className="text-xs text-muted-foreground">
            Registros operacionais integrados aos riscos do PGR e ao cadastro técnico.
          </p>
        </div>
        {canManage && (
          <Button type="button" variant="glow" onClick={() => void openForm()}>
            <Plus className="h-4 w-4" />
            Nova autorização
          </Button>
        )}
      </div>

      {loading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando autorizações...
        </Card>
      ) : authorizations.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Nenhuma APR, AST ou PT cadastrada.
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {authorizations.map((authorization) => {
            const unit = units.find((item) => item.id === authorization.unit_id);
            return (
              <Card key={authorization.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {AUTHORIZATION_KIND_LABELS[authorization.kind] ?? authorization.kind} —{" "}
                      {authorization.title}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {unit ? `${unit.name} • ` : ""}
                      {authorization.area || "Área não informada"}
                    </p>
                    {authorization.responsible_name && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Responsável: {authorization.responsible_name}
                      </p>
                    )}
                    {authorization.start_at && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Início: {new Date(authorization.start_at).toLocaleString("pt-BR")}
                      </p>
                    )}
                  </div>
                  <Badge variant={authorization.status === "aprovada" ? "default" : "outline"}>
                    {AUTHORIZATION_STATUS_LABELS[authorization.status] ?? authorization.status}
                  </Badge>
                </div>
                {authorization.controls && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Controles: {authorization.controls}
                  </p>
                )}
                {canManage && (
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    {authorization.status !== "aprovada" && authorization.status !== "cancelada" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="glow"
                        onClick={() => void approve(authorization)}
                        disabled={approvingId === authorization.id}
                      >
                        {approvingId === authorization.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Aprovar
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="glass"
                      onClick={() => void openForm(authorization)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {form.id ? "Editar autorização" : "Nova autorização de trabalho"}
            </DialogTitle>
            <DialogDescription>
              APR, AST e PT compartilham o mesmo registro operacional, com tipo e riscos vinculados.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
              <div className="space-y-1.5">
                <Label htmlFor="auth-kind">Tipo</Label>
                <select
                  id="auth-kind"
                  className={SELECT_CLASS}
                  value={form.kind}
                  onChange={(event) => setForm({ ...form, kind: event.target.value })}
                >
                  <option value="apr">APR</option>
                  <option value="ast">AST</option>
                  <option value="pt">Permissão de Trabalho</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="auth-title">Título</Label>
                <Input
                  id="auth-title"
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="auth-unit">Unidade</Label>
                <select
                  id="auth-unit"
                  className={SELECT_CLASS}
                  value={form.unitId}
                  onChange={(event) => setForm({ ...form, unitId: event.target.value })}
                >
                  <option value="">Empresa</option>
                  {units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="auth-area">Área / local</Label>
                <Input
                  id="auth-area"
                  value={form.area}
                  onChange={(event) => setForm({ ...form, area: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="auth-start">Início</Label>
                <Input
                  id="auth-start"
                  type="datetime-local"
                  value={form.startAt}
                  onChange={(event) => setForm({ ...form, startAt: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="auth-end">Término</Label>
                <Input
                  id="auth-end"
                  type="datetime-local"
                  value={form.endAt}
                  onChange={(event) => setForm({ ...form, endAt: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="auth-responsible">Responsável</Label>
                <Input
                  id="auth-responsible"
                  value={form.responsible}
                  onChange={(event) => setForm({ ...form, responsible: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="auth-status">Situação</Label>
                <select
                  id="auth-status"
                  className={SELECT_CLASS}
                  value={form.status}
                  onChange={(event) => setForm({ ...form, status: event.target.value })}
                >
                  <option value="rascunho">Rascunho</option>
                  <option value="em_revisao">Em revisão</option>
                  <option value="aprovada">Aprovada</option>
                  <option value="encerrada">Encerrada</option>
                  <option value="cancelada">Cancelada</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="auth-description">Descrição do trabalho</Label>
              <textarea
                id="auth-description"
                className={TEXTAREA_CLASS}
                value={form.workDescription}
                onChange={(event) => setForm({ ...form, workDescription: event.target.value })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="auth-team">Equipe</Label>
                <textarea
                  id="auth-team"
                  className={TEXTAREA_CLASS}
                  value={form.team}
                  onChange={(event) => setForm({ ...form, team: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="auth-ppe">EPI / EPC</Label>
                <textarea
                  id="auth-ppe"
                  className={TEXTAREA_CLASS}
                  value={form.ppe}
                  onChange={(event) => setForm({ ...form, ppe: event.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="auth-controls">Controles e orientações</Label>
              <textarea
                id="auth-controls"
                className={TEXTAREA_CLASS}
                value={form.controls}
                onChange={(event) => setForm({ ...form, controls: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Riscos vinculados</Label>
              {riskOptions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Cadastre riscos no PGR para vinculá-los.
                </p>
              ) : (
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-border/60 p-2">
                  {riskOptions.map((risk) => (
                    <label key={risk.id} className="flex items-start gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={form.riskIds.includes(risk.id)}
                        onChange={() => toggleRisk(risk.id)}
                      />
                      <span>{risk.hazard}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="glow" onClick={() => void save()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar autorização
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
