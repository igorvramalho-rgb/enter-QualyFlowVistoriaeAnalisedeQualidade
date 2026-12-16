import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FileText,
  Loader2,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/common/page-header";
import { SstSectionNav } from "@/pages/sst/SstSectionNav";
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
import { useSstAccess } from "@/hooks/use-sst-access";
import { fetchSstCompanies, type SstCompany } from "@/lib/sst";
import {
  fetchDocModels,
  fetchDocuments,
  createSstDocument,
  parseModelFields,
  buildDocumentData,
  SST_DOC_STATUS_LABELS,
  type SstDocModel,
  type SstDocument,
} from "@/lib/sst-docs";
import {
  EMPTY_TECHNICAL_CONTEXT,
  fetchTechnicalContext,
  type SstDocContext,
  type SstTechnicalContext,
} from "@/lib/sst-registry";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

export default function SstDocuments() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedModelId = searchParams.get("modelo");
  const requestedCompanyId = searchParams.get("empresa");
  const { isPlatformAdmin, roleFor, loading: accessLoading, hasAccess } = useSstAccess();

  const [companies, setCompanies] = useState<SstCompany[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [models, setModels] = useState<SstDocModel[]>([]);
  const [documents, setDocuments] = useState<SstDocument[]>([]);
  const [technicalContext, setTechnicalContext] =
    useState<SstTechnicalContext>(EMPTY_TECHNICAL_CONTEXT);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modelId, setModelId] = useState("");
  const [title, setTitle] = useState("");
  const [unitId, setUnitId] = useState("");
  const [workerId, setWorkerId] = useState("");
  const [equipmentId, setEquipmentId] = useState("");
  const [sectorId, setSectorId] = useState("");
  const [positionId, setPositionId] = useState("");
  const [functionId, setFunctionId] = useState("");
  const [environmentId, setEnvironmentId] = useState("");
  const [activityId, setActivityId] = useState("");

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchSstCompanies();
      setCompanies(rows);
      setSelectedCompanyId((current) => {
        return current && rows.some((row) => row.id === current) ? current : (rows[0]?.id ?? "");
      });
    } catch (error) {
      toast.error("Não foi possível carregar as empresas", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCompanyData = useCallback(async (companyId: string) => {
    setLoading(true);
    try {
      const [modelRows, documentRows, contextRows] = await Promise.all([
        fetchDocModels(companyId),
        fetchDocuments(companyId),
        fetchTechnicalContext(companyId),
      ]);
      setModels(modelRows);
      setDocuments(documentRows);
      setTechnicalContext(contextRows);
    } catch (error) {
      toast.error("Não foi possível carregar os documentos", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasAccess) void loadCompanies();
  }, [hasAccess, loadCompanies]);

  useEffect(() => {
    if (selectedCompanyId) void loadCompanyData(selectedCompanyId);
  }, [selectedCompanyId, loadCompanyData, refreshKey]);

  useEffect(() => {
    if (requestedCompanyId && companies.some((company) => company.id === requestedCompanyId)) {
      setSelectedCompanyId((current) =>
        current === requestedCompanyId ? current : requestedCompanyId,
      );
    }
  }, [requestedCompanyId, companies]);

  const selectedCompany = companies.find((company) => company.id === selectedCompanyId) ?? null;
  const currentRole = selectedCompanyId ? roleFor(selectedCompanyId) : null;
  const canManage =
    isPlatformAdmin || currentRole === "sst_admin" || currentRole === "sst_manager";
  const activeModels = useMemo(() => models.filter((model) => model.is_active), [models]);

  const openCreateDialog = useCallback(
    (preselectModelId?: string) => {
      if (!canManage || !selectedCompanyId) return;
      const selectedModel =
        activeModels.find((model) => model.id === preselectModelId) ?? activeModels[0] ?? null;
      setModelId(selectedModel?.id ?? "");
      setTitle(
        selectedModel
          ? `${selectedModel.name}${selectedCompany ? ` — ${selectedCompany.name}` : ""}`
          : "",
      );
      setUnitId("");
      setWorkerId("");
      setEquipmentId("");
      setSectorId("");
      setPositionId("");
      setFunctionId("");
      setEnvironmentId("");
      setActivityId("");
      setDialogOpen(true);
    },
    [activeModels, canManage, selectedCompany, selectedCompanyId],
  );

  useEffect(() => {
    if (!requestedModelId || !canManage || activeModels.length === 0) return;
    if (requestedCompanyId && selectedCompanyId !== requestedCompanyId) return;
    if (!activeModels.some((model) => model.id === requestedModelId)) return;
    openCreateDialog(requestedModelId);
    setSearchParams({}, { replace: true });
  }, [
    requestedModelId,
    requestedCompanyId,
    selectedCompanyId,
    canManage,
    activeModels,
    openCreateDialog,
    setSearchParams,
  ]);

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
          title="QualyFlow SST — Documentos"
          description="Documentos SST emitidos, versões e histórico."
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

  const selectedModel = activeModels.find((model) => model.id === modelId) ?? null;

  const createDocument = async () => {
    if (!selectedCompanyId || !selectedModel) {
      toast.warning("Selecione um modelo documental.");
      return;
    }
    if (!title.trim()) {
      toast.warning("Informe um título para o documento.");
      return;
    }
    const context: SstDocContext = {
      unit_id: unitId || null,
      worker_id: workerId || null,
      equipment_id: equipmentId || null,
      sector_id: sectorId || null,
      position_id: positionId || null,
      function_id: functionId || null,
      environment_id: environmentId || null,
      activity_id: activityId || null,
    };
    const fields = parseModelFields(selectedModel.fields);
    const data = buildDocumentData(
      fields,
      technicalContext,
      context,
      selectedCompany,
      {},
    );
    setSaving(true);
    try {
      const id = await createSstDocument({
        companyId: selectedCompanyId,
        unitId: unitId || null,
        modelId: selectedModel.id,
        title,
        data,
        context,
      });
      toast.success("Documento criado em rascunho");
      setDialogOpen(false);
      navigate(`/sst/documentos/${id}`);
    } catch (error) {
      toast.error("Falha ao criar o documento", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={FileText}
        title="QualyFlow SST — Documentos"
        description="Emissão inicial, preenchimento com dados cadastrados, versões e histórico. Laudos e avaliações técnicas exigem validação profissional e não são aprovados automaticamente."
        actions={
          <Button
            type="button"
            variant="glass"
            onClick={() => setRefreshKey((key) => key + 1)}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        }
      />
      <SstSectionNav />

      {companies.length === 0 && !loading ? (
        <Card className="p-6">
          <p className="text-sm font-medium">Nenhuma empresa SST disponível.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Cadastre a empresa na seção Fundação para emitir documentos.
          </p>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="max-w-md space-y-1.5">
              <Label htmlFor="sst-docs-company">Empresa</Label>
              <select
                id="sst-docs-company"
                className={SELECT_CLASS}
                value={selectedCompanyId}
                onChange={(event) => setSelectedCompanyId(event.target.value)}
              >
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
            {canManage && (
              <Button
                type="button"
                variant="glow"
                onClick={() => openCreateDialog()}
                disabled={activeModels.length === 0}
              >
                <Plus className="h-4 w-4" />
                Novo documento
              </Button>
            )}
          </div>

          {activeModels.length === 0 && !loading && (
            <Card className="p-4 text-sm text-muted-foreground">
              Nenhum modelo ativo disponível. Ative ou crie um modelo na Biblioteca.
            </Card>
          )}

          {loading ? (
            <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando documentos...
            </Card>
          ) : documents.length === 0 ? (
            <Card className="p-6">
              <p className="text-sm font-medium">Nenhum documento emitido.</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {canManage
                  ? "Use Novo documento para iniciar um rascunho a partir da biblioteca."
                  : "Seu papel permite consultar documentos; a emissão é feita por administrador ou gestor SST."}
              </p>
            </Card>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {documents.map((document) => (
                <Card key={document.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {document.title}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {document.model_name} • Versão {document.current_version}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Atualizado em{" "}
                        {new Date(document.updated_at).toLocaleString("pt-BR")}
                      </p>
                    </div>
                    <Badge
                      variant={document.status === "aprovado" ? "default" : "outline"}
                    >
                      {SST_DOC_STATUS_LABELS[document.status] ?? document.status}
                    </Badge>
                  </div>
                  <div className="mt-3 flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="glass"
                      onClick={() => navigate(`/sst/documentos/${document.id}`)}
                    >
                      Abrir documento
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Novo documento SST</DialogTitle>
            <DialogDescription>
              Escolha o modelo e os dados cadastrados que alimentarão os campos automáticos.
              O documento nasce como rascunho.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="new-doc-model">Modelo</Label>
              <select
                id="new-doc-model"
                className={SELECT_CLASS}
                value={modelId}
                onChange={(event) => {
                  const id = event.target.value;
                  const next = activeModels.find((model) => model.id === id);
                  setModelId(id);
                  if (next) {
                    setTitle(
                      `${next.name}${selectedCompany ? ` — ${selectedCompany.name}` : ""}`,
                    );
                  }
                }}
              >
                <option value="">Selecione...</option>
                {activeModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-doc-title">Título</Label>
              <Input
                id="new-doc-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="new-doc-unit">Unidade</Label>
                <select
                  id="new-doc-unit"
                  className={SELECT_CLASS}
                  value={unitId}
                  onChange={(event) => setUnitId(event.target.value)}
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
                <Label htmlFor="new-doc-equipment">Equipamento</Label>
                <select
                  id="new-doc-equipment"
                  className={SELECT_CLASS}
                  value={equipmentId}
                  onChange={(event) => setEquipmentId(event.target.value)}
                >
                  <option value="">Não informado</option>
                  {technicalContext.equipment.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-doc-worker">Trabalhador</Label>
              <select
                id="new-doc-worker"
                className={SELECT_CLASS}
                value={workerId}
                onChange={(event) => setWorkerId(event.target.value)}
              >
                <option value="">Não informado</option>
                {technicalContext.workers.map((worker) => (
                  <option key={worker.id} value={worker.id}>
                    {worker.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Os dados do trabalhador, setor, cargo, função, ambiente e atividade alimentam
                automaticamente os campos correspondentes do modelo. Também é possível informar
                setor, cargo, função, ambiente e atividade diretamente.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="new-doc-sector">Setor</Label>
                <select
                  id="new-doc-sector"
                  className={SELECT_CLASS}
                  value={sectorId}
                  onChange={(event) => setSectorId(event.target.value)}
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
                <Label htmlFor="new-doc-environment">Ambiente</Label>
                <select
                  id="new-doc-environment"
                  className={SELECT_CLASS}
                  value={environmentId}
                  onChange={(event) => setEnvironmentId(event.target.value)}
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
                <Label htmlFor="new-doc-position">Cargo</Label>
                <select
                  id="new-doc-position"
                  className={SELECT_CLASS}
                  value={positionId}
                  onChange={(event) => setPositionId(event.target.value)}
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
                <Label htmlFor="new-doc-function">Função</Label>
                <select
                  id="new-doc-function"
                  className={SELECT_CLASS}
                  value={functionId}
                  onChange={(event) => setFunctionId(event.target.value)}
                >
                  <option value="">Não informada</option>
                  {technicalContext.functions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="new-doc-activity">Atividade</Label>
                <select
                  id="new-doc-activity"
                  className={SELECT_CLASS}
                  value={activityId}
                  onChange={(event) => setActivityId(event.target.value)}
                >
                  <option value="">Não informada</option>
                  {technicalContext.activities.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {selectedModel && (
              <p className="flex items-start gap-2 rounded-md border border-border/60 bg-glass/20 p-2 text-xs text-muted-foreground">
                <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                {parseModelFields(selectedModel.fields).length} campo(s) no modelo. Você completará
                os campos manuais na próxima tela.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="glow" onClick={() => void createDocument()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Criar rascunho
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
