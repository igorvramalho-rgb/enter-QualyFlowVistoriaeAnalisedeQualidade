import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  Copy,
  FileText,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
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
  createDocModel,
  fetchDocCategories,
  fetchDocModels,
  parseModelFields,
  SST_APPROVAL_LABELS,
  SST_FIELD_SOURCES,
  updateDocModel,
  type SstDocCategory,
  type SstDocModel,
  type SstFieldDefinition,
} from "@/lib/sst-docs";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";
const TEXTAREA_CLASS =
  "flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

const DEFAULT_FIELD: SstFieldDefinition = {
  key: "empresa",
  label: "Empresa",
  type: "text",
  required: true,
  source: "company.name",
};

interface ModelFormState {
  name: string;
  categoryId: string;
  purpose: string;
  applicability: string;
  legalReferences: string;
  responsibleName: string;
  approvalRequirement: "none" | "manager" | "professional";
  isActive: boolean;
  fields: SstFieldDefinition[];
}

const EMPTY_MODEL_FORM: ModelFormState = {
  name: "",
  categoryId: "",
  purpose: "",
  applicability: "",
  legalReferences: "",
  responsibleName: "",
  approvalRequirement: "manager",
  isActive: true,
  fields: [DEFAULT_FIELD],
};

export default function SstLibrary() {
  const navigate = useNavigate();
  const { isPlatformAdmin, roleFor, loading: accessLoading, hasAccess } = useSstAccess();

  const [companies, setCompanies] = useState<SstCompany[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [categories, setCategories] = useState<SstDocCategory[]>([]);
  const [models, setModels] = useState<SstDocModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [basedOnModelId, setBasedOnModelId] = useState<string | null>(null);
  const [form, setForm] = useState<ModelFormState>(EMPTY_MODEL_FORM);
  const [saving, setSaving] = useState(false);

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

  const loadLibrary = useCallback(async (companyId: string) => {
    setLoading(true);
    try {
      const [categoryRows, modelRows] = await Promise.all([
        fetchDocCategories(),
        fetchDocModels(companyId),
      ]);
      setCategories(categoryRows);
      setModels(modelRows);
    } catch (error) {
      toast.error("Não foi possível carregar a biblioteca", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasAccess) void loadCompanies();
  }, [hasAccess, loadCompanies]);

  useEffect(() => {
    if (selectedCompanyId) void loadLibrary(selectedCompanyId);
  }, [selectedCompanyId, loadLibrary, refreshKey]);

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
          icon={BookOpen}
          title="QualyFlow SST — Biblioteca"
          description="Biblioteca universal de documentos e modelos documentais SST."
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

  const selectedCompany = companies.find((company) => company.id === selectedCompanyId) ?? null;
  const currentRole = selectedCompanyId ? roleFor(selectedCompanyId) : null;
  const canManage =
    isPlatformAdmin || currentRole === "sst_admin" || currentRole === "sst_manager";
  const category = categories.find((item) => item.id === form.categoryId) ?? null;
  const requiresProfessionalCategory = category?.requires_professional_review === true;

  const openModelDialog = (model?: SstDocModel, asCopy = false) => {
    if (!canManage || !selectedCompanyId) return;
    if (model && model.company_id !== null && !asCopy) {
      const parsed = parseModelFields(model.fields);
      setEditingId(model.id);
      setBasedOnModelId(null);
      setForm({
        name: model.name,
        categoryId: model.category_id,
        purpose: model.purpose ?? "",
        applicability: model.applicability ?? "",
        legalReferences: model.legal_references ?? "",
        responsibleName: model.responsible_name ?? "",
        approvalRequirement: model.approval_requirement as ModelFormState["approvalRequirement"],
        isActive: model.is_active,
        fields: parsed.length > 0 ? parsed : [DEFAULT_FIELD],
      });
    } else if (model && asCopy) {
      const parsed = parseModelFields(model.fields);
      const targetCategory = categories.find((item) => item.id === model.category_id);
      const copiedRequirement = targetCategory?.requires_professional_review
        ? "professional"
        : (model.approval_requirement as ModelFormState["approvalRequirement"]);
      setEditingId(null);
      setBasedOnModelId(model.id);
      setForm({
        name: `${model.name} (empresa)`,
        categoryId: model.category_id,
        purpose: model.purpose ?? "",
        applicability: model.applicability ?? "",
        legalReferences: model.legal_references ?? "",
        responsibleName: model.responsible_name ?? "",
        approvalRequirement: copiedRequirement,
        isActive: true,
        fields: parsed.length > 0 ? parsed : [DEFAULT_FIELD],
      });
    } else {
      setEditingId(null);
      setBasedOnModelId(null);
      setForm({
        ...EMPTY_MODEL_FORM,
        categoryId: categories[0]?.id ?? "",
        fields: [{ ...DEFAULT_FIELD }],
      });
    }
    setDialogOpen(true);
  };

  const updateField = (index: number, patch: Partial<SstFieldDefinition>) => {
    setForm((current) => ({
      ...current,
      fields: current.fields.map((field, i) => (i === index ? { ...field, ...patch } : field)),
    }));
  };

  const addField = () => {
    setForm((current) => {
      let number = current.fields.length + 1;
      let key = `campo_${number}`;
      while (current.fields.some((field) => field.key === key)) {
        number += 1;
        key = `campo_${number}`;
      }
      return {
        ...current,
        fields: [
          ...current.fields,
          { key, label: "", type: "text", required: false, source: "manual" },
        ],
      };
    });
  };

  const removeField = (index: number) => {
    setForm((current) => ({
      ...current,
      fields: current.fields.filter((_, i) => i !== index),
    }));
  };

  const saveModel = async () => {
    if (!selectedCompanyId) return;
    if (!form.name.trim()) {
      toast.warning("Informe o nome do modelo.");
      return;
    }
    if (!form.categoryId) {
      toast.warning("Selecione uma categoria.");
      return;
    }
    const cleanedFields = form.fields
      .map((field) => ({
        ...field,
        key: field.key.trim(),
        label: field.label.trim(),
      }))
      .filter((field) => field.key && field.label);
    if (cleanedFields.length === 0) {
      toast.warning("Adicione ao menos um campo ao modelo.");
      return;
    }
    const uniqueKeys = new Set(cleanedFields.map((field) => field.key));
    if (uniqueKeys.size !== cleanedFields.length) {
      toast.warning("As chaves dos campos precisam ser únicas.");
      return;
    }
    const approvalRequirement = requiresProfessionalCategory
      ? "professional"
      : form.approvalRequirement;

    setSaving(true);
    try {
      if (editingId) {
        await updateDocModel(editingId, {
          categoryId: form.categoryId,
          name: form.name,
          purpose: form.purpose,
          fields: cleanedFields,
          applicability: form.applicability,
          legalReferences: form.legalReferences,
          responsibleName: form.responsibleName,
          approvalRequirement,
          isActive: form.isActive,
        });
        toast.success("Modelo atualizado");
      } else {
        await createDocModel({
          companyId: selectedCompanyId,
          categoryId: form.categoryId,
          name: form.name,
          purpose: form.purpose,
          fields: cleanedFields,
          applicability: form.applicability,
          legalReferences: form.legalReferences,
          responsibleName: form.responsibleName,
          approvalRequirement,
          isActive: form.isActive,
          basedOnModelId,
        });
        toast.success(basedOnModelId ? "Modelo personalizado para a empresa" : "Modelo criado");
      }
      setDialogOpen(false);
      await loadLibrary(selectedCompanyId);
    } catch (error) {
      toast.error("Falha ao salvar o modelo", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={BookOpen}
        title="QualyFlow SST — Biblioteca universal"
        description="Modelos universais organizados por categoria. Referências legais e obrigações não são presumidas: cada empresa personaliza, quando necessário, e define responsáveis e aprovação."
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

      {loading && companies.length === 0 ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando biblioteca...
        </Card>
      ) : companies.length === 0 ? (
        <Card className="p-6">
          <p className="text-sm font-medium">Nenhuma empresa SST disponível.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Cadastre a empresa na seção Fundação para usar a biblioteca.
          </p>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="max-w-md space-y-1.5">
              <Label htmlFor="sst-library-company">Empresa</Label>
              <select
                id="sst-library-company"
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
            {canManage && selectedCompany && (
              <Button type="button" variant="glow" onClick={() => openModelDialog()}>
                <Plus className="h-4 w-4" />
                Novo modelo
              </Button>
            )}
          </div>

          {selectedCompany && (
            <p className="text-xs text-muted-foreground">
              Empresa selecionada: <strong className="text-foreground">{selectedCompany.name}</strong>. Modelos
              universais podem ser personalizados para a empresa sem alterar o original.
            </p>
          )}

          {loading ? (
            <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando modelos...
            </Card>
          ) : (
            <div className="space-y-5">
              {categories.map((cat) => {
                const list = models.filter((model) => model.category_id === cat.id);
                return (
                  <section key={cat.id} className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-foreground">{cat.name}</h2>
                      {cat.requires_professional_review && (
                        <Badge variant="destructive" className="gap-1">
                          <ShieldAlert className="h-3 w-3" />
                          Exige validação profissional
                        </Badge>
                      )}
                      <span className="text-xs text-muted-foreground">{list.length} modelo(s)</span>
                    </div>
                    {cat.description && (
                      <p className="max-w-3xl text-xs text-muted-foreground">{cat.description}</p>
                    )}
                    {list.length === 0 ? (
                      <Card className="p-4 text-xs text-muted-foreground">
                        Nenhum modelo cadastrado nesta categoria.
                      </Card>
                    ) : (
                      <div className="grid gap-3 lg:grid-cols-2">
                        {list.map((model) => {
                          const isCompanyModel = model.company_id !== null;
                          const fieldCount = parseModelFields(model.fields).length;
                          return (
                            <Card key={model.id} className="flex flex-col p-4">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-foreground">{model.name}</p>
                                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                    <Badge variant={isCompanyModel ? "default" : "secondary"}>
                                      {isCompanyModel ? "Empresa" : "Universal"}
                                    </Badge>
                                    <Badge variant="outline">
                                      {SST_APPROVAL_LABELS[model.approval_requirement] ??
                                        model.approval_requirement}
                                    </Badge>
                                    {!model.is_active && <Badge variant="outline">Inativo</Badge>}
                                  </div>
                                </div>
                              </div>
                              {model.purpose && (
                                <p className="mt-3 text-xs text-muted-foreground">{model.purpose}</p>
                              )}
                              <dl className="mt-3 space-y-1 text-xs text-muted-foreground">
                                <div>
                                  <span className="font-medium text-foreground">Campos:</span>{" "}
                                  {fieldCount}
                                </div>
                                <div>
                                  <span className="font-medium text-foreground">Responsável:</span>{" "}
                                  {model.responsible_name || "Não definido"}
                                </div>
                                <div>
                                  <span className="font-medium text-foreground">Referências legais:</span>{" "}
                                  {model.legal_references || "Não informadas — verificar aplicabilidade"}
                                </div>
                              </dl>
                              <div className="mt-4 flex flex-wrap gap-2">
                                {canManage && model.is_active && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="glow"
                                    onClick={() =>
                                      navigate(
                                        `/sst/documentos?modelo=${model.id}&empresa=${selectedCompanyId}`,
                                      )
                                    }
                                  >
                                    <FileText className="h-3.5 w-3.5" />
                                    Emitir
                                  </Button>
                                )}
                                {canManage && !isCompanyModel && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="glass"
                                    onClick={() => openModelDialog(model, true)}
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                    Personalizar
                                  </Button>
                                )}
                                {canManage && isCompanyModel && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="glass"
                                    onClick={() => openModelDialog(model)}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    Editar
                                  </Button>
                                )}
                              </div>
                            </Card>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Editar modelo documental" : "Novo modelo documental"}
            </DialogTitle>
            <DialogDescription>
              {basedOnModelId
                ? "Cópia personalizada da empresa; o modelo universal permanece inalterado."
                : "Modelo da empresa selecionada. Os campos alimentam o motor documental."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="model-name">Nome do modelo</Label>
                <Input
                  id="model-name"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="model-category">Categoria</Label>
                <select
                  id="model-category"
                  className={SELECT_CLASS}
                  value={form.categoryId}
                  onChange={(event) => {
                    const nextId = event.target.value;
                    const nextCategory = categories.find((item) => item.id === nextId);
                    setForm({
                      ...form,
                      categoryId: nextId,
                      approvalRequirement: nextCategory?.requires_professional_review
                        ? "professional"
                        : form.approvalRequirement === "professional"
                          ? "manager"
                          : form.approvalRequirement,
                    });
                  }}
                >
                  <option value="">Selecione...</option>
                  {categories.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="model-approval">Requisito de aprovação</Label>
                <select
                  id="model-approval"
                  className={SELECT_CLASS}
                  value={form.approvalRequirement}
                  disabled={requiresProfessionalCategory}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      approvalRequirement: event.target.value as ModelFormState["approvalRequirement"],
                    })
                  }
                >
                  <option value="none">Sem aprovação configurada</option>
                  <option value="manager">Aprovação por gestor SST</option>
                  <option value="professional">Validação profissional obrigatória</option>
                </select>
              </div>
              {requiresProfessionalCategory && (
                <p className="sm:col-span-2 flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Esta categoria exige validação profissional; o sistema não registrará aprovação automática destes documentos.
                </p>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="model-responsible">Responsável</Label>
                <Input
                  id="model-responsible"
                  value={form.responsibleName}
                  onChange={(event) => setForm({ ...form, responsibleName: event.target.value })}
                  placeholder="Ex.: Responsável definido pela empresa"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="model-active">Situação</Label>
                <select
                  id="model-active"
                  className={SELECT_CLASS}
                  value={form.isActive ? "ativa" : "inativa"}
                  onChange={(event) => setForm({ ...form, isActive: event.target.value === "ativa" })}
                >
                  <option value="ativa">Ativo</option>
                  <option value="inativa">Inativo</option>
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="model-purpose">Finalidade</Label>
                <textarea
                  id="model-purpose"
                  className={TEXTAREA_CLASS}
                  value={form.purpose}
                  onChange={(event) => setForm({ ...form, purpose: event.target.value })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="model-applicability">Aplicabilidade</Label>
                <textarea
                  id="model-applicability"
                  className={TEXTAREA_CLASS}
                  value={form.applicability}
                  onChange={(event) => setForm({ ...form, applicability: event.target.value })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="model-legal">Referências legais</Label>
                <textarea
                  id="model-legal"
                  className={TEXTAREA_CLASS}
                  value={form.legalReferences}
                  onChange={(event) => setForm({ ...form, legalReferences: event.target.value })}
                  placeholder="Opcional. Informe apenas referências verificadas para a realidade da empresa."
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-foreground">Campos do modelo</p>
                  <p className="text-xs text-muted-foreground">
                    Campos automáticos usam o cadastro técnico; os manuais são preenchidos na emissão.
                  </p>
                </div>
                <Button type="button" size="sm" variant="glass" onClick={addField}>
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar campo
                </Button>
              </div>
              {form.fields.length === 0 ? (
                <Card className="p-4 text-xs text-muted-foreground">
                  Nenhum campo. Adicione ao menos um campo.
                </Card>
              ) : (
                <div className="space-y-2">
                  {form.fields.map((field, index) => (
                    <div key={index} className="rounded-lg border border-border/60 p-3">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor={`field-label-${index}`}>Rótulo</Label>
                          <Input
                            id={`field-label-${index}`}
                            value={field.label}
                            onChange={(event) => updateField(index, { label: event.target.value })}
                            placeholder="Ex.: Objetivo"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`field-key-${index}`}>Chave técnica</Label>
                          <Input
                            id={`field-key-${index}`}
                            value={field.key}
                            onChange={(event) => updateField(index, { key: event.target.value })}
                            placeholder="Ex.: objetivo"
                          />
                        </div>
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        <div className="space-y-1">
                          <Label htmlFor={`field-type-${index}`}>Tipo</Label>
                          <select
                            id={`field-type-${index}`}
                            className={SELECT_CLASS}
                            value={field.type}
                            onChange={(event) =>
                              updateField(index, {
                                type: event.target.value as SstFieldDefinition["type"],
                              })
                            }
                          >
                            <option value="text">Texto curto</option>
                            <option value="textarea">Texto longo</option>
                            <option value="date">Data</option>
                            <option value="number">Número</option>
                          </select>
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <Label htmlFor={`field-source-${index}`}>Origem do preenchimento</Label>
                          <select
                            id={`field-source-${index}`}
                            className={SELECT_CLASS}
                            value={field.source ?? "manual"}
                            onChange={(event) => updateField(index, { source: event.target.value })}
                          >
                            {SST_FIELD_SOURCES.map((source) => (
                              <option key={source.value} value={source.value}>
                                {source.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          <input
                            type="checkbox"
                            checked={field.required === true}
                            onChange={(event) =>
                              updateField(index, { required: event.target.checked })
                            }
                          />
                          Campo obrigatório
                        </label>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => removeField(index)}
                        >
                          Remover campo
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="glow" onClick={() => void saveModel()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar modelo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
