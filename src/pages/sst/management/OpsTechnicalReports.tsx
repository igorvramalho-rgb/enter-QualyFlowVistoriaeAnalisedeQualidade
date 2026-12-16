import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  FileCheck2,
  FileText,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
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
import { toast } from "@/components/ui/sonner";
import { useAuth } from "@/hooks/auth-context";
import type { SstCompany, SstUnit } from "@/lib/sst";
import type { SstTechnicalContext } from "@/lib/sst-registry";
import {
  buildDocumentData,
  createSstDocument,
  fetchDocModels,
  parseModelFields,
} from "@/lib/sst-docs";
import {
  REPORT_STATUS_LABELS,
  REPORT_TYPE_LABELS,
  createTechnicalReport,
  createDocumentLink,
  fetchTechnicalReports,
  reopenTechnicalReport,
  updateTechnicalReport,
  validateTechnicalReport,
  type SstTechnicalReport,
} from "@/lib/sst-reports";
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

interface ReportForm {
  id: string | null;
  reportType: string;
  title: string;
  unitId: string;
  status: string;
  issuedAt: string;
  validUntil: string;
  responsibleName: string;
  professionalBody: string;
  professionalRegistration: string;
  objective: string;
  scope: string;
  methodology: string;
  instruments: string;
  measurementConditions: string;
  measurements: string;
  limitations: string;
  resultsSummary: string;
  conclusions: string;
  technicalNotes: string;
}

const EMPTY_FORM: ReportForm = {
  id: null,
  reportType: "ltcat",
  title: "",
  unitId: "",
  status: "rascunho",
  issuedAt: "",
  validUntil: "",
  responsibleName: "",
  professionalBody: "",
  professionalRegistration: "",
  objective: "",
  scope: "",
  methodology: "",
  instruments: "",
  measurementConditions: "",
  measurements: "",
  limitations: "",
  resultsSummary: "",
  conclusions: "",
  technicalNotes: "",
};

export function OpsTechnicalReports({
  company,
  companyId,
  units,
  technicalContext,
  canManage,
  refreshKey,
}: {
  company: SstCompany | null;
  companyId: string;
  units: SstUnit[];
  technicalContext: SstTechnicalContext;
  canManage: boolean;
  refreshKey: number;
}) {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [reports, setReports] = useState<SstTechnicalReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<ReportForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [validationReport, setValidationReport] = useState<SstTechnicalReport | null>(null);
  const [validatorName, setValidatorName] = useState("");
  const [validatorBody, setValidatorBody] = useState("");
  const [validatorRegistration, setValidatorRegistration] = useState("");
  const [validatorNote, setValidatorNote] = useState("");
  const [attachmentReport, setAttachmentReport] = useState<SstTechnicalReport | null>(null);
  const [generating, setGenerating] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setReports(await fetchTechnicalReports(companyId));
    } catch (error) {
      toast.error("Não foi possível carregar os laudos", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return reports.filter((report) => {
      if (typeFilter && report.report_type !== typeFilter) return false;
      if (statusFilter && report.status !== statusFilter) return false;
      if (!needle) return true;
      return `${report.title} ${report.responsible_name ?? ""} ${report.objective ?? ""}`
        .toLowerCase()
        .includes(needle);
    });
  }, [reports, search, typeFilter, statusFilter]);

  const openForm = (report?: SstTechnicalReport) => {
    if (!canManage) return;
    if (report?.status === "validado") {
      toast.info("Reabra a revisão antes de alterar um laudo validado.");
      return;
    }
    setForm(
      report
        ? {
            id: report.id,
            reportType: report.report_type,
            title: report.title,
            unitId: report.unit_id ?? "",
            status: report.status === "validado" ? "em_revisao" : report.status,
            issuedAt: report.issued_at ?? "",
            validUntil: report.valid_until ?? "",
            responsibleName: report.responsible_name ?? "",
            professionalBody: report.professional_body ?? "",
            professionalRegistration: report.professional_registration ?? "",
            objective: report.objective ?? "",
            scope: report.scope ?? "",
            methodology: report.methodology ?? "",
            instruments: report.instruments ?? "",
            measurementConditions: report.measurement_conditions ?? "",
            measurements: report.measurements ?? "",
            limitations: report.limitations ?? "",
            resultsSummary: report.results_summary ?? "",
            conclusions: report.conclusions ?? "",
            technicalNotes: report.technical_notes ?? "",
          }
        : { ...EMPTY_FORM },
    );
    setDialogOpen(true);
  };

  const save = async () => {
    if (!form.title.trim()) {
      toast.warning("Informe o título do laudo/avaliação.");
      return;
    }
    setSaving(true);
    try {
      if (form.id) {
        await updateTechnicalReport(form.id, {
          reportType: form.reportType,
          title: form.title,
          unitId: form.unitId || null,
          status: form.status,
          issuedAt: form.issuedAt || null,
          validUntil: form.validUntil || null,
          responsibleName: form.responsibleName,
          professionalBody: form.professionalBody,
          professionalRegistration: form.professionalRegistration,
          objective: form.objective,
          scope: form.scope,
          methodology: form.methodology,
          instruments: form.instruments,
          measurementConditions: form.measurementConditions,
          measurements: form.measurements,
          limitations: form.limitations,
          resultsSummary: form.resultsSummary,
          conclusions: form.conclusions,
          technicalNotes: form.technicalNotes,
        });
        toast.success("Laudo atualizado");
      } else {
        await createTechnicalReport({
          companyId,
          reportType: form.reportType,
          title: form.title,
          unitId: form.unitId || null,
          status: form.status,
          issuedAt: form.issuedAt || null,
          validUntil: form.validUntil || null,
          responsibleName: form.responsibleName,
          professionalBody: form.professionalBody,
          professionalRegistration: form.professionalRegistration,
          objective: form.objective,
          scope: form.scope,
          methodology: form.methodology,
          instruments: form.instruments,
          measurementConditions: form.measurementConditions,
          measurements: form.measurements,
          limitations: form.limitations,
          resultsSummary: form.resultsSummary,
          conclusions: form.conclusions,
          technicalNotes: form.technicalNotes,
        });
        toast.success("Laudo criado como registro em elaboração");
      }
      setDialogOpen(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o laudo", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openValidation = (report: SstTechnicalReport) => {
    setValidationReport(report);
    setValidatorName(report.validator_name ?? report.responsible_name ?? "");
    setValidatorBody(report.validator_body ?? report.professional_body ?? "");
    setValidatorRegistration(report.validator_registration ?? report.professional_registration ?? "");
    setValidatorNote(report.validator_note ?? "");
  };

  const confirmValidation = async () => {
    if (!validationReport) return;
    setSaving(true);
    try {
      await validateTechnicalReport(validationReport.id, {
        validatorName,
        validatorBody,
        validatorRegistration,
        validatorNote,
        userId: profile?.userId,
      });
      toast.success("Validação profissional registrada");
      setValidationReport(null);
      await load();
    } catch (error) {
      toast.error("Falha ao registrar a validação", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const reopen = async (report: SstTechnicalReport) => {
    if (!window.confirm("Reabrir a revisão removerá o registro de validação desta versão. Continuar?")) {
      return;
    }
    try {
      await reopenTechnicalReport(report.id);
      toast.success("Revisão reaberta; nova validação profissional será necessária.");
      await load();
    } catch (error) {
      toast.error("Falha ao reabrir a revisão", { description: errorMessage(error) });
    }
  };

  const generateDocument = async (report: SstTechnicalReport) => {
    if (!canManage || !company) return;
    setGenerating(report.id);
    try {
      const models = await fetchDocModels(companyId);
      const model = models.find(
        (item) => item.template_key === "laudo-avaliacao-tecnica-inicial" && item.is_active,
      );
      if (!model) {
        toast.info("O modelo de laudo/avaliação técnica não está ativo na biblioteca.");
        return;
      }
      const fields = parseModelFields(model.fields);
      const data = buildDocumentData(
        fields,
        technicalContext,
        { unit_id: report.unit_id },
        company,
        {
          profissional: report.validator_name ?? report.responsible_name ?? "",
          registro_profissional: report.validator_registration ?? report.professional_registration ?? "",
          objeto: report.objective || report.title,
          metodologia: report.methodology ?? "",
          resultados: report.results_summary ?? "",
          conclusao: report.conclusions ?? "",
          data: report.issued_at ?? "",
        },
      );
      const documentId = await createSstDocument({
        companyId,
        unitId: report.unit_id,
        modelId: model.id,
        title: report.title,
        data,
        context: { unit_id: report.unit_id },
      });
      await createDocumentLink({
        companyId,
        documentId,
        entityType: "technical_report",
        entityId: report.id,
      });
      toast.success("Documento criado como rascunho; a validação profissional permanece no fluxo do laudo.");
      navigate(`/sst/documentos/${documentId}`);
    } catch (error) {
      toast.error("Falha ao gerar o documento", { description: errorMessage(error) });
    } finally {
      setGenerating(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-foreground">Laudos e avaliações técnicas</p>
          <p className="text-xs text-muted-foreground">
            Registros técnicos com responsabilidade profissional explícita. O sistema não elabora conclusões nem valida habilitação.
          </p>
        </div>
        {canManage && (
          <Button type="button" variant="glow" onClick={() => openForm()}>
            <Plus className="h-4 w-4" />
            Novo laudo / avaliação
          </Button>
        )}
      </div>

      <Card className="p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_200px_220px]">
          <label className="relative text-[10px] uppercase tracking-wide text-muted-foreground">
            Pesquisar
            <Search className="pointer-events-none absolute left-2.5 top-7 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              className="mt-0.5 h-9 pl-8 text-sm"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Título, responsável ou objeto"
            />
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Tipo
            <select
              className={`${SELECT_CLASS} mt-0.5`}
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
            >
              <option value="">Todos</option>
              {Object.entries(REPORT_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Situação
            <select
              className={`${SELECT_CLASS} mt-0.5`}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">Todas</option>
              {Object.entries(REPORT_STATUS_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
        </div>
      </Card>

      {loading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando laudos...
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Nenhum laudo ou avaliação encontrado para os filtros.
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {filtered.map((report) => (
            <Card key={report.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{REPORT_TYPE_LABELS[report.report_type] ?? report.report_type}</Badge>
                    <Badge
                      variant={
                        report.status === "validado"
                          ? "default"
                          : report.status === "aguardando_validacao"
                            ? "destructive"
                            : "outline"
                      }
                    >
                      {REPORT_STATUS_LABELS[report.status] ?? report.status}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-foreground">{report.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Emitido: {dateLabel(report.issued_at)} • Validade: {dateLabel(report.valid_until)}
                    {report.responsible_name ? ` • Responsável: ${report.responsible_name}` : ""}
                  </p>
                  {report.objective && <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{report.objective}</p>}
                  {report.status === "validado" && (
                    <p className="mt-2 flex items-start gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                      <FileCheck2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      {report.validator_name} • {report.validator_body} • {report.validator_registration}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button type="button" size="sm" variant="glass" onClick={() => setAttachmentReport(report)}>
                  <Paperclip className="h-3.5 w-3.5" /> Anexos
                </Button>
                {canManage && report.status !== "validado" && report.status !== "arquivado" && (
                  <Button type="button" size="sm" variant="glow" onClick={() => openValidation(report)}>
                    <ShieldAlert className="h-3.5 w-3.5" /> Registrar validação
                  </Button>
                )}
                {canManage && report.status === "validado" && (
                  <Button type="button" size="sm" variant="glass" onClick={() => void reopen(report)}>
                    <RotateCcw className="h-3.5 w-3.5" /> Reabrir revisão
                  </Button>
                )}
                {canManage && report.status !== "validado" && (
                  <>
                    <Button type="button" size="sm" variant="glass" onClick={() => openForm(report)}>
                      <Pencil className="h-3.5 w-3.5" /> Editar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="glass"
                      onClick={() => void generateDocument(report)}
                      disabled={generating === report.id}
                    >
                      {generating === report.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FileText className="h-3.5 w-3.5" />
                      )}
                      Gerar documento
                    </Button>
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[94vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Editar laudo / avaliação" : "Novo laudo / avaliação"}</DialogTitle>
            <DialogDescription>
              Registre somente dados técnicos verificados. Não há preenchimento, medição ou conclusão automática.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)_180px]">
              <div className="space-y-1.5">
                <Label htmlFor="report-type">Tipo</Label>
                <select id="report-type" className={SELECT_CLASS} value={form.reportType} onChange={(event) => setForm({ ...form, reportType: event.target.value })}>
                  {Object.entries(REPORT_TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-title">Título</Label>
                <Input id="report-title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-status">Situação</Label>
                <select id="report-status" className={SELECT_CLASS} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                  <option value="rascunho">Rascunho</option>
                  <option value="em_revisao">Em revisão</option>
                  <option value="aguardando_validacao">Aguardando validação</option>
                  <option value="arquivado">Arquivado</option>
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="report-unit">Unidade</Label>
                <select id="report-unit" className={SELECT_CLASS} value={form.unitId} onChange={(event) => setForm({ ...form, unitId: event.target.value })}>
                  <option value="">Empresa</option>
                  {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-issued">Emissão</Label>
                <Input id="report-issued" type="date" value={form.issuedAt} onChange={(event) => setForm({ ...form, issuedAt: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-valid">Validade</Label>
                <Input id="report-valid" type="date" value={form.validUntil} onChange={(event) => setForm({ ...form, validUntil: event.target.value })} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="report-responsible">Profissional responsável</Label>
                <Input id="report-responsible" value={form.responsibleName} onChange={(event) => setForm({ ...form, responsibleName: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-body">Conselho / classe</Label>
                <Input id="report-body" value={form.professionalBody} onChange={(event) => setForm({ ...form, professionalBody: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-registration">Registro / ART</Label>
                <Input id="report-registration" value={form.professionalRegistration} onChange={(event) => setForm({ ...form, professionalRegistration: event.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-objective">Objetivo</Label>
              <textarea id="report-objective" className={TEXTAREA_CLASS} value={form.objective} onChange={(event) => setForm({ ...form, objective: event.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="report-scope">Abrangência</Label>
                <textarea id="report-scope" className={TEXTAREA_CLASS} value={form.scope} onChange={(event) => setForm({ ...form, scope: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-method">Metodologia</Label>
                <textarea id="report-method" className={TEXTAREA_CLASS} value={form.methodology} onChange={(event) => setForm({ ...form, methodology: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-instruments">Instrumentos / equipamentos</Label>
                <textarea id="report-instruments" className={TEXTAREA_CLASS} value={form.instruments} onChange={(event) => setForm({ ...form, instruments: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-conditions">Condições da avaliação</Label>
                <textarea id="report-conditions" className={TEXTAREA_CLASS} value={form.measurementConditions} onChange={(event) => setForm({ ...form, measurementConditions: event.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-measurements">Dados técnicos e medições registradas</Label>
              <textarea id="report-measurements" className="flex min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm" value={form.measurements} onChange={(event) => setForm({ ...form, measurements: event.target.value })} placeholder="Transcreva apenas dados verificados; não há cálculo automático." />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-limitations">Limitações</Label>
              <textarea id="report-limitations" className={TEXTAREA_CLASS} value={form.limitations} onChange={(event) => setForm({ ...form, limitations: event.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="report-results">Resultados / síntese</Label>
                <textarea id="report-results" className={TEXTAREA_CLASS} value={form.resultsSummary} onChange={(event) => setForm({ ...form, resultsSummary: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-conclusions">Conclusões registradas pelo responsável</Label>
                <textarea id="report-conclusions" className={TEXTAREA_CLASS} value={form.conclusions} onChange={(event) => setForm({ ...form, conclusions: event.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-notes">Observações internas</Label>
              <textarea id="report-notes" className={TEXTAREA_CLASS} value={form.technicalNotes} onChange={(event) => setForm({ ...form, technicalNotes: event.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void save()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar registro
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={validationReport !== null} onOpenChange={(open) => { if (!open) setValidationReport(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Registrar validação profissional</DialogTitle>
            <DialogDescription>
              Este registro declara a responsabilidade informada pela empresa. O sistema não verifica habilitação, ART ou conselho.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-400/40 bg-amber-400/5 p-3 text-xs text-muted-foreground">
              A validação exige identificação explícita do profissional. Não há aprovação automática e a reabertura remove esta validação.
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="validator-name">Nome do profissional</Label>
              <Input id="validator-name" value={validatorName} onChange={(event) => setValidatorName(event.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="validator-body">Conselho / classe</Label>
                <Input id="validator-body" value={validatorBody} onChange={(event) => setValidatorBody(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="validator-registration">Registro / ART</Label>
                <Input id="validator-registration" value={validatorRegistration} onChange={(event) => setValidatorRegistration(event.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="validator-note">Observação da validação</Label>
              <textarea id="validator-note" className={TEXTAREA_CLASS} value={validatorNote} onChange={(event) => setValidatorNote(event.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setValidationReport(null)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void confirmValidation()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirmar validação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={attachmentReport !== null} onOpenChange={(open) => { if (!open) setAttachmentReport(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Anexos do laudo</DialogTitle>
            <DialogDescription>{attachmentReport?.title}</DialogDescription>
          </DialogHeader>
          {attachmentReport && (
            <SstAttachmentPanel
              companyId={companyId}
              entityType="technical_report"
              entityId={attachmentReport.id}
              canWrite={canManage}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
