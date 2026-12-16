import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileText,
  History,
  Loader2,
  Printer,
  Save,
  ShieldAlert,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { PageHeader } from "@/components/common/page-header";
import { SstSectionNav } from "@/pages/sst/SstSectionNav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { useSstAccess } from "@/hooks/use-sst-access";
import { fetchSstCompanies, type SstCompany } from "@/lib/sst";
import {
  approveSstDocument,
  buildDocumentData,
  buildDocumentHtml,
  docContextFrom,
  docDataToRecord,
  downloadDocumentEditable,
  fetchDocumentBundle,
  fieldSourceLabel,
  parseModelFields,
  printDocumentHtml,
  saveSstDocument,
  SST_APPROVAL_LABELS,
  SST_DOC_STATUS_LABELS,
  type SstDocumentBundle,
  type SstDocumentVersion,
} from "@/lib/sst-docs";
import {
  EMPTY_TECHNICAL_CONTEXT,
  fetchTechnicalContext,
  type SstDocContext,
  type SstTechnicalContext,
} from "@/lib/sst-registry";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";
const TEXTAREA_CLASS =
  "flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR");
}

export default function SstDocumentEditor() {
  const { documentId } = useParams<{ documentId: string }>();
  const navigate = useNavigate();
  const { isPlatformAdmin, roleFor, loading: accessLoading, hasAccess } = useSstAccess();

  const [bundle, setBundle] = useState<SstDocumentBundle | null>(null);
  const [company, setCompany] = useState<SstCompany | null>(null);
  const [technicalContext, setTechnicalContext] =
    useState<SstTechnicalContext>(EMPTY_TECHNICAL_CONTEXT);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);

  const [title, setTitle] = useState("");
  const [data, setData] = useState<Record<string, string>>({});
  const [context, setContext] = useState<SstDocContext>({});
  const [changeNote, setChangeNote] = useState("");
  const [saveStatus, setSaveStatus] = useState<"rascunho" | "em_revisao">("rascunho");
  const [previewVersion, setPreviewVersion] = useState<SstDocumentVersion | null>(null);

  const load = useCallback(async () => {
    if (!documentId) return;
    setLoading(true);
    setNotFound(false);
    try {
      const nextBundle = await fetchDocumentBundle(documentId);
      if (!nextBundle) {
        setBundle(null);
        setNotFound(true);
        return;
      }
      const [companies, nextTechnical] = await Promise.all([
        fetchSstCompanies(),
        fetchTechnicalContext(nextBundle.document.company_id),
      ]);
      const nextCompany = companies.find((item) => item.id === nextBundle.document.company_id) ?? null;
      const current =
        nextBundle.versions.find((item) => item.version === nextBundle.document.current_version) ??
        nextBundle.versions[0] ??
        null;

      setBundle(nextBundle);
      setCompany(nextCompany);
      setTechnicalContext(nextTechnical);
      setTitle(current?.title ?? nextBundle.document.title);
      setData(docDataToRecord(current?.data));
      setContext(docContextFrom(current?.context));
      setChangeNote("");
      setSaveStatus(
        nextBundle.document.status === "em_revisao"
          ? "em_revisao"
          : "rascunho",
      );
    } catch (error) {
      toast.error("Não foi possível carregar o documento", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    if (hasAccess && documentId) void load();
  }, [hasAccess, documentId, load]);

  const fields = useMemo(() => parseModelFields(bundle?.model?.fields), [bundle?.model?.fields]);
  const mergedData = useMemo(
    () => buildDocumentData(fields, technicalContext, context, company, data),
    [fields, technicalContext, context, company, data],
  );

  if (accessLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="space-y-5">
        <PageHeader
          icon={FileText}
          title="QualyFlow SST — Documento"
          description="Edição, versões e histórico."
        />
        <Card className="p-6">
          <p className="text-sm font-medium text-foreground">Sem acesso ao módulo SST</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Seu usuário ainda não possui vínculo ativo com uma empresa SST.
          </p>
        </Card>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  if (notFound || !bundle) {
    return (
      <div className="space-y-5">
        <PageHeader
          icon={FileText}
          title="QualyFlow SST — Documento"
          description="Documento não encontrado ou sem permissão de acesso."
        />
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">
            Volte para a lista de documentos e verifique se o documento está disponível para o seu usuário.
          </p>
          <Button
            type="button"
            variant="glass"
            className="mt-4"
            onClick={() => navigate("/sst/documentos")}
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar aos documentos
          </Button>
        </Card>
      </div>
    );
  }

  const document = bundle.document;
  const model = bundle.model;
  const category = bundle.category;
  const versions = bundle.versions;
  const currentVersion =
    versions.find((item) => item.version === document.current_version) ?? versions[0] ?? null;
  const role = roleFor(document.company_id);
  const canManage =
    isPlatformAdmin || role === "sst_admin" || role === "sst_manager";
  const requiresProfessional =
    document.requires_professional_review ||
    document.approval_requirement === "professional";
  const savedData = currentVersion ? docDataToRecord(currentVersion.data) : {};
  const savedContext = currentVersion ? docContextFrom(currentVersion.context) : {};
  const contextKeys: (keyof SstDocContext)[] = [
    "unit_id",
    "worker_id",
    "equipment_id",
    "sector_id",
    "position_id",
    "function_id",
    "environment_id",
    "activity_id",
  ];
  const hasUnsavedChanges =
    Boolean(currentVersion) &&
    (title.trim() !== (currentVersion?.title ?? "").trim() ||
      contextKeys.some((key) => (context[key] ?? null) !== (savedContext[key] ?? null)) ||
      fields.some((field) => (mergedData[field.key] ?? "") !== (savedData[field.key] ?? "")));
  const missingRequired = fields.filter(
    (field) => field.required && !String(mergedData[field.key] ?? "").trim(),
  );
  const canApprove =
    canManage &&
    !requiresProfessional &&
    document.approval_requirement === "manager" &&
    document.status !== "aprovado" &&
    Boolean(currentVersion) &&
    !hasUnsavedChanges &&
    missingRequired.length === 0;

  const htmlForVersion = (version: SstDocumentVersion): string =>
    buildDocumentHtml({
      title: version.title,
      modelName: document.model_name,
      companyName: company?.name ?? "",
      fields,
      data: docDataToRecord(version.data),
      status: version.status,
      version: version.version,
      approvalRequirement: requiresProfessional
        ? "professional"
        : document.approval_requirement,
    });

  const printVersion = (version: SstDocumentVersion) => {
    printDocumentHtml(htmlForVersion(version));
  };

  const downloadVersion = (version: SstDocumentVersion) => {
    downloadDocumentEditable(htmlForVersion(version), `${version.title}-v${version.version}`);
  };

  const save = async () => {
    if (!title.trim()) {
      toast.warning("Informe um título para o documento.");
      return;
    }
    const missing = fields.filter(
      (field) => field.required && !String(mergedData[field.key] ?? "").trim(),
    );
    if (missing.length > 0) {
      toast.warning("Preencha os campos obrigatórios.", {
        description: missing.map((field) => field.label).join(", "),
      });
      return;
    }
    setSaving(true);
    try {
      const nextVersion = await saveSstDocument({
        documentId: document.id,
        title,
        data: mergedData,
        context,
        changeNote,
        status: saveStatus,
      });
      toast.success(`Versão ${nextVersion} salva`);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o documento", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const approve = async () => {
    if (missingRequired.length > 0 || hasUnsavedChanges) {
      toast.warning("Salve uma versão completa e atual antes de aprovar.");
      return;
    }
    const note = window.prompt("Observação da aprovação (opcional):", "");
    if (note === null) return;
    setApproving(true);
    try {
      const nextVersion = await approveSstDocument(document.id, note);
      toast.success(`Documento aprovado na versão ${nextVersion}`);
      await load();
    } catch (error) {
      toast.error("Falha ao aprovar o documento", { description: errorMessage(error) });
    } finally {
      setApproving(false);
    }
  };

  const setContextValue = (patch: Partial<SstDocContext>) => {
    setContext((current) => ({ ...current, ...patch }));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={FileText}
        title={document.title}
        description={`${document.model_name} • ${company?.name ?? "Empresa"} • Versão atual ${document.current_version}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="glass"
              onClick={() => navigate("/sst/documentos")}
            >
              <ArrowLeft className="h-4 w-4" />
              Documentos
            </Button>
            {currentVersion && (
              <>
                <Button
                  type="button"
                  variant="glass"
                  onClick={() => printVersion(currentVersion)}
                >
                  <Printer className="h-4 w-4" />
                  Imprimir / PDF
                </Button>
                <Button
                  type="button"
                  variant="glass"
                  onClick={() => downloadVersion(currentVersion)}
                >
                  <Download className="h-4 w-4" />
                  Baixar editável (.doc)
                </Button>
              </>
            )}
          </div>
        }
      />
      <SstSectionNav />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-foreground">Situação do documento</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge variant={document.status === "aprovado" ? "default" : "outline"}>
                    {SST_DOC_STATUS_LABELS[document.status] ?? document.status}
                  </Badge>
                  <Badge variant="outline">
                    {SST_APPROVAL_LABELS[document.approval_requirement] ??
                      "Requisito não informado"}
                  </Badge>
                  {requiresProfessional && (
                    <Badge variant="destructive" className="gap-1">
                      <ShieldAlert className="h-3 w-3" />
                      Validação profissional obrigatória
                    </Badge>
                  )}
                </div>
              </div>
              {canManage && currentVersion && (
                <div className="flex flex-wrap gap-2">
                  {canApprove && (
                    <Button
                      type="button"
                      variant="glow"
                      onClick={() => void approve()}
                      disabled={approving}
                    >
                      {approving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      Aprovar documento
                    </Button>
                  )}
                </div>
              )}
            </div>
            {requiresProfessional && (
              <p className="mt-3 flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Este modelo pertence a uma categoria de laudo/avaliação técnica. O sistema não registra
                aprovação automática; o documento deve ser elaborado e validado por profissional habilitado.
              </p>
            )}
            {!requiresProfessional && document.approval_requirement === "manager" && document.status === "aprovado" && (
              <p className="mt-3 text-xs text-muted-foreground">
                Aprovado em {formatDateTime(document.approved_at)}
                {document.approval_note ? ` • ${document.approval_note}` : ""}
              </p>
            )}
            {!requiresProfessional && document.approval_requirement === "none" && (
              <p className="mt-3 text-xs text-muted-foreground">
                Este modelo não possui exigência de aprovação configurada.
              </p>
            )}
            {!requiresProfessional &&
              canManage &&
              document.approval_requirement === "manager" &&
              document.status !== "aprovado" &&
              (missingRequired.length > 0 || hasUnsavedChanges) && (
                <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">
                  {missingRequired.length > 0
                    ? "Preencha os campos obrigatórios e salve antes de aprovar."
                    : "Salve a nova versão antes de aprovar."}
                </p>
              )}
            <p className="mt-3 text-xs text-muted-foreground">
              Imprimir/PDF e baixar editável usam a última versão salva. Salve uma nova versão para
              incluir alterações de campos ou contexto.
            </p>
          </Card>

          <Card className="space-y-4 p-4">
            <div>
              <p className="text-sm font-semibold text-foreground">Contexto e dados cadastrados</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Selecione os registros que alimentam os campos automáticos. As alterações só valem
                para uma nova versão depois de salvar.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="doc-unit">Unidade</Label>
                <select
                  id="doc-unit"
                  className={SELECT_CLASS}
                  value={context.unit_id ?? ""}
                  onChange={(event) => setContextValue({ unit_id: event.target.value || null })}
                >
                  <option value="">Não informada</option>
                  {technicalContext.units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-worker">Trabalhador</Label>
                <select
                  id="doc-worker"
                  className={SELECT_CLASS}
                  value={context.worker_id ?? ""}
                  onChange={(event) => setContextValue({ worker_id: event.target.value || null })}
                >
                  <option value="">Não informado</option>
                  {technicalContext.workers.map((worker) => (
                    <option key={worker.id} value={worker.id}>
                      {worker.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-equipment">Equipamento</Label>
                <select
                  id="doc-equipment"
                  className={SELECT_CLASS}
                  value={context.equipment_id ?? ""}
                  onChange={(event) => setContextValue({ equipment_id: event.target.value || null })}
                >
                  <option value="">Não informado</option>
                  {technicalContext.equipment.map((equipment) => (
                    <option key={equipment.id} value={equipment.id}>
                      {equipment.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-sector">Setor</Label>
                <select
                  id="doc-sector"
                  className={SELECT_CLASS}
                  value={context.sector_id ?? ""}
                  onChange={(event) => setContextValue({ sector_id: event.target.value || null })}
                >
                  <option value="">Não informado</option>
                  {technicalContext.sectors.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-environment">Ambiente</Label>
                <select
                  id="doc-environment"
                  className={SELECT_CLASS}
                  value={context.environment_id ?? ""}
                  onChange={(event) =>
                    setContextValue({ environment_id: event.target.value || null })
                  }
                >
                  <option value="">Não informado</option>
                  {technicalContext.environments.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-activity">Atividade</Label>
                <select
                  id="doc-activity"
                  className={SELECT_CLASS}
                  value={context.activity_id ?? ""}
                  onChange={(event) => setContextValue({ activity_id: event.target.value || null })}
                >
                  <option value="">Não informada</option>
                  {technicalContext.activities.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-position">Cargo</Label>
                <select
                  id="doc-position"
                  className={SELECT_CLASS}
                  value={context.position_id ?? ""}
                  onChange={(event) => setContextValue({ position_id: event.target.value || null })}
                >
                  <option value="">Não informado</option>
                  {technicalContext.positions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-function">Função</Label>
                <select
                  id="doc-function"
                  className={SELECT_CLASS}
                  value={context.function_id ?? ""}
                  onChange={(event) => setContextValue({ function_id: event.target.value || null })}
                >
                  <option value="">Não informada</option>
                  {technicalContext.functions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </Card>

          <Card className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground">Preenchimento do documento</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Campos automáticos vêm do cadastro técnico; campos manuais são editáveis.
                </p>
              </div>
              {!canManage && (
                <Badge variant="outline">Somente consulta</Badge>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-title">Título</Label>
              <Input
                id="doc-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={!canManage}
              />
            </div>
            {fields.length === 0 ? (
              <p className="text-sm text-muted-foreground">Este modelo não possui campos definidos.</p>
            ) : (
              <div className="space-y-3">
                {fields.map((field) => {
                  const isAuto = Boolean(field.source && field.source !== "manual");
                  const value = isAuto ? (mergedData[field.key] ?? "") : (data[field.key] ?? "");
                  const inputId = `doc-field-${field.key}`;
                  return (
                    <div key={field.key} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label htmlFor={inputId}>
                          {field.label}
                          {field.required ? " *" : ""}
                        </Label>
                        <span className="text-[11px] text-muted-foreground">
                          {isAuto ? `Automático: ${fieldSourceLabel(field.source)}` : "Manual"}
                        </span>
                      </div>
                      {isAuto ? (
                        <div className="whitespace-pre-wrap rounded-md border border-border/60 bg-glass/20 px-3 py-2 text-sm text-foreground">
                          {value || "—"}
                        </div>
                      ) : field.type === "textarea" ? (
                        <textarea
                          id={inputId}
                          className={TEXTAREA_CLASS}
                          value={value}
                          disabled={!canManage}
                          onChange={(event) =>
                            setData((current) => ({ ...current, [field.key]: event.target.value }))
                          }
                        />
                      ) : (
                        <Input
                          id={inputId}
                          type={field.type === "date" ? "date" : field.type === "number" ? "number" : "text"}
                          value={value}
                          disabled={!canManage}
                          onChange={(event) =>
                            setData((current) => ({ ...current, [field.key]: event.target.value }))
                          }
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {canManage && (
              <div className="space-y-3 border-t border-border/60 pt-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="doc-change-note">Observação desta versão</Label>
                    <Input
                      id="doc-change-note"
                      value={changeNote}
                      onChange={(event) => setChangeNote(event.target.value)}
                      placeholder="Ex.: revisão de conteúdo"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="doc-save-status">Situação ao salvar</Label>
                    <select
                      id="doc-save-status"
                      className={SELECT_CLASS}
                      value={saveStatus}
                      onChange={(event) =>
                        setSaveStatus(event.target.value as "rascunho" | "em_revisao")
                      }
                    >
                      <option value="rascunho">Rascunho</option>
                      <option value="em_revisao">Em revisão</option>
                    </select>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Salvar sempre cria uma nova versão. Se o documento já estava aprovado, a nova
                  versão volta para rascunho ou revisão e a aprovação anterior permanece no histórico.
                </p>
                <Button type="button" variant="glow" onClick={() => void save()} disabled={saving}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Salvar nova versão
                </Button>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              <p className="text-sm font-semibold text-foreground">Histórico de versões</p>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {versions.length} versão(ões) registrada(s).
            </p>
            <div className="mt-3 space-y-2">
              {versions.map((version) => (
                <div
                  key={version.id}
                  className="rounded-lg border border-border/60 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-foreground">
                      Versão {version.version}
                      {version.version === document.current_version ? " • atual" : ""}
                    </p>
                    <Badge variant={version.status === "aprovado" ? "default" : "outline"}>
                      {SST_DOC_STATUS_LABELS[version.status] ?? version.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {formatDateTime(version.created_at)}
                  </p>
                  {version.change_note && (
                    <p className="mt-1 text-xs text-muted-foreground">{version.change_note}</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="glass"
                      onClick={() => setPreviewVersion(version)}
                    >
                      Visualizar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => printVersion(version)}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Imprimir
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <p className="text-sm font-semibold text-foreground">Sobre este documento</p>
            <dl className="mt-3 space-y-2 text-xs text-muted-foreground">
              <div>
                <dt className="font-medium text-foreground">Modelo</dt>
                <dd>{document.model_name}</dd>
              </div>
              <div>
                <dt className="font-medium text-foreground">Categoria</dt>
                <dd>{category?.name ?? "—"}</dd>
              </div>
              <div>
                <dt className="font-medium text-foreground">Criado em</dt>
                <dd>{formatDateTime(document.created_at)}</dd>
              </div>
              <div>
                <dt className="font-medium text-foreground">Última atualização</dt>
                <dd>{formatDateTime(document.updated_at)}</dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>

      <Dialog
        open={previewVersion !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewVersion(null);
        }}
      >
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Versão {previewVersion?.version} — {previewVersion?.title}
            </DialogTitle>
          </DialogHeader>
          {previewVersion && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={previewVersion.status === "aprovado" ? "default" : "outline"}>
                  {SST_DOC_STATUS_LABELS[previewVersion.status] ?? previewVersion.status}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(previewVersion.created_at)}
                </span>
              </div>
              {requiresProfessional && (
                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">
                  Laudo/avaliação técnica: requer validação profissional habilitada; não aprovado
                  automaticamente pelo sistema.
                </p>
              )}
              <div className="space-y-2">
                {fields.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Sem campos definidos.</p>
                ) : (
                  fields.map((field) => {
                    const versionData = docDataToRecord(previewVersion.data);
                    const value = versionData[field.key] ?? "";
                    return (
                      <div key={field.key} className="rounded-md border border-border/60 p-3">
                        <p className="text-xs font-medium text-foreground">{field.label}</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                          {value || "—"}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="glass"
                  onClick={() => downloadVersion(previewVersion)}
                >
                  <Download className="h-4 w-4" />
                  Baixar editável (.doc)
                </Button>
                <Button
                  type="button"
                  variant="glow"
                  onClick={() => printVersion(previewVersion)}
                >
                  <Printer className="h-4 w-4" />
                  Imprimir / PDF
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
