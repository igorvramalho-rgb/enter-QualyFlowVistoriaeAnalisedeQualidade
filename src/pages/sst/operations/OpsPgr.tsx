import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, ShieldCheck } from "lucide-react";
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
import type { SstUnit } from "@/lib/sst";
import type { SstTechnicalContext } from "@/lib/sst-registry";
import {
  ACTION_STATUS_LABELS,
  PGR_STATUS_LABELS,
  RISK_STATUS_LABELS,
  RISK_CLASS_LABELS,
  createPgrPlan,
  createRisk,
  fetchActionPlans,
  fetchPgrPlans,
  fetchRisks,
  updateActionPlanStatus,
  updatePgrPlan,
  updateRisk,
  type SstActionPlan,
  type SstPgrPlan,
  type SstRisk,
} from "@/lib/sst-operations";
import { QuickActionDialog } from "@/pages/sst/operations/QuickActionDialog";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";
const TEXTAREA_CLASS =
  "flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function itemName(items: { id: string; name: string }[], id: string | null | undefined): string {
  return items.find((item) => item.id === id)?.name ?? "—";
}

interface PlanForm {
  id: string | null;
  title: string;
  revision: string;
  status: string;
  responsible: string;
  notes: string;
  unitId: string;
}

interface RiskForm {
  id: string | null;
  hazard: string;
  description: string;
  exposure: string;
  pgrPlanId: string;
  unitId: string;
  sectorId: string;
  functionId: string;
  activityId: string;
  environmentId: string;
  severity: string;
  probability: string;
  classification: string;
  existingControls: string;
  controlMeasures: string;
  residualClassification: string;
  status: string;
  reviewDate: string;
}

const EMPTY_PLAN_FORM: PlanForm = {
  id: null,
  title: "",
  revision: "",
  status: "rascunho",
  responsible: "",
  notes: "",
  unitId: "",
};

const EMPTY_RISK_FORM: RiskForm = {
  id: null,
  hazard: "",
  description: "",
  exposure: "",
  pgrPlanId: "",
  unitId: "",
  sectorId: "",
  functionId: "",
  activityId: "",
  environmentId: "",
  severity: "",
  probability: "",
  classification: "",
  existingControls: "",
  controlMeasures: "",
  residualClassification: "",
  status: "identificado",
  reviewDate: "",
};

export function OpsPgr({
  companyId,
  units,
  technicalContext,
  canManage,
  refreshKey,
}: {
  companyId: string;
  units: SstUnit[];
  technicalContext: SstTechnicalContext;
  canManage: boolean;
  refreshKey: number;
}) {
  const [plans, setPlans] = useState<SstPgrPlan[]>([]);
  const [risks, setRisks] = useState<SstRisk[]>([]);
  const [actions, setActions] = useState<SstActionPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [loading, setLoading] = useState(false);
  const [planDialog, setPlanDialog] = useState(false);
  const [planForm, setPlanForm] = useState<PlanForm>(EMPTY_PLAN_FORM);
  const [riskDialog, setRiskDialog] = useState(false);
  const [riskForm, setRiskForm] = useState<RiskForm>(EMPTY_RISK_FORM);
  const [saving, setSaving] = useState(false);
  const [actionDialog, setActionDialog] = useState(false);
  const [actionRisk, setActionRisk] = useState<SstRisk | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [planRows, riskRows, actionRows] = await Promise.all([
        fetchPgrPlans(companyId),
        fetchRisks(companyId),
        fetchActionPlans(companyId),
      ]);
      setPlans(planRows);
      setRisks(riskRows);
      setActions(actionRows);
      setSelectedPlanId((current) => {
        return current && planRows.some((plan) => plan.id === current)
          ? current
          : (planRows[0]?.id ?? "");
      });
    } catch (error) {
      toast.error("Não foi possível carregar o PGR", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const selectedPlan = plans.find((plan) => plan.id === selectedPlanId) ?? null;
  const visibleRisks = useMemo(
    () => (selectedPlanId ? risks.filter((risk) => risk.pgr_plan_id === selectedPlanId) : risks),
    [risks, selectedPlanId],
  );
  const visibleActions = useMemo(
    () => (selectedPlanId ? actions.filter((action) => action.pgr_plan_id === selectedPlanId) : actions),
    [actions, selectedPlanId],
  );

  const openPlan = (plan?: SstPgrPlan) => {
    setPlanForm(
      plan
        ? {
            id: plan.id,
            title: plan.title,
            revision: plan.revision ?? "",
            status: plan.status,
            responsible: plan.responsible_name ?? "",
            notes: plan.notes ?? "",
            unitId: plan.unit_id ?? "",
          }
        : EMPTY_PLAN_FORM,
    );
    setPlanDialog(true);
  };

  const savePlan = async () => {
    if (!planForm.title.trim()) {
      toast.warning("Informe o título do PGR.");
      return;
    }
    setSaving(true);
    try {
      if (planForm.id) {
        await updatePgrPlan(planForm.id, {
          title: planForm.title,
          revision: planForm.revision || null,
          status: planForm.status,
          responsibleName: planForm.responsible || null,
          notes: planForm.notes || null,
          unitId: planForm.unitId || null,
        });
        toast.success("PGR atualizado");
      } else {
        const created = await createPgrPlan({
          companyId,
          title: planForm.title,
          revision: planForm.revision,
          status: planForm.status,
          responsibleName: planForm.responsible,
          notes: planForm.notes,
          unitId: planForm.unitId || null,
        });
        toast.success("PGR criado");
        setSelectedPlanId(created.id);
      }
      setPlanDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o PGR", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openRisk = (risk?: SstRisk) => {
    setRiskForm(
      risk
        ? {
            id: risk.id,
            hazard: risk.hazard,
            description: risk.description ?? "",
            exposure: risk.exposure ?? "",
            pgrPlanId: risk.pgr_plan_id ?? selectedPlanId,
            unitId: risk.unit_id ?? "",
            sectorId: risk.sector_id ?? "",
            functionId: risk.function_id ?? "",
            activityId: risk.activity_id ?? "",
            environmentId: risk.environment_id ?? "",
            severity: risk.severity ? String(risk.severity) : "",
            probability: risk.probability ? String(risk.probability) : "",
            classification: risk.classification ?? "",
            existingControls: risk.existing_controls ?? "",
            controlMeasures: risk.control_measures ?? "",
            residualClassification: risk.residual_classification ?? "",
            status: risk.status,
            reviewDate: risk.review_date ?? "",
          }
        : { ...EMPTY_RISK_FORM, pgrPlanId: selectedPlanId },
    );
    setRiskDialog(true);
  };

  const saveRisk = async () => {
    if (!riskForm.hazard.trim()) {
      toast.warning("Informe o perigo ou risco.");
      return;
    }
    const payload = {
      pgrPlanId: riskForm.pgrPlanId || null,
      unitId: riskForm.unitId || null,
      sectorId: riskForm.sectorId || null,
      functionId: riskForm.functionId || null,
      activityId: riskForm.activityId || null,
      environmentId: riskForm.environmentId || null,
      hazard: riskForm.hazard,
      description: riskForm.description,
      exposure: riskForm.exposure,
      severity: riskForm.severity ? Number(riskForm.severity) : null,
      probability: riskForm.probability ? Number(riskForm.probability) : null,
      classification: riskForm.classification || null,
      existingControls: riskForm.existingControls,
      controlMeasures: riskForm.controlMeasures,
      residualClassification: riskForm.residualClassification || null,
      status: riskForm.status,
      reviewDate: riskForm.reviewDate || null,
    };
    setSaving(true);
    try {
      if (riskForm.id) {
        await updateRisk(riskForm.id, payload);
        toast.success("Risco atualizado");
      } else {
        await createRisk({ companyId, ...payload });
        toast.success("Risco registrado");
      }
      setRiskDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o risco", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const changeActionStatus = async (action: SstActionPlan, status: string) => {
    setBusyActionId(action.id);
    try {
      await updateActionPlanStatus(action.id, status);
      toast.success("Ação atualizada");
      await load();
    } catch (error) {
      toast.error("Falha ao atualizar a ação", { description: errorMessage(error) });
    } finally {
      setBusyActionId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 space-y-1.5">
            <Label htmlFor="pgr-plan-select">PGR / inventário</Label>
            <select
              id="pgr-plan-select"
              className={SELECT_CLASS}
              value={selectedPlanId}
              onChange={(event) => setSelectedPlanId(event.target.value)}
            >
              <option value="">Todos os registros da empresa</option>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.title} {plan.revision ? `— rev. ${plan.revision}` : ""}
                </option>
              ))}
            </select>
          </div>
          {selectedPlan && (
            <Badge variant="outline">{PGR_STATUS_LABELS[selectedPlan.status] ?? selectedPlan.status}</Badge>
          )}
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            {selectedPlan && (
              <Button type="button" variant="glass" onClick={() => openPlan(selectedPlan)}>
                <Pencil className="h-4 w-4" />
                Editar PGR
              </Button>
            )}
            <Button type="button" variant="glow" onClick={() => openPlan()}>
              <Plus className="h-4 w-4" />
              Novo PGR
            </Button>
          </div>
        )}
      </div>

      {loading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando PGR e riscos...
        </Card>
      ) : plans.length === 0 ? (
        <Card className="p-6">
          <p className="text-sm font-medium">Nenhum PGR cadastrado.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Crie um PGR para organizar o inventário de riscos e as ações da empresa.
          </p>
          {canManage && (
            <Button type="button" variant="glow" className="mt-4" onClick={() => openPlan()}>
              <Plus className="h-4 w-4" />
              Criar PGR
            </Button>
          )}
        </Card>
      ) : (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-foreground">Inventário de riscos</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {visibleRisks.length} risco(s) {selectedPlan ? "neste PGR" : "na empresa"}.
                </p>
              </div>
              {canManage && (
                <Button type="button" variant="glow" onClick={() => openRisk()}>
                  <Plus className="h-4 w-4" />
                  Novo risco
                </Button>
              )}
            </div>
            {visibleRisks.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                Nenhum risco no inventário. Registre os perigos identificados pela empresa.
              </p>
            ) : (
              <div className="mt-4 space-y-2">
                {visibleRisks.map((risk) => {
                  const score =
                    risk.severity && risk.probability
                      ? risk.severity * risk.probability
                      : null;
                  return (
                    <div key={risk.id} className="rounded-lg border border-border/60 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground">{risk.hazard}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {itemName(technicalContext.sectors, risk.sector_id)} •{" "}
                            {itemName(technicalContext.functions, risk.function_id)} •{" "}
                            {itemName(technicalContext.activities, risk.activity_id)} •{" "}
                            {itemName(technicalContext.environments, risk.environment_id)}
                          </p>
                          {risk.description && (
                            <p className="mt-2 text-xs text-muted-foreground">{risk.description}</p>
                          )}
                          {risk.control_measures && (
                            <p className="mt-2 text-xs text-muted-foreground">
                              Controles: {risk.control_measures}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={risk.status === "controlado" ? "default" : "outline"}>
                            {RISK_STATUS_LABELS[risk.status] ?? risk.status}
                          </Badge>
                          {risk.classification && (
                            <Badge variant={risk.classification === "critico" ? "destructive" : "outline"}>
                              {RISK_CLASS_LABELS[risk.classification] ?? risk.classification}
                            </Badge>
                          )}
                          {score !== null && <Badge variant="secondary">Índice {score}</Badge>}
                          {canManage && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="glass"
                                onClick={() => {
                                  setActionRisk(risk);
                                  setActionDialog(true);
                                }}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Ação
                              </Button>
                              <Button type="button" size="sm" variant="glass" onClick={() => openRisk(risk)}>
                                <Pencil className="h-3.5 w-3.5" />
                                Editar
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-foreground">Plano de ação vinculado</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Responsáveis, prazos e andamento {selectedPlan ? "deste PGR" : "da empresa"}.
                </p>
              </div>
              {canManage && selectedPlan && (
                <Button
                  type="button"
                  variant="glass"
                  onClick={() => {
                    setActionRisk(null);
                    setActionDialog(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Criar ação
                </Button>
              )}
            </div>
            {visibleActions.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">Nenhuma ação vinculada.</p>
            ) : (
              <div className="mt-4 space-y-2">
                {visibleActions.map((action) => (
                  <div key={action.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">{action.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {action.responsible_name || "Sem responsável"} •{" "}
                        {action.due_date ? new Date(`${action.due_date}T12:00:00`).toLocaleDateString("pt-BR") : "Sem prazo"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{ACTION_STATUS_LABELS[action.status] ?? action.status}</Badge>
                      {canManage && (
                        <select
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                          value={action.status}
                          disabled={busyActionId === action.id}
                          onChange={(event) => void changeActionStatus(action, event.target.value)}
                        >
                          <option value="pendente">Pendente</option>
                          <option value="em_andamento">Em andamento</option>
                          <option value="concluida">Concluída</option>
                          <option value="cancelada">Cancelada</option>
                        </select>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      <Dialog open={planDialog} onOpenChange={setPlanDialog}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{planForm.id ? "Editar PGR" : "Novo PGR"}</DialogTitle>
            <DialogDescription>
              Estrutura de gestão da empresa. O sistema não presume obrigatoriedade nem aprovação profissional.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pgr-title">Título</Label>
              <Input id="pgr-title" value={planForm.title} onChange={(event) => setPlanForm({ ...planForm, title: event.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pgr-revision">Revisão</Label>
                <Input id="pgr-revision" value={planForm.revision} onChange={(event) => setPlanForm({ ...planForm, revision: event.target.value })} placeholder="Opcional" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pgr-status">Situação</Label>
                <select id="pgr-status" className={SELECT_CLASS} value={planForm.status} onChange={(event) => setPlanForm({ ...planForm, status: event.target.value })}>
                  <option value="rascunho">Rascunho</option>
                  <option value="em_revisao">Em revisão</option>
                  <option value="vigente">Vigente</option>
                  <option value="arquivado">Arquivado</option>
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pgr-unit">Unidade</Label>
                <select id="pgr-unit" className={SELECT_CLASS} value={planForm.unitId} onChange={(event) => setPlanForm({ ...planForm, unitId: event.target.value })}>
                  <option value="">Empresa</option>
                  {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pgr-responsible">Responsável</Label>
                <Input id="pgr-responsible" value={planForm.responsible} onChange={(event) => setPlanForm({ ...planForm, responsible: event.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pgr-notes">Observações</Label>
              <textarea id="pgr-notes" className={TEXTAREA_CLASS} value={planForm.notes} onChange={(event) => setPlanForm({ ...planForm, notes: event.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setPlanDialog(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void savePlan()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={riskDialog} onOpenChange={setRiskDialog}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{riskForm.id ? "Editar risco" : "Novo risco"}</DialogTitle>
            <DialogDescription>
              Identificação e avaliação interna. Severidade, probabilidade e classificação são definidas pela empresa.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="risk-hazard">Perigo / risco</Label>
              <Input id="risk-hazard" value={riskForm.hazard} onChange={(event) => setRiskForm({ ...riskForm, hazard: event.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="risk-plan">PGR</Label>
                <select id="risk-plan" className={SELECT_CLASS} value={riskForm.pgrPlanId} onChange={(event) => setRiskForm({ ...riskForm, pgrPlanId: event.target.value })}>
                  <option value="">Sem PGR vinculado</option>
                  {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.title}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="risk-unit">Unidade</Label>
                <select id="risk-unit" className={SELECT_CLASS} value={riskForm.unitId} onChange={(event) => setRiskForm({ ...riskForm, unitId: event.target.value })}>
                  <option value="">Empresa</option>
                  {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="risk-sector">Setor</Label>
                <select id="risk-sector" className={SELECT_CLASS} value={riskForm.sectorId} onChange={(event) => setRiskForm({ ...riskForm, sectorId: event.target.value })}>
                  <option value="">Não informado</option>
                  {technicalContext.sectors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="risk-function">Função</Label>
                <select id="risk-function" className={SELECT_CLASS} value={riskForm.functionId} onChange={(event) => setRiskForm({ ...riskForm, functionId: event.target.value })}>
                  <option value="">Não informada</option>
                  {technicalContext.functions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="risk-activity">Atividade</Label>
                <select id="risk-activity" className={SELECT_CLASS} value={riskForm.activityId} onChange={(event) => setRiskForm({ ...riskForm, activityId: event.target.value })}>
                  <option value="">Não informada</option>
                  {technicalContext.activities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="risk-environment">Ambiente</Label>
                <select id="risk-environment" className={SELECT_CLASS} value={riskForm.environmentId} onChange={(event) => setRiskForm({ ...riskForm, environmentId: event.target.value })}>
                  <option value="">Não informado</option>
                  {technicalContext.environments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="risk-severity">Severidade (1-5)</Label>
                <select id="risk-severity" className={SELECT_CLASS} value={riskForm.severity} onChange={(event) => setRiskForm({ ...riskForm, severity: event.target.value })}>
                  <option value="">Não avaliada</option>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="risk-probability">Probabilidade (1-5)</Label>
                <select id="risk-probability" className={SELECT_CLASS} value={riskForm.probability} onChange={(event) => setRiskForm({ ...riskForm, probability: event.target.value })}>
                  <option value="">Não avaliada</option>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="risk-class">Classificação</Label>
                <select id="risk-class" className={SELECT_CLASS} value={riskForm.classification} onChange={(event) => setRiskForm({ ...riskForm, classification: event.target.value })}>
                  <option value="">Não classificada</option>
                  <option value="baixo">Baixo</option>
                  <option value="moderado">Moderado</option>
                  <option value="alto">Alto</option>
                  <option value="critico">Crítico</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="risk-description">Descrição</Label>
              <textarea id="risk-description" className={TEXTAREA_CLASS} value={riskForm.description} onChange={(event) => setRiskForm({ ...riskForm, description: event.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="risk-exposure">Exposição</Label>
              <textarea id="risk-exposure" className={TEXTAREA_CLASS} value={riskForm.exposure} onChange={(event) => setRiskForm({ ...riskForm, exposure: event.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="risk-existing">Controles existentes</Label>
                <textarea id="risk-existing" className={TEXTAREA_CLASS} value={riskForm.existingControls} onChange={(event) => setRiskForm({ ...riskForm, existingControls: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="risk-controls">Medidas de controle</Label>
                <textarea id="risk-controls" className={TEXTAREA_CLASS} value={riskForm.controlMeasures} onChange={(event) => setRiskForm({ ...riskForm, controlMeasures: event.target.value })} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="risk-residual">Risco residual</Label>
                <select id="risk-residual" className={SELECT_CLASS} value={riskForm.residualClassification} onChange={(event) => setRiskForm({ ...riskForm, residualClassification: event.target.value })}>
                  <option value="">Não classificado</option>
                  <option value="baixo">Baixo</option>
                  <option value="moderado">Moderado</option>
                  <option value="alto">Alto</option>
                  <option value="critico">Crítico</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="risk-status">Situação</Label>
                <select id="risk-status" className={SELECT_CLASS} value={riskForm.status} onChange={(event) => setRiskForm({ ...riskForm, status: event.target.value })}>
                  <option value="identificado">Identificado</option>
                  <option value="em_avaliacao">Em avaliação</option>
                  <option value="controlado">Controlado</option>
                  <option value="arquivado">Arquivado</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="risk-review">Revisão</Label>
                <Input id="risk-review" type="date" value={riskForm.reviewDate} onChange={(event) => setRiskForm({ ...riskForm, reviewDate: event.target.value })} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setRiskDialog(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void saveRisk()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar risco
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QuickActionDialog
        open={actionDialog}
        onOpenChange={(open) => {
          setActionDialog(open);
          if (!open) setActionRisk(null);
        }}
        companyId={companyId}
        defaults={
          actionRisk
            ? {
                originType: "risk",
                originId: actionRisk.id,
                pgrPlanId: actionRisk.pgr_plan_id,
                title: `Ação para: ${actionRisk.hazard}`,
              }
            : selectedPlan
              ? {
                  originType: "pgr",
                  originId: selectedPlan.id,
                  pgrPlanId: selectedPlan.id,
                  title: "Ação do PGR",
                }
              : null
        }
        onSaved={() => void load()}
      />
    </div>
  );
}
