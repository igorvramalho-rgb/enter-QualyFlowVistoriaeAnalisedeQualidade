import type { SstBiSnapshot } from "@/lib/sst-bi";

export interface SstBiExportContext {
  companyName: string;
  workerNames: Record<string, string>;
  unitNames: Record<string, string>;
}

const NAVY = "0B1F3A";
const TEAL = "0F766E";
const SLATE = "64748B";
const LINE = "E2E8F0";
const WHITE = "FFFFFF";

function fileName(snapshot: SstBiSnapshot, extension: string): string {
  const stamp = snapshot.generatedAt.slice(0, 10);
  return `qualyflow-sst-bi-${stamp}.${extension}`;
}

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function statusLabel(value: string): string {
  const labels: Record<string, string> = {
    pendente: "Pendente",
    em_andamento: "Em andamento",
    concluida: "Concluída",
    cancelada: "Cancelada",
    aberta: "Aberta",
    resolvida: "Resolvida",
    rascunho: "Rascunho",
    em_revisao: "Em revisão",
    planejado: "Planejado",
    realizado: "Realizado",
    aprovado: "Aprovado",
    validado: "Validado",
    aguardando_validacao: "Aguardando validação",
    arquivado: "Arquivado",
    aberto: "Aberto",
    em_investigacao: "Em investigação",
    concluido: "Concluído",
    cancelado: "Cancelado",
    acidente: "Acidente",
    incidente: "Incidente",
    quase_acidente: "Quase acidente",
  };
  return labels[value] ?? value;
}

function sheetTitleStyle(sheet: import("exceljs").Worksheet): void {
  sheet.getRow(1).height = 26;
  sheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: WHITE }, size: 10 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    cell.alignment = { vertical: "middle" };
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.eachCell((cell) => {
        cell.font = { size: 10, color: { argb: "1E293B" } };
        cell.border = { bottom: { style: "thin", color: { argb: LINE } } };
      });
    }
  });
}

export async function exportSstBiExcel(
  snapshot: SstBiSnapshot,
  context: SstBiExportContext,
): Promise<void> {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "QualyFlow SST";
  workbook.created = new Date();

  const summary = workbook.addWorksheet("Resumo");
  summary.columns = [
    { header: "Indicador", key: "indicator", width: 42 },
    { header: "Valor", key: "value", width: 22 },
    { header: "Leitura", key: "note", width: 48 },
  ];
  const addSummary = (indicator: string, value: string | number, note = "") =>
    summary.addRow({ indicator, value, note });
  addSummary("Empresa", context.companyName);
  addSummary("Unidade", snapshot.unitLabel);
  addSummary("Período", snapshot.periodLabel);
  addSummary("Emitido em", new Date(snapshot.generatedAt).toLocaleString("pt-BR"));
  addSummary("Índice interno de acompanhamento", snapshot.compliance.internalIndex ?? "—", "Indicador interno; não representa conformidade legal.");
  addSummary("Riscos", snapshot.kpis.risksTotal, `${snapshot.kpis.risksHigh} de classificação alta/crítica.`);
  addSummary("Inspeções", snapshot.kpis.inspectionsTotal, `${snapshot.kpis.inspectionsCompleted} concluídas.`);
  addSummary("Não conformidades abertas", snapshot.kpis.ncOpen);
  addSummary("Ações abertas / vencidas", `${snapshot.kpis.actionsOpen} / ${snapshot.kpis.actionsOverdue}`);
  addSummary("EPI/EPC com CA vencido", snapshot.kpis.ppeCaExpired);
  addSummary("Treinamentos com reciclagem vencida", snapshot.kpis.trainingsExpired);
  addSummary("Acidentes/incidentes", snapshot.kpis.incidentsTotal, `${snapshot.kpis.incidentsOpen} em aberto/investigação.`);
  addSummary("Laudos aguardando validação", snapshot.kpis.reportsAwaitingValidation);
  addSummary("Equipamentos de incêndio com inspeção vencida", snapshot.kpis.fireEquipmentDue);
  addSummary("Simulados planejados", snapshot.kpis.drillsPlanned);
  addSummary("Documentos vencendo em 30 dias", snapshot.kpis.docsExpiring);
  addSummary("Impactos legais pendentes", snapshot.kpis.legalPending);
  sheetTitleStyle(summary);

  const compliance = workbook.addWorksheet("Indicadores");
  compliance.columns = [
    { header: "Indicador interno", key: "indicator", width: 42 },
    { header: "Percentual", key: "value", width: 20 },
  ];
  const addCompliance = (indicator: string, value: number | null) =>
    compliance.addRow({ indicator, value: value === null ? "—" : `${value}%` });
  addCompliance("Itens de inspeção conformes", snapshot.compliance.inspectionConformity);
  addCompliance("Ações concluídas", snapshot.compliance.actionCompletion);
  addCompliance("Não conformidades resolvidas", snapshot.compliance.ncResolution);
  addCompliance("Treinamentos com validade vigente", snapshot.compliance.trainingValidity);
  addCompliance("Laudos com validação registrada", snapshot.compliance.reportValidation);
  addCompliance("Índice interno de acompanhamento", snapshot.compliance.internalIndex);
  sheetTitleStyle(compliance);

  const alerts = workbook.addWorksheet("Alertas");
  alerts.columns = [
    { header: "Prioridade", key: "severity", width: 18 },
    { header: "Alerta", key: "title", width: 46 },
    { header: "Detalhe", key: "detail", width: 70 },
  ];
  snapshot.alerts.forEach((alert) => alerts.addRow(alert));
  sheetTitleStyle(alerts);

  const actions = workbook.addWorksheet("Ações");
  actions.columns = [
    { header: "Título", key: "title", width: 48 },
    { header: "Origem", key: "origin", width: 20 },
    { header: "Responsável", key: "responsible", width: 28 },
    { header: "Prazo", key: "due", width: 14 },
    { header: "Prioridade", key: "priority", width: 16 },
    { header: "Situação", key: "status", width: 18 },
  ];
  snapshot.actions.forEach((action) =>
    actions.addRow({
      title: action.title,
      origin: action.origin_type,
      responsible: action.responsible_name ?? "",
      due: action.due_date ?? "",
      priority: action.priority,
      status: statusLabel(action.status),
    }),
  );
  sheetTitleStyle(actions);

  const inspections = workbook.addWorksheet("Inspeções e NC");
  inspections.columns = [
    { header: "Tipo", key: "kind", width: 20 },
    { header: "Registro", key: "title", width: 54 },
    { header: "Data", key: "date", width: 14 },
    { header: "Situação", key: "status", width: 20 },
  ];
  snapshot.inspections.forEach((inspection) =>
    inspections.addRow({
      kind: "Inspeção",
      title: inspection.title,
      date: inspection.inspection_date,
      status: statusLabel(inspection.status),
    }),
  );
  snapshot.nonconformities.forEach((nc) =>
    inspections.addRow({
      kind: "Não conformidade",
      title: nc.title,
      date: nc.due_date ?? "",
      status: statusLabel(nc.status),
    }),
  );
  sheetTitleStyle(inspections);

  const risks = workbook.addWorksheet("Riscos");
  risks.columns = [
    { header: "Perigo / risco", key: "hazard", width: 48 },
    { header: "Classificação", key: "classification", width: 18 },
    { header: "Situação", key: "status", width: 18 },
    { header: "Controles", key: "controls", width: 64 },
  ];
  snapshot.risks.forEach((risk) =>
    risks.addRow({
      hazard: risk.hazard,
      classification: risk.classification ?? "",
      status: statusLabel(risk.status),
      controls: risk.control_measures ?? risk.existing_controls ?? "",
    }),
  );
  sheetTitleStyle(risks);

  const trainings = workbook.addWorksheet("Treinamentos");
  trainings.columns = [
    { header: "Treinamento", key: "title", width: 48 },
    { header: "Data", key: "date", width: 14 },
    { header: "Situação", key: "status", width: 18 },
    { header: "Participantes", key: "participants", width: 16 },
  ];
  snapshot.trainings.forEach((training) =>
    trainings.addRow({
      title: training.title,
      date: training.training_date,
      status: statusLabel(training.status),
      participants: snapshot.participants.filter((p) => p.training_id === training.id).length,
    }),
  );
  sheetTitleStyle(trainings);

  const incidents = workbook.addWorksheet("Acidentes");
  incidents.columns = [
    { header: "Tipo", key: "type", width: 18 },
    { header: "Data", key: "date", width: 20 },
    { header: "Descrição", key: "description", width: 64 },
    { header: "Situação", key: "status", width: 18 },
  ];
  snapshot.incidents.forEach((incident) =>
    incidents.addRow({
      type: statusLabel(incident.incident_type),
      date: new Date(incident.occurred_at).toLocaleString("pt-BR"),
      description: incident.description,
      status: statusLabel(incident.status),
    }),
  );
  sheetTitleStyle(incidents);

  const reports = workbook.addWorksheet("Laudos");
  reports.columns = [
    { header: "Título", key: "title", width: 48 },
    { header: "Tipo", key: "type", width: 24 },
    { header: "Situação", key: "status", width: 26 },
    { header: "Responsável", key: "responsible", width: 28 },
  ];
  snapshot.reports.forEach((report) =>
    reports.addRow({
      title: report.title,
      type: report.report_type,
      status: statusLabel(report.status),
      responsible: report.responsible_name ?? "",
    }),
  );
  sheetTitleStyle(reports);

  const docs = workbook.addWorksheet("Documentos");
  docs.columns = [
    { header: "Documento", key: "title", width: 52 },
    { header: "Situação", key: "status", width: 18 },
    { header: "Versão", key: "version", width: 12 },
    { header: "Vencimento", key: "expires", width: 16 },
  ];
  snapshot.documents.forEach((document) => {
    const control = snapshot.documentControls.find((row) => row.document_id === document.id);
    docs.addRow({
      title: document.title,
      status: statusLabel(document.status),
      version: document.current_version,
      expires: control?.expires_at ?? "",
    });
  });
  sheetTitleStyle(docs);

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    fileName(snapshot, "xlsx"),
  );
}

export async function exportSstBiPdf(
  snapshot: SstBiSnapshot,
  context: SstBiExportContext,
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const W = 210;
  const M = 14;

  const rgb = (hex: string): [number, number, number] => [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];

  doc.setFillColor(...rgb(NAVY));
  doc.rect(0, 0, W, 38, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("QualyFlow SST — Painel gerencial", M, 15);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(context.companyName, M, 22);
  doc.text(`${snapshot.unitLabel} • ${snapshot.periodLabel}`, M, 27);
  doc.text(`Emitido em ${new Date(snapshot.generatedAt).toLocaleString("pt-BR")}`, M, 32);

  doc.setTextColor(...rgb("1E293B"));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Indicadores operacionais", M, 48);

  const cards: { label: string; value: string | number; tone?: string }[] = [
    { label: "Riscos", value: snapshot.kpis.risksTotal },
    { label: "Inspeções", value: snapshot.kpis.inspectionsTotal },
    { label: "NC abertas", value: snapshot.kpis.ncOpen, tone: snapshot.kpis.ncOpen ? "DC2626" : "0F766E" },
    { label: "Ações vencidas", value: snapshot.kpis.actionsOverdue, tone: snapshot.kpis.actionsOverdue ? "DC2626" : "0F766E" },
    { label: "EPI/EPC com CA vencido", value: snapshot.kpis.ppeCaExpired },
    { label: "Reciclagens vencidas", value: snapshot.kpis.trainingsExpired },
    { label: "Acidentes/incidentes", value: snapshot.kpis.incidentsTotal },
    { label: "Laudos aguardando validação", value: snapshot.kpis.reportsAwaitingValidation },
    { label: "Documentos vencendo", value: snapshot.kpis.docsExpiring },
    { label: "Impactos legais pendentes", value: snapshot.kpis.legalPending },
  ];
  const cardW = (W - M * 2 - 12) / 3;
  cards.forEach((card, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const x = M + column * (cardW + 6);
    const y = 53 + row * 20;
    doc.setDrawColor(...rgb(LINE));
    doc.roundedRect(x, y, cardW, 16, 2, 2, "S");
    doc.setTextColor(...rgb(SLATE));
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.text(card.label.toUpperCase(), x + 3, y + 5);
    doc.setTextColor(...rgb(card.tone ?? "0F766E"));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(String(card.value), x + 3, y + 12);
  });

  let y = 122;
  doc.setTextColor(...rgb("1E293B"));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Índice interno de acompanhamento", M, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...rgb(SLATE));
  doc.text("Indicador gerencial interno; não representa conformidade legal.", M, y + 5);
  doc.setTextColor(...rgb(TEAL));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(24);
  doc.text(
    snapshot.compliance.internalIndex === null ? "—" : `${snapshot.compliance.internalIndex}%`,
    W - M,
    y + 3,
    { align: "right" },
  );

  y += 14;
  doc.setTextColor(...rgb("1E293B"));
  doc.setFontSize(9);
  doc.text("Conformidade de itens inspecionados", M, y);
  doc.text("Ações concluídas", M + 66, y);
  doc.text("NC resolvidas", M + 124, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...rgb(SLATE));
  doc.text(`${snapshot.compliance.inspectionConformity ?? "—"}%`, M, y + 5);
  doc.text(`${snapshot.compliance.actionCompletion ?? "—"}%`, M + 66, y + 5);
  doc.text(`${snapshot.compliance.ncResolution ?? "—"}%`, M + 124, y + 5);

  y += 14;
  doc.setTextColor(...rgb("1E293B"));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Alertas prioritários", M, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  if (snapshot.alerts.length === 0) {
    doc.setTextColor(...rgb("0F766E"));
    doc.text("Nenhum alerta prioritário no recorte.", M, y + 6);
  } else {
    snapshot.alerts.slice(0, 6).forEach((alert, index) => {
      const ly = y + 6 + index * 7;
      doc.setTextColor(...rgb(alert.severity === "critical" ? "DC2626" : "B45309"));
      doc.setFont("helvetica", "bold");
      doc.text(`${index + 1}. ${alert.title}`, M, ly);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(...rgb(SLATE));
      doc.text(alert.detail, M + 5, ly + 3.5);
    });
  }

  doc.addPage();
  doc.setFillColor(...rgb(NAVY));
  doc.rect(0, 0, W, 20, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Detalhamento operacional", M, 12);

  let tableY = 28;
  const section = (title: string, rows: string[][], headers: string[]) => {
    if (tableY > 255) {
      doc.addPage();
      tableY = 18;
    }
    doc.setTextColor(...rgb(TEAL));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(title, M, tableY);
    tableY += 5;
    doc.setTextColor(...rgb(SLATE));
    doc.setFontSize(7);
    doc.text(headers.join("  |  "), M, tableY);
    tableY += 4;
    doc.setTextColor(...rgb("1E293B"));
    doc.setFont("helvetica", "normal");
    rows.slice(0, 18).forEach((row) => {
      if (tableY > 278) {
        doc.addPage();
        tableY = 18;
      }
      doc.text(row.join("  |  "), M, tableY);
      tableY += 4;
    });
    tableY += 4;
  };

  section(
    "Ações",
    snapshot.actions.map((row) => [
      row.title.slice(0, 44),
      row.responsible_name ?? "—",
      row.due_date ?? "—",
      statusLabel(row.status),
    ]),
    ["Título", "Responsável", "Prazo", "Situação"],
  );
  section(
    "Inspeções",
    snapshot.inspections.map((row) => [
      row.title.slice(0, 44),
      row.inspection_date,
      statusLabel(row.status),
    ]),
    ["Inspeção", "Data", "Situação"],
  );
  section(
    "Não conformidades",
    snapshot.nonconformities.map((row) => [
      row.title.slice(0, 44),
      row.due_date ?? "—",
      statusLabel(row.status),
    ]),
    ["Não conformidade", "Prazo", "Situação"],
  );
  section(
    "Acidentes e incidentes",
    snapshot.incidents.map((row) => [
      statusLabel(row.incident_type),
      new Date(row.occurred_at).toLocaleDateString("pt-BR"),
      row.description.slice(0, 50),
    ]),
    ["Tipo", "Data", "Descrição"],
  );
  section(
    "Laudos e avaliações",
    snapshot.reports.map((row) => [
      row.title.slice(0, 44),
      row.report_type,
      statusLabel(row.status),
    ]),
    ["Título", "Tipo", "Situação"],
  );

  doc.setFontSize(7);
  doc.setTextColor(...rgb(SLATE));
  doc.text(
    "Documento gerencial gerado localmente. Indicadores internos não substituem avaliação legal ou técnica.",
    M,
    290,
  );
  doc.save(fileName(snapshot, "pdf"));
}
