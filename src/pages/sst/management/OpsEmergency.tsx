import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  FileText,
  Flame,
  Loader2,
  MapPinned,
  Paperclip,
  Pencil,
  Plus,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/sonner";
import type { SstCompany, SstUnit } from "@/lib/sst";
import type { SstTechnicalContext } from "@/lib/sst-registry";
import {
  buildDocumentData,
  createSstDocument,
  fetchDocModels,
  parseModelFields,
} from "@/lib/sst-docs";
import { createDocumentLink } from "@/lib/sst-reports";
import {
  DRILL_STATUS,
  EMERGENCY_PLAN_STATUS,
  FIRE_EQUIPMENT_LABELS,
  OCCURRENCE_STATUS,
  addBrigadeMember,
  createEmergencyOccurrence,
  createFireInspection,
  fetchBrigadeMembers,
  fetchBrigades,
  fetchDrills,
  fetchEmergencyOccurrences,
  fetchEmergencyPlans,
  fetchFireEquipment,
  fetchFireInspections,
  saveBrigade,
  saveDrill,
  saveEmergencyPlan,
  saveFireEquipment,
  updateEmergencyOccurrenceStatus,
  updateFireEquipmentDue,
  type SstEmergencyBrigade,
  type SstEmergencyBrigadeMember,
  type SstEmergencyDrill,
  type SstEmergencyOccurrence,
  type SstEmergencyPlan,
  type SstFireEquipment,
  type SstFireInspection,
} from "@/lib/sst-emergency";
import { SstAttachmentPanel } from "@/pages/sst/management/SstAttachmentPanel";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";
const TEXTAREA_CLASS =
  "flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function dateLabel(value: string | null): string {
  return value ? new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR") : "—";
}

function dateTimeLabel(value: string | null): string {
  return value ? new Date(value).toLocaleString("pt-BR") : "—";
}

const EMPTY_PLAN = {
  id: "" as string | null,
  title: "",
  revision: "",
  unitId: "",
  status: "rascunho",
  description: "",
  scope: "",
  activationCriteria: "",
  emergencyResources: "",
  responsibleName: "",
  effectiveDate: "",
  reviewDate: "",
};

const EMPTY_BRIGADE = {
  id: "" as string | null,
  name: "",
  coordinatorName: "",
  contact: "",
  unitId: "",
  status: "ativa",
  notes: "",
};

const EMPTY_DRILL = {
  id: "" as string | null,
  title: "",
  unitId: "",
  scheduledAt: "",
  performedAt: "",
  participantsCount: "",
  scenario: "",
  evaluation: "",
  status: "planejado",
  notes: "",
};

const EMPTY_FIRE = {
  id: "" as string | null,
  equipmentType: "extintor",
  name: "",
  code: "",
  location: "",
  description: "",
  unitId: "",
  inspectionDueAt: "",
  status: "ativo",
  notes: "",
};

export function OpsEmergency({
  company,
  companyId,
  units,
  technicalContext,
  canManage,
  canOperate,
  refreshKey,
}: {
  company: SstCompany | null;
  companyId: string;
  units: SstUnit[];
  technicalContext: SstTechnicalContext;
  canManage: boolean;
  canOperate: boolean;
  refreshKey: number;
}) {
  const navigate = useNavigate();
  const [plans, setPlans] = useState<SstEmergencyPlan[]>([]);
  const [brigades, setBrigades] = useState<SstEmergencyBrigade[]>([]);
  const [members, setMembers] = useState<SstEmergencyBrigadeMember[]>([]);
  const [drills, setDrills] = useState<SstEmergencyDrill[]>([]);
  const [fireEquipment, setFireEquipment] = useState<SstFireEquipment[]>([]);
  const [fireInspections, setFireInspections] = useState<SstFireInspection[]>([]);
  const [occurrences, setOccurrences] = useState<SstEmergencyOccurrence[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState<string | null>(null);

  const [planForm, setPlanForm] = useState(EMPTY_PLAN);
  const [planDialog, setPlanDialog] = useState(false);
  const [attachmentPlan, setAttachmentPlan] = useState<SstEmergencyPlan | null>(null);
  const [brigadeForm, setBrigadeForm] = useState(EMPTY_BRIGADE);
  const [brigadeDialog, setBrigadeDialog] = useState(false);
  const [memberBrigade, setMemberBrigade] = useState<SstEmergencyBrigade | null>(null);
  const [memberWorkerId, setMemberWorkerId] = useState("");
  const [memberRole, setMemberRole] = useState("");
  const [memberValid, setMemberValid] = useState("");
  const [drillForm, setDrillForm] = useState(EMPTY_DRILL);
  const [drillDialog, setDrillDialog] = useState(false);
  const [fireForm, setFireForm] = useState(EMPTY_FIRE);
  const [fireDialog, setFireDialog] = useState(false);
  const [inspectionEquipment, setInspectionEquipment] = useState<SstFireEquipment | null>(null);
  const [inspectionDate, setInspectionDate] = useState(new Date().toISOString().slice(0, 10));
  const [inspectionResult, setInspectionResult] = useState("conforme");
  const [inspectionNotes, setInspectionNotes] = useState("");
  const [inspectionNextDue, setInspectionNextDue] = useState("");
  const [occurrenceOpen, setOccurrenceOpen] = useState(false);
  const [occurrenceType, setOccurrenceType] = useState("incidente");
  const [occurrenceAt, setOccurrenceAt] = useState(new Date().toISOString().slice(0, 16));
  const [occurrenceDescription, setOccurrenceDescription] = useState("");
  const [occurrenceActions, setOccurrenceActions] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [planRows, brigadeRows, memberRows, drillRows, fireRows, inspectionRows, occurrenceRows] =
        await Promise.all([
          fetchEmergencyPlans(companyId),
          fetchBrigades(companyId),
          fetchBrigadeMembers(companyId),
          fetchDrills(companyId),
          fetchFireEquipment(companyId),
          fetchFireInspections(companyId),
          fetchEmergencyOccurrences(companyId),
        ]);
      setPlans(planRows);
      setBrigades(brigadeRows);
      setMembers(memberRows);
      setDrills(drillRows);
      setFireEquipment(fireRows);
      setFireInspections(inspectionRows);
      setOccurrences(occurrenceRows);
    } catch (error) {
      toast.error("Não foi possível carregar emergência e incêndio", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const workerName = (id: string) =>
    technicalContext.workers.find((worker) => worker.id === id)?.name ?? "Trabalhador";
  const dueFire = useMemo(
    () =>
      fireEquipment.filter(
        (item) =>
          item.inspection_due_at &&
          item.inspection_due_at < new Date().toISOString().slice(0, 10) &&
          item.status !== "inativo",
      ),
    [fireEquipment],
  );

  const openPlan = (plan?: SstEmergencyPlan) => {
    setPlanForm(
      plan
        ? {
            id: plan.id,
            title: plan.title,
            revision: plan.revision ?? "",
            unitId: plan.unit_id ?? "",
            status: plan.status,
            description: plan.description ?? "",
            scope: plan.scope ?? "",
            activationCriteria: plan.activation_criteria ?? "",
            emergencyResources: plan.emergency_resources ?? "",
            responsibleName: plan.responsible_name ?? "",
            effectiveDate: plan.effective_date ?? "",
            reviewDate: plan.review_date ?? "",
          }
        : { ...EMPTY_PLAN },
    );
    setPlanDialog(true);
  };

  const savePlan = async () => {
    if (!planForm.title.trim()) {
      toast.warning("Informe o título do plano.");
      return;
    }
    setSaving(true);
    try {
      await saveEmergencyPlan({
        id: planForm.id,
        companyId,
        title: planForm.title,
        revision: planForm.revision,
        unitId: planForm.unitId || null,
        status: planForm.status,
        description: planForm.description,
        scope: planForm.scope,
        activationCriteria: planForm.activationCriteria,
        emergencyResources: planForm.emergencyResources,
        responsibleName: planForm.responsibleName,
        effectiveDate: planForm.effectiveDate || null,
        reviewDate: planForm.reviewDate || null,
      });
      toast.success("Plano de emergência salvo");
      setPlanDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o plano", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const generatePlanDocument = async (plan: SstEmergencyPlan) => {
    if (!canManage || !company) return;
    setGenerating(plan.id);
    try {
      const models = await fetchDocModels(companyId);
      const model = models.find((item) => item.template_key === "plano-emergencia-inicial" && item.is_active);
      if (!model) {
        toast.info("O modelo de plano de emergência não está ativo na biblioteca.");
        return;
      }
      const data = buildDocumentData(
        parseModelFields(model.fields),
        technicalContext,
        { unit_id: plan.unit_id },
        company,
        {
          responsavel: plan.responsibleName ?? "",
          cenario: plan.activationCriteria ?? plan.description ?? "",
          procedimentos: plan.description ?? plan.scope ?? "",
          recursos: plan.emergencyResources ?? "",
          pontos_encontro: plan.scope ?? "",
        },
      );
      const documentId = await createSstDocument({
        companyId,
        unitId: plan.unit_id,
        modelId: model.id,
        title: plan.title,
        data,
        context: { unit_id: plan.unit_id },
      });
      await createDocumentLink({
        companyId,
        documentId,
        entityType: "emergency_plan",
        entityId: plan.id,
      });
      toast.success("Plano documental criado como rascunho");
      navigate(`/sst/documentos/${documentId}`);
    } catch (error) {
      toast.error("Falha ao gerar o plano documental", { description: errorMessage(error) });
    } finally {
      setGenerating(null);
    }
  };

  const openBrigade = (brigade?: SstEmergencyBrigade) => {
    setBrigadeForm(
      brigade
        ? {
            id: brigade.id,
            name: brigade.name,
            coordinatorName: brigade.coordinator_name ?? "",
            contact: brigade.contact ?? "",
            unitId: brigade.unit_id ?? "",
            status: brigade.status,
            notes: brigade.notes ?? "",
          }
        : { ...EMPTY_BRIGADE },
    );
    setBrigadeDialog(true);
  };

  const saveBrigadeForm = async () => {
    if (!brigadeForm.name.trim()) {
      toast.warning("Informe o nome da brigada.");
      return;
    }
    setSaving(true);
    try {
      await saveBrigade({
        id: brigadeForm.id,
        companyId,
        name: brigadeForm.name,
        coordinatorName: brigadeForm.coordinatorName,
        contact: brigadeForm.contact,
        unitId: brigadeForm.unitId || null,
        status: brigadeForm.status,
        notes: brigadeForm.notes,
      });
      toast.success("Brigada salva");
      setBrigadeDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar a brigada", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const addMember = async () => {
    if (!memberBrigade || !memberWorkerId) {
      toast.warning("Selecione um trabalhador.");
      return;
    }
    setSaving(true);
    try {
      await addBrigadeMember({
        companyId,
        brigadeId: memberBrigade.id,
        workerId: memberWorkerId,
        role: memberRole,
        trainingValidUntil: memberValid || null,
      });
      toast.success("Membro adicionado");
      setMemberBrigade(null);
      await load();
    } catch (error) {
      toast.error("Falha ao adicionar membro", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openDrill = (drill?: SstEmergencyDrill) => {
    setDrillForm(
      drill
        ? {
            id: drill.id,
            title: drill.title,
            unitId: drill.unit_id ?? "",
            scheduledAt: drill.scheduled_at ? new Date(drill.scheduled_at).toISOString().slice(0, 16) : "",
            performedAt: drill.performed_at ? new Date(drill.performed_at).toISOString().slice(0, 16) : "",
            participantsCount: drill.participants_count ? String(drill.participants_count) : "",
            scenario: drill.scenario ?? "",
            evaluation: drill.evaluation ?? "",
            status: drill.status,
            notes: drill.notes ?? "",
          }
        : { ...EMPTY_DRILL, scheduledAt: new Date().toISOString().slice(0, 16) },
    );
    setDrillDialog(true);
  };

  const saveDrillForm = async () => {
    if (!drillForm.title.trim()) {
      toast.warning("Informe o título do simulado.");
      return;
    }
    setSaving(true);
    try {
      await saveDrill({
        id: drillForm.id,
        companyId,
        title: drillForm.title,
        unitId: drillForm.unitId || null,
        scheduledAt: drillForm.scheduledAt ? new Date(drillForm.scheduledAt).toISOString() : null,
        performedAt: drillForm.performedAt ? new Date(drillForm.performedAt).toISOString() : null,
        participantsCount: drillForm.participantsCount ? Number(drillForm.participantsCount) : null,
        scenario: drillForm.scenario,
        evaluation: drillForm.evaluation,
        status: drillForm.status,
        notes: drillForm.notes,
      });
      toast.success("Simulado salvo");
      setDrillDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o simulado", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openFire = (item?: SstFireEquipment) => {
    setFireForm(
      item
        ? {
            id: item.id,
            equipmentType: item.equipment_type,
            name: item.name,
            code: item.code ?? "",
            location: item.location ?? "",
            description: item.description ?? "",
            unitId: item.unit_id ?? "",
            inspectionDueAt: item.inspection_due_at ?? "",
            status: item.status,
            notes: item.notes ?? "",
          }
        : { ...EMPTY_FIRE },
    );
    setFireDialog(true);
  };

  const saveFire = async () => {
    if (!fireForm.name.trim()) {
      toast.warning("Informe o nome do equipamento/rota.");
      return;
    }
    setSaving(true);
    try {
      await saveFireEquipment({
        id: fireForm.id,
        companyId,
        equipmentType: fireForm.equipmentType,
        name: fireForm.name,
        code: fireForm.code,
        location: fireForm.location,
        description: fireForm.description,
        unitId: fireForm.unitId || null,
        inspectionDueAt: fireForm.inspectionDueAt || null,
        status: fireForm.status,
        notes: fireForm.notes,
      });
      toast.success("Equipamento/rota salvo");
      setFireDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar equipamento/rota", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openInspection = (equipment: SstFireEquipment) => {
    setInspectionEquipment(equipment);
    setInspectionDate(new Date().toISOString().slice(0, 10));
    setInspectionResult("conforme");
    setInspectionNotes("");
    setInspectionNextDue("");
  };

  const saveInspection = async () => {
    if (!inspectionEquipment) return;
    setSaving(true);
    try {
      await createFireInspection({
        companyId,
        equipmentId: inspectionEquipment.id,
        inspectedAt: inspectionDate,
        inspectorName: "",
        result: inspectionResult,
        notes: inspectionNotes,
        nextDueAt: inspectionNextDue || null,
      });
      if (inspectionNextDue) {
        await updateFireEquipmentDue(inspectionEquipment.id, inspectionNextDue);
      }
      toast.success("Inspeção registrada");
      setInspectionEquipment(null);
      await load();
    } catch (error) {
      toast.error("Falha ao registrar inspeção", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const saveOccurrence = async () => {
    if (!occurrenceDescription.trim()) {
      toast.warning("Informe a descrição da ocorrência.");
      return;
    }
    setSaving(true);
    try {
      await createEmergencyOccurrence({
        companyId,
        occurrenceType,
        occurredAt: new Date(occurrenceAt).toISOString(),
        description: occurrenceDescription,
        actions: occurrenceActions,
      });
      toast.success("Ocorrência registrada");
      setOccurrenceOpen(false);
      setOccurrenceDescription("");
      setOccurrenceActions("");
      await load();
    } catch (error) {
      toast.error("Falha ao registrar ocorrência", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const changeOccurrenceStatus = async (occurrence: SstEmergencyOccurrence, status: string) => {
    try {
      await updateEmergencyOccurrenceStatus(occurrence.id, status);
      toast.success("Situação atualizada");
      await load();
    } catch (error) {
      toast.error("Falha ao atualizar ocorrência", { description: errorMessage(error) });
    }
  };

  return (
    <div className="space-y-4">
      {dueFire.length > 0 && (
        <Card className="border-amber-400/40 p-3 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{dueFire.length} equipamento(s) de incêndio com inspeção vencida.</span>{" "}
          Verifique a aba Equipamentos e inspeções.
        </Card>
      )}
      <Tabs defaultValue="planos" className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="planos">Planos</TabsTrigger>
          <TabsTrigger value="brigadas">Brigadas</TabsTrigger>
          <TabsTrigger value="simulados">Simulados</TabsTrigger>
          <TabsTrigger value="equipamentos">Equipamentos e inspeções</TabsTrigger>
          <TabsTrigger value="ocorrencias">Ocorrências</TabsTrigger>
        </TabsList>

        <TabsContent value="planos" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{plans.length} plano(s) de emergência.</p>
            {canManage && (
              <Button type="button" variant="glow" onClick={() => openPlan()}>
                <Plus className="h-4 w-4" /> Novo plano
              </Button>
            )}
          </div>
          {loading ? (
            <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
            </Card>
          ) : plans.length === 0 ? (
            <Card className="p-6 text-sm text-muted-foreground">Nenhum plano cadastrado.</Card>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {plans.map((plan) => (
                <Card key={plan.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{plan.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Rev. {plan.revision ?? "—"} • vigência {dateLabel(plan.effective_date)} • revisão {dateLabel(plan.review_date)}
                      </p>
                      {plan.responsible_name && <p className="mt-1 text-xs text-muted-foreground">Responsável: {plan.responsible_name}</p>}
                    </div>
                    <Badge variant={plan.status === "vigente" ? "default" : "outline"}>
                      {EMERGENCY_PLAN_STATUS[plan.status] ?? plan.status}
                    </Badge>
                  </div>
                  {plan.description && <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{plan.description}</p>}
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <Button type="button" size="sm" variant="glass" onClick={() => setAttachmentPlan(plan)}>
                      <Paperclip className="h-3.5 w-3.5" /> Anexos
                    </Button>
                    {canManage && (
                      <>
                        <Button type="button" size="sm" variant="glass" onClick={() => openPlan(plan)}>
                          <Pencil className="h-3.5 w-3.5" /> Editar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="glass"
                          onClick={() => void generatePlanDocument(plan)}
                          disabled={generating === plan.id}
                        >
                          {generating === plan.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                          Gerar documento
                        </Button>
                      </>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="brigadas" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{brigades.length} brigada(s).</p>
            {canManage && (
              <Button type="button" variant="glow" onClick={() => openBrigade()}>
                <Plus className="h-4 w-4" /> Nova brigada
              </Button>
            )}
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {brigades.map((brigade) => {
              const brigadeMembers = members.filter((member) => member.brigade_id === brigade.id);
              return (
                <Card key={brigade.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{brigade.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {brigade.coordinator_name || "Sem coordenador"} • {brigade.contact || "Sem contato"}
                      </p>
                    </div>
                    <Badge variant={brigade.status === "ativa" ? "default" : "outline"}>{brigade.status}</Badge>
                  </div>
                  <div className="mt-3 space-y-1">
                    {brigadeMembers.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Nenhum membro vinculado.</p>
                    ) : (
                      brigadeMembers.map((member) => (
                        <div key={member.id} className="flex items-center justify-between text-xs">
                          <span>{workerName(member.worker_id)} {member.role ? `• ${member.role}` : ""}</span>
                          <span className="text-muted-foreground">treinamento {dateLabel(member.training_valid_until)}</span>
                        </div>
                      ))
                    )}
                  </div>
                  {canManage && (
                    <div className="mt-3 flex justify-end gap-2">
                      <Button type="button" size="sm" variant="glass" onClick={() => setMemberBrigade(brigade)}>
                        <Users className="h-3.5 w-3.5" /> Membro
                      </Button>
                      <Button type="button" size="sm" variant="glass" onClick={() => openBrigade(brigade)}>
                        <Pencil className="h-3.5 w-3.5" /> Editar
                      </Button>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="simulados" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{drills.length} simulado(s).</p>
            {canManage && (
              <Button type="button" variant="glow" onClick={() => openDrill()}>
                <Plus className="h-4 w-4" /> Novo simulado
              </Button>
            )}
          </div>
          <div className="space-y-2">
            {drills.map((drill) => (
              <Card key={drill.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{drill.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Agendado: {dateTimeLabel(drill.scheduled_at)} • Realizado: {dateTimeLabel(drill.performed_at)}
                      {drill.participants_count ? ` • ${drill.participants_count} participantes` : ""}
                    </p>
                    {drill.evaluation && <p className="mt-2 text-xs text-muted-foreground">{drill.evaluation}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={drill.status === "realizado" ? "default" : "outline"}>{DRILL_STATUS[drill.status] ?? drill.status}</Badge>
                    {canManage && (
                      <Button type="button" size="sm" variant="glass" onClick={() => openDrill(drill)}>
                        <Pencil className="h-3.5 w-3.5" /> Editar
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="equipamentos" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{fireEquipment.length} item(ns) de segurança contra incêndio.</p>
            {canOperate && (
              <Button type="button" variant="glow" onClick={() => openFire()}>
                <Plus className="h-4 w-4" /> Novo equipamento / rota
              </Button>
            )}
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {fireEquipment.map((item) => {
              const itemInspections = fireInspections.filter((inspection) => inspection.equipment_id === item.id);
              const last = itemInspections[0];
              return (
                <Card key={item.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        {item.equipment_type === "rota_fuga" ? <MapPinned className="h-4 w-4 text-primary" /> : <Flame className="h-4 w-4 text-primary" />}
                        {item.name}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {FIRE_EQUIPMENT_LABELS[item.equipment_type] ?? item.equipment_type} • {item.location || "Local não informado"}
                        {item.code ? ` • ${item.code}` : ""}
                      </p>
                      <p className={`mt-1 text-xs ${item.inspection_due_at && item.inspection_due_at < new Date().toISOString().slice(0, 10) ? "text-destructive" : "text-muted-foreground"}`}>
                        Próxima inspeção: {dateLabel(item.inspection_due_at)}
                        {last ? ` • Última: ${dateLabel(last.inspected_at)} (${last.result})` : ""}
                      </p>
                    </div>
                    <Badge variant={item.status === "ativo" ? "default" : "outline"}>{item.status}</Badge>
                  </div>
                  {canOperate && (
                    <div className="mt-3 flex justify-end gap-2">
                      <Button type="button" size="sm" variant="glass" onClick={() => openInspection(item)}>
                        Inspecionar
                      </Button>
                      <Button type="button" size="sm" variant="glass" onClick={() => openFire(item)}>
                        <Pencil className="h-3.5 w-3.5" /> Editar
                      </Button>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="ocorrencias" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{occurrences.length} ocorrência(s).</p>
            {canOperate && (
              <Button type="button" variant="glow" onClick={() => setOccurrenceOpen(true)}>
                <AlertTriangle className="h-4 w-4" /> Registrar ocorrência
              </Button>
            )}
          </div>
          <div className="space-y-2">
            {occurrences.map((occurrence) => (
              <Card key={occurrence.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">{occurrence.occurrence_type.replace(/_/g, " ")}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{dateTimeLabel(occurrence.occurred_at)}</p>
                    <p className="mt-2 text-sm text-muted-foreground">{occurrence.description}</p>
                    {occurrence.actions && <p className="mt-1 text-xs text-muted-foreground">Ações: {occurrence.actions}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{OCCURRENCE_STATUS[occurrence.status] ?? occurrence.status}</Badge>
                    {canOperate && (
                      <select
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                        value={occurrence.status}
                        onChange={(event) => void changeOccurrenceStatus(occurrence, event.target.value)}
                      >
                        <option value="aberto">Aberto</option>
                        <option value="em_tratamento">Em tratamento</option>
                        <option value="encerrado">Encerrado</option>
                      </select>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={planDialog} onOpenChange={setPlanDialog}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{planForm.id ? "Editar plano de emergência" : "Novo plano de emergência"}</DialogTitle><DialogDescription>Estrutura operacional definida pela empresa; sem presunção de obrigatoriedade legal.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px_180px]">
              <div className="space-y-1.5"><Label>Título</Label><Input value={planForm.title} onChange={(event) => setPlanForm({ ...planForm, title: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Revisão</Label><Input value={planForm.revision} onChange={(event) => setPlanForm({ ...planForm, revision: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Situação</Label><select className={SELECT_CLASS} value={planForm.status} onChange={(event) => setPlanForm({ ...planForm, status: event.target.value })}><option value="rascunho">Rascunho</option><option value="em_revisao">Em revisão</option><option value="vigente">Vigente</option><option value="arquivado">Arquivado</option></select></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1.5"><Label>Unidade</Label><select className={SELECT_CLASS} value={planForm.unitId} onChange={(event) => setPlanForm({ ...planForm, unitId: event.target.value })}><option value="">Empresa</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label>Responsável</Label><Input value={planForm.responsibleName} onChange={(event) => setPlanForm({ ...planForm, responsibleName: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Vigência</Label><Input type="date" value={planForm.effectiveDate} onChange={(event) => setPlanForm({ ...planForm, effectiveDate: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Revisão em</Label><Input type="date" value={planForm.reviewDate} onChange={(event) => setPlanForm({ ...planForm, reviewDate: event.target.value })} /></div>
            </div>
            <div className="space-y-1.5"><Label>Descrição</Label><textarea className={TEXTAREA_CLASS} value={planForm.description} onChange={(event) => setPlanForm({ ...planForm, description: event.target.value })} /></div>
            <div className="space-y-1.5"><Label>Abrangência</Label><textarea className={TEXTAREA_CLASS} value={planForm.scope} onChange={(event) => setPlanForm({ ...planForm, scope: event.target.value })} /></div>
            <div className="space-y-1.5"><Label>Critérios de acionamento</Label><textarea className={TEXTAREA_CLASS} value={planForm.activationCriteria} onChange={(event) => setPlanForm({ ...planForm, activationCriteria: event.target.value })} /></div>
            <div className="space-y-1.5"><Label>Recursos de emergência</Label><textarea className={TEXTAREA_CLASS} value={planForm.emergencyResources} onChange={(event) => setPlanForm({ ...planForm, emergencyResources: event.target.value })} /></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setPlanDialog(false)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void savePlan()} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={brigadeDialog} onOpenChange={setBrigadeDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{brigadeForm.id ? "Editar brigada" : "Nova brigada"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Nome</Label><Input value={brigadeForm.name} onChange={(event) => setBrigadeForm({ ...brigadeForm, name: event.target.value })} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Coordenador</Label><Input value={brigadeForm.coordinatorName} onChange={(event) => setBrigadeForm({ ...brigadeForm, coordinatorName: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Contato</Label><Input value={brigadeForm.contact} onChange={(event) => setBrigadeForm({ ...brigadeForm, contact: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Unidade</Label><select className={SELECT_CLASS} value={brigadeForm.unitId} onChange={(event) => setBrigadeForm({ ...brigadeForm, unitId: event.target.value })}><option value="">Empresa</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label>Situação</Label><select className={SELECT_CLASS} value={brigadeForm.status} onChange={(event) => setBrigadeForm({ ...brigadeForm, status: event.target.value })}><option value="ativa">Ativa</option><option value="inativa">Inativa</option></select></div>
            </div>
            <div className="space-y-1.5"><Label>Observações</Label><textarea className={TEXTAREA_CLASS} value={brigadeForm.notes} onChange={(event) => setBrigadeForm({ ...brigadeForm, notes: event.target.value })} /></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setBrigadeDialog(false)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void saveBrigadeForm()} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={memberBrigade !== null} onOpenChange={(open) => { if (!open) setMemberBrigade(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Adicionar membro à brigada</DialogTitle><DialogDescription>{memberBrigade?.name}</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Trabalhador</Label><select className={SELECT_CLASS} value={memberWorkerId} onChange={(event) => setMemberWorkerId(event.target.value)}><option value="">Selecione...</option>{technicalContext.workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}</select></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Função na brigada</Label><Input value={memberRole} onChange={(event) => setMemberRole(event.target.value)} /></div>
              <div className="space-y-1.5"><Label>Validade do treinamento</Label><Input type="date" value={memberValid} onChange={(event) => setMemberValid(event.target.value)} /></div>
            </div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setMemberBrigade(null)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void addMember()} disabled={saving}>Adicionar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={drillDialog} onOpenChange={setDrillDialog}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>{drillForm.id ? "Editar simulado" : "Novo simulado"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Título</Label><Input value={drillForm.title} onChange={(event) => setDrillForm({ ...drillForm, title: event.target.value })} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Agendado</Label><Input type="datetime-local" value={drillForm.scheduledAt} onChange={(event) => setDrillForm({ ...drillForm, scheduledAt: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Realizado</Label><Input type="datetime-local" value={drillForm.performedAt} onChange={(event) => setDrillForm({ ...drillForm, performedAt: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Participantes</Label><Input type="number" min="0" value={drillForm.participantsCount} onChange={(event) => setDrillForm({ ...drillForm, participantsCount: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Situação</Label><select className={SELECT_CLASS} value={drillForm.status} onChange={(event) => setDrillForm({ ...drillForm, status: event.target.value })}><option value="planejado">Planejado</option><option value="realizado">Realizado</option><option value="cancelado">Cancelado</option></select></div>
            </div>
            <div className="space-y-1.5"><Label>Cenário</Label><textarea className={TEXTAREA_CLASS} value={drillForm.scenario} onChange={(event) => setDrillForm({ ...drillForm, scenario: event.target.value })} /></div>
            <div className="space-y-1.5"><Label>Avaliação</Label><textarea className={TEXTAREA_CLASS} value={drillForm.evaluation} onChange={(event) => setDrillForm({ ...drillForm, evaluation: event.target.value })} /></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setDrillDialog(false)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void saveDrillForm()} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={fireDialog} onOpenChange={setFireDialog}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>{fireForm.id ? "Editar equipamento / rota" : "Novo equipamento / rota"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Tipo</Label><select className={SELECT_CLASS} value={fireForm.equipmentType} onChange={(event) => setFireForm({ ...fireForm, equipmentType: event.target.value })}>{Object.entries(FIRE_EQUIPMENT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
              <div className="space-y-1.5"><Label>Nome</Label><Input value={fireForm.name} onChange={(event) => setFireForm({ ...fireForm, name: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Código</Label><Input value={fireForm.code} onChange={(event) => setFireForm({ ...fireForm, code: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Local / rota</Label><Input value={fireForm.location} onChange={(event) => setFireForm({ ...fireForm, location: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Próxima inspeção</Label><Input type="date" value={fireForm.inspectionDueAt} onChange={(event) => setFireForm({ ...fireForm, inspectionDueAt: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Situação</Label><select className={SELECT_CLASS} value={fireForm.status} onChange={(event) => setFireForm({ ...fireForm, status: event.target.value })}><option value="ativo">Ativo</option><option value="inativo">Inativo</option><option value="manutencao">Em manutenção</option></select></div>
            </div>
            <div className="space-y-1.5"><Label>Unidade</Label><select className={SELECT_CLASS} value={fireForm.unitId} onChange={(event) => setFireForm({ ...fireForm, unitId: event.target.value })}><option value="">Empresa</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></div>
            <div className="space-y-1.5"><Label>Descrição / observações</Label><textarea className={TEXTAREA_CLASS} value={fireForm.description} onChange={(event) => setFireForm({ ...fireForm, description: event.target.value })} /></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setFireDialog(false)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void saveFire()} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={inspectionEquipment !== null} onOpenChange={(open) => { if (!open) setInspectionEquipment(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Inspeção de segurança contra incêndio</DialogTitle><DialogDescription>{inspectionEquipment?.name}</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Data</Label><Input type="date" value={inspectionDate} onChange={(event) => setInspectionDate(event.target.value)} /></div>
              <div className="space-y-1.5"><Label>Resultado</Label><select className={SELECT_CLASS} value={inspectionResult} onChange={(event) => setInspectionResult(event.target.value)}><option value="conforme">Conforme</option><option value="nao_conforme">Não conforme</option></select></div>
              <div className="space-y-1.5"><Label>Próxima inspeção</Label><Input type="date" value={inspectionNextDue} onChange={(event) => setInspectionNextDue(event.target.value)} /></div>
            </div>
            <div className="space-y-1.5"><Label>Observações</Label><textarea className={TEXTAREA_CLASS} value={inspectionNotes} onChange={(event) => setInspectionNotes(event.target.value)} /></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setInspectionEquipment(null)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void saveInspection()} disabled={saving}>Registrar inspeção</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={occurrenceOpen} onOpenChange={setOccurrenceOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Registrar ocorrência de emergência</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Tipo</Label><select className={SELECT_CLASS} value={occurrenceType} onChange={(event) => setOccurrenceType(event.target.value)}><option value="incendio">Incêndio</option><option value="principio_incendio">Princípio de incêndio</option><option value="evacuacao">Evacuação</option><option value="falha_equipamento">Falha de equipamento</option><option value="outro">Outro</option></select></div>
              <div className="space-y-1.5"><Label>Data e hora</Label><Input type="datetime-local" value={occurrenceAt} onChange={(event) => setOccurrenceAt(event.target.value)} /></div>
            </div>
            <div className="space-y-1.5"><Label>Descrição</Label><textarea className={TEXTAREA_CLASS} value={occurrenceDescription} onChange={(event) => setOccurrenceDescription(event.target.value)} /></div>
            <div className="space-y-1.5"><Label>Ações adotadas</Label><textarea className={TEXTAREA_CLASS} value={occurrenceActions} onChange={(event) => setOccurrenceActions(event.target.value)} /></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setOccurrenceOpen(false)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void saveOccurrence()} disabled={saving}>Registrar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={attachmentPlan !== null} onOpenChange={(open) => { if (!open) setAttachmentPlan(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Anexos do plano de emergência</DialogTitle><DialogDescription>{attachmentPlan?.title}</DialogDescription></DialogHeader>
          {attachmentPlan && <SstAttachmentPanel companyId={companyId} entityType="emergency_plan" entityId={attachmentPlan.id} canWrite={canOperate} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
