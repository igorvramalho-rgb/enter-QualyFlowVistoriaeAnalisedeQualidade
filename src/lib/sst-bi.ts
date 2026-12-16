import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];
type Risk = Tables["sst_risks"]["Row"];
type Inspection = Tables["sst_inspections"]["Row"];
type InspectionItem = Tables["sst_inspection_items"]["Row"];
type Nonconformity = Tables["sst_nonconformities"]["Row"];
type ActionPlan = Tables["sst_action_plans"]["Row"];
type PpeMovement = Tables["sst_ppe_movements"]["Row"];
type Equipment = Tables["sst_equipment"]["Row"];
type Training = Tables["sst_trainings"]["Row"];
type Participant = Tables["sst_training_participants"]["Row"];
type Incident = Tables["sst_incidents"]["Row"];
type TechnicalReport = Tables["sst_technical_reports"]["Row"];
type Drill = Tables["sst_emergency_drills"]["Row"];
type FireEquipment = Tables["sst_fire_equipment"]["Row"];
type FireInspection = Tables["sst_fire_equipment_inspections"]["Row"];
type EmergencyOccurrence = Tables["sst_emergency_occurrences"]["Row"];
type LegalImpact = Tables["sst_legal_impacts"]["Row"];
type Document = Tables["sst_documents"]["Row"];
type DocumentControl = Tables["sst_document_controls"]["Row"];

export interface SstBiFilters {
  companyId: string;
  unitId?: string | null;
  from?: string | null;
  to?: string | null;
}

export interface SstBiSeries {
  label: string;
  value: number;
  tone?: "critical" | "warning" | "good" | "neutral";
}

export interface SstBiAlert {
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
}

export interface SstBiCompliance {
  inspectionConformity: number | null;
  actionCompletion: number | null;
  ncResolution: number | null;
  trainingValidity: number | null;
  reportValidation: number | null;
  internalIndex: number | null;
}

export interface SstBiSnapshot {
  generatedAt: string;
  periodLabel: string;
  unitLabel: string;
  kpis: {
    risksTotal: number;
    risksHigh: number;
    risksControlled: number;
    inspectionsTotal: number;
    inspectionsCompleted: number;
    ncOpen: number;
    actionsOpen: number;
    actionsOverdue: number;
    ppeItems: number;
    ppeCaExpired: number;
    ppeMovements: number;
    trainingsTotal: number;
    trainingsExpired: number;
    incidentsTotal: number;
    incidentsOpen: number;
    reportsTotal: number;
    reportsAwaitingValidation: number;
    fireEquipmentDue: number;
    drillsPlanned: number;
    docsExpiring: number;
    legalPending: number;
  };
  compliance: SstBiCompliance;
  riskClassification: SstBiSeries[];
  inspectionResults: SstBiSeries[];
  ncStatus: SstBiSeries[];
  actionStatus: SstBiSeries[];
  incidentTypes: SstBiSeries[];
  trainingValidity: SstBiSeries[];
  reportStatus: SstBiSeries[];
  alerts: SstBiAlert[];
  actions: ActionPlan[];
  inspections: Inspection[];
  nonconformities: Nonconformity[];
  incidents: Incident[];
  trainings: Training[];
  participants: Participant[];
  reports: TechnicalReport[];
  risks: Risk[];
  documents: Document[];
  documentControls: DocumentControl[];
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function inPeriod(value: string | null | undefined, from?: string | null, to?: string | null): boolean {
  if (!value) return true;
  const date = value.slice(0, 10);
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function byUnit<T extends { unit_id?: string | null }>(rows: T[], unitId?: string | null): T[] {
  if (!unitId) return rows;
  return rows.filter((row) => !row.unit_id || row.unit_id === unitId);
}

function countBy<T>(rows: T[], key: (row: T) => string, labels: Record<string, string>): SstBiSeries[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    const value = key(row);
    map.set(value, (map.get(value) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([value, count]) => ({ label: labels[value] ?? value, value: count }))
    .sort((a, b) => b.value - a.value);
}

function percent(part: number, total: number): number | null {
  return total > 0 ? Math.round((part / total) * 100) : null;
}

export async function fetchSstBiSnapshot(filters: SstBiFilters): Promise<SstBiSnapshot> {
  const companyId = filters.companyId;
  const [
    riskRes,
    inspectionRes,
    itemRes,
    ncRes,
    actionRes,
    ppeMovementRes,
    equipmentRes,
    trainingRes,
    participantRes,
    incidentRes,
    reportRes,
    drillRes,
    fireEquipmentRes,
    fireInspectionRes,
    occurrenceRes,
    legalImpactRes,
    documentRes,
    documentControlRes,
  ] = await Promise.all([
    supabase.from("sst_risks").select("*").eq("company_id", companyId),
    supabase.from("sst_inspections").select("*").eq("company_id", companyId),
    supabase.from("sst_inspection_items").select("*").eq("company_id", companyId),
    supabase.from("sst_nonconformities").select("*").eq("company_id", companyId),
    supabase.from("sst_action_plans").select("*").eq("company_id", companyId),
    supabase.from("sst_ppe_movements").select("*").eq("company_id", companyId),
    supabase.from("sst_equipment").select("*").eq("company_id", companyId).in("item_kind", ["epi", "epc"]),
    supabase.from("sst_trainings").select("*").eq("company_id", companyId),
    supabase.from("sst_training_participants").select("*").eq("company_id", companyId),
    supabase.from("sst_incidents").select("*").eq("company_id", companyId),
    supabase.from("sst_technical_reports").select("*").eq("company_id", companyId),
    supabase.from("sst_emergency_drills").select("*").eq("company_id", companyId),
    supabase.from("sst_fire_equipment").select("*").eq("company_id", companyId),
    supabase.from("sst_fire_equipment_inspections").select("*").eq("company_id", companyId),
    supabase.from("sst_emergency_occurrences").select("*").eq("company_id", companyId),
    supabase.from("sst_legal_impacts").select("*").eq("company_id", companyId),
    supabase.from("sst_documents").select("*").eq("company_id", companyId),
    supabase.from("sst_document_controls").select("*").eq("company_id", companyId),
  ]);

  for (const response of [
    riskRes,
    inspectionRes,
    itemRes,
    ncRes,
    actionRes,
    ppeMovementRes,
    equipmentRes,
    trainingRes,
    participantRes,
    incidentRes,
    reportRes,
    drillRes,
    fireEquipmentRes,
    fireInspectionRes,
    occurrenceRes,
    legalImpactRes,
    documentRes,
    documentControlRes,
  ]) {
    fail(response.error);
  }

  const today = new Date().toISOString().slice(0, 10);
  const from = filters.from || null;
  const to = filters.to || null;
  const unitId = filters.unitId || null;

  const risks = byUnit(
    (riskRes.data ?? []).filter((row) => inPeriod(row.created_at, from, to)),
    unitId,
  );
  const inspections = byUnit(
    (inspectionRes.data ?? []).filter((row) => inPeriod(row.inspection_date, from, to)),
    unitId,
  );
  const inspectionIds = new Set(inspections.map((row) => row.id));
  const inspectionItems = (itemRes.data ?? []).filter((row) => inspectionIds.has(row.inspection_id));
  const ncs = byUnit(
    (ncRes.data ?? []).filter((row) => inPeriod(row.created_at, from, to)),
    unitId,
  );
  const actions = byUnit(
    (actionRes.data ?? []).filter((row) => inPeriod(row.created_at, from, to)),
    unitId,
  );
  const ppeMovements = (ppeMovementRes.data ?? []).filter((row) => inPeriod(row.movement_date, from, to));
  const ppeItems = byUnit(equipmentRes.data ?? [], unitId);
  const trainings = byUnit(
    (trainingRes.data ?? []).filter((row) => inPeriod(row.training_date, from, to)),
    unitId,
  );
  const trainingIds = new Set(trainings.map((row) => row.id));
  const participants = (participantRes.data ?? []).filter((row) => trainingIds.has(row.training_id));
  const incidents = byUnit(
    (incidentRes.data ?? []).filter((row) => inPeriod(row.occurred_at, from, to)),
    unitId,
  );
  const reports = byUnit(
    (reportRes.data ?? []).filter((row) => inPeriod(row.issued_at ?? row.created_at, from, to)),
    unitId,
  );
  const drills = byUnit(
    (drillRes.data ?? []).filter((row) => inPeriod(row.scheduled_at ?? row.performed_at ?? row.created_at, from, to)),
    unitId,
  );
  const fireEquipment = byUnit(fireEquipmentRes.data ?? [], unitId);
  const fireEquipmentIds = new Set(fireEquipment.map((row) => row.id));
  const fireInspections = (fireInspectionRes.data ?? []).filter(
    (row) => fireEquipmentIds.has(row.equipment_id) && inPeriod(row.inspected_at, from, to),
  );
  const occurrences = byUnit(
    (occurrenceRes.data ?? []).filter((row) => inPeriod(row.occurred_at, from, to)),
    unitId,
  );
  const legalImpacts = (legalImpactRes.data ?? []).filter((row) => inPeriod(row.created_at, from, to));
  const documents = byUnit(
    (documentRes.data ?? []).filter((row) => inPeriod(row.updated_at, from, to)),
    unitId,
  );
  const documentIds = new Set(documents.map((row) => row.id));
  const documentControls = (documentControlRes.data ?? []).filter((row) => documentIds.has(row.document_id));

  const openActions = actions.filter((row) => row.status === "pendente" || row.status === "em_andamento");
  const overdueActions = openActions.filter((row) => row.due_date && row.due_date < today);
  const openNc = ncs.filter((row) => row.status === "aberta" || row.status === "em_andamento");
  const openIncidents = incidents.filter((row) => row.status === "aberto" || row.status === "em_investigacao");
  const expiredPpe = ppeItems.filter((row) => row.ca_valid_until && row.ca_valid_until < today);
  const expiredParticipants = participants.filter(
    (row) => row.valid_until && row.valid_until < today,
  );
  const expiringDocs = documentControls.filter((row) => {
    if (!row.expires_at) return false;
    const days = Math.round(
      (new Date(`${row.expires_at}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86400000,
    );
    return days <= 30;
  });
  const fireDue = fireEquipment.filter(
    (row) => row.inspection_due_at && row.inspection_due_at < today && row.status !== "inativo",
  );

  const inspectedItems = inspectionItems.filter(
    (row) => row.result === "conforme" || row.result === "nao_conforme",
  );
  const conformingItems = inspectedItems.filter((row) => row.result === "conforme");
  const activeActions = actions.filter((row) => row.status !== "cancelada");
  const completedActions = activeActions.filter((row) => row.status === "concluida");
  const activeNc = ncs.filter((row) => row.status !== "cancelada");
  const resolvedNc = activeNc.filter((row) => row.status === "resolvida");
  const validParticipants = participants.filter((row) => row.valid_until && row.valid_until >= today);
  const participantsWithValidity = participants.filter((row) => row.valid_until);
  const activeReports = reports.filter((row) => row.status !== "arquivado");
  const validatedReports = reports.filter((row) => row.status === "validado");

  const compliance: SstBiCompliance = {
    inspectionConformity: percent(conformingItems.length, inspectedItems.length),
    actionCompletion: percent(completedActions.length, activeActions.length),
    ncResolution: percent(resolvedNc.length, activeNc.length),
    trainingValidity: percent(validParticipants.length, participantsWithValidity.length),
    reportValidation: percent(validatedReports.length, activeReports.length),
    internalIndex: null,
  };
  const values = [
    compliance.inspectionConformity,
    compliance.actionCompletion,
    compliance.ncResolution,
    compliance.trainingValidity,
    compliance.reportValidation,
  ].filter((value): value is number => value !== null);
  compliance.internalIndex = values.length
    ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
    : null;

  const alerts: SstBiAlert[] = [];
  if (overdueActions.length) {
    alerts.push({
      severity: "critical",
      title: `${overdueActions.length} ação(ões) vencida(s)`,
      detail: "Revise responsáveis e prazos no plano de ação.",
    });
  }
  if (openNc.length) {
    alerts.push({
      severity: "warning",
      title: `${openNc.length} não conformidade(s) em aberto`,
      detail: "Há registros aguardando tratativa ou encerramento.",
    });
  }
  if (expiredParticipants.length) {
    alerts.push({
      severity: "warning",
      title: `${expiredParticipants.length} treinamento(s)/reciclagem(ns) vencido(s)`,
      detail: "Confira os participantes com validade expirada.",
    });
  }
  if (expiringDocs.length) {
    alerts.push({
      severity: "warning",
      title: `${expiringDocs.length} documento(s) próximo(s) do vencimento`,
      detail: "Revise os controles documentais nos próximos 30 dias.",
    });
  }
  if (fireDue.length) {
    alerts.push({
      severity: "critical",
      title: `${fireDue.length} equipamento(s) de incêndio com inspeção vencida`,
      detail: "Priorize a verificação dos itens de segurança contra incêndio.",
    });
  }
  const legalPending = legalImpacts.filter(
    (row) => row.status === "pendente" || row.status === "em_revisao",
  );
  if (legalPending.length) {
    alerts.push({
      severity: "warning",
      title: `${legalPending.length} impacto(s) normativo(s) aguardando revisão humana`,
      detail: "O radar não altera documentos automaticamente.",
    });
  }
  const awaitingReports = reports.filter(
    (row) => row.status === "aguardando_validacao" || row.status === "em_revisao",
  );
  if (awaitingReports.length) {
    alerts.push({
      severity: "info",
      title: `${awaitingReports.length} laudo(s)/avaliação(ões) aguardando validação`,
      detail: "A validação exige identificação profissional explícita.",
    });
  }

  const unitLabel = filters.unitId ? "Unidade selecionada" : "Todas as unidades";
  const periodLabel =
    from || to
      ? `${from ? new Date(`${from}T12:00:00`).toLocaleDateString("pt-BR") : "início"} a ${to ? new Date(`${to}T12:00:00`).toLocaleDateString("pt-BR") : "hoje"}`
      : "Todo o histórico";

  return {
    generatedAt: new Date().toISOString(),
    periodLabel,
    unitLabel,
    kpis: {
      risksTotal: risks.length,
      risksHigh: risks.filter((row) => row.classification === "alto" || row.classification === "critico").length,
      risksControlled: risks.filter((row) => row.status === "controlado").length,
      inspectionsTotal: inspections.length,
      inspectionsCompleted: inspections.filter((row) => row.status === "concluida").length,
      ncOpen: openNc.length,
      actionsOpen: openActions.length,
      actionsOverdue: overdueActions.length,
      ppeItems: ppeItems.length,
      ppeCaExpired: expiredPpe.length,
      ppeMovements: ppeMovements.length,
      trainingsTotal: trainings.length,
      trainingsExpired: expiredParticipants.length,
      incidentsTotal: incidents.length,
      incidentsOpen: openIncidents.length,
      reportsTotal: reports.length,
      reportsAwaitingValidation: awaitingReports.length,
      fireEquipmentDue: fireDue.length,
      drillsPlanned: drills.filter((row) => row.status === "planejado").length,
      docsExpiring: expiringDocs.length,
      legalPending: legalPending.length,
    },
    compliance,
    riskClassification: countBy(risks, (row) => row.classification ?? "nao_classificado", {
      baixo: "Baixo",
      moderado: "Moderado",
      alto: "Alto",
      critico: "Crítico",
      nao_classificado: "Não classificado",
    }),
    inspectionResults: countBy(inspectedItems, (row) => row.result, {
      conforme: "Conforme",
      nao_conforme: "Não conforme",
    }),
    ncStatus: countBy(ncs, (row) => row.status, {
      aberta: "Aberta",
      em_andamento: "Em andamento",
      resolvida: "Resolvida",
      cancelada: "Cancelada",
    }),
    actionStatus: countBy(actions, (row) => row.status, {
      pendente: "Pendente",
      em_andamento: "Em andamento",
      concluida: "Concluída",
      cancelada: "Cancelada",
    }),
    incidentTypes: countBy(incidents, (row) => row.incident_type, {
      acidente: "Acidente",
      incidente: "Incidente",
      quase_acidente: "Quase acidente",
    }),
    trainingValidity: [
      { label: "Válidos", value: validParticipants.length, tone: "good" },
      { label: "Vencidos", value: expiredParticipants.length, tone: "critical" },
      {
        label: "Sem validade registrada",
        value: participants.length - participantsWithValidity.length,
        tone: "neutral",
      },
    ],
    reportStatus: countBy(reports, (row) => row.status, {
      rascunho: "Rascunho",
      em_revisao: "Em revisão",
      aguardando_validacao: "Aguardando validação",
      validado: "Validado",
      arquivado: "Arquivado",
    }),
    alerts,
    actions,
    inspections,
    nonconformities: ncs,
    incidents,
    trainings,
    participants,
    reports,
    risks,
    documents,
    documentControls,
  };
}
