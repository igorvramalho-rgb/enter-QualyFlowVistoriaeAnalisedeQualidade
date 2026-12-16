import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ClipboardCheck,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
} from "lucide-react";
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
import type { SstUnit } from "@/lib/sst";
import {
  INSPECTION_STATUS_LABELS,
  ITEM_RESULT_LABELS,
  NC_STATUS_LABELS,
  createChecklistTemplate,
  createInspection,
  createNonconformity,
  fetchChecklistTemplates,
  fetchInspectionItems,
  fetchInspectionPhotos,
  fetchInspections,
  fetchNonconformities,
  inspectionPhotoUrl,
  parseChecklistItems,
  updateChecklistTemplate,
  updateInspection,
  updateInspectionItem,
  updateNonconformityStatus,
  uploadInspectionPhoto,
  type ChecklistItemDefinition,
  type SstChecklistTemplate,
  type SstInspection,
  type SstInspectionItem,
  type SstInspectionPhoto,
  type SstNonconformity,
} from "@/lib/sst-operations";
import { QuickActionDialog } from "@/pages/sst/operations/QuickActionDialog";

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

interface TemplateForm {
  id: string | null;
  name: string;
  description: string;
  labels: string[];
  active: boolean;
}

const EMPTY_TEMPLATE: TemplateForm = {
  id: null,
  name: "",
  description: "",
  labels: [""],
  active: true,
};

interface NcForm {
  title: string;
  description: string;
  severity: string;
  responsible: string;
  dueDate: string;
  unitId: string;
  inspectionId: string | null;
  inspectionItemId: string | null;
}

const EMPTY_NC: NcForm = {
  title: "",
  description: "",
  severity: "media",
  responsible: "",
  dueDate: "",
  unitId: "",
  inspectionId: null,
  inspectionItemId: null,
};

export function OpsInspections({
  companyId,
  units,
  canManage,
  canOperate,
  refreshKey,
}: {
  companyId: string;
  units: SstUnit[];
  canManage: boolean;
  canOperate: boolean;
  refreshKey: number;
}) {
  const [templates, setTemplates] = useState<SstChecklistTemplate[]>([]);
  const [inspections, setInspections] = useState<SstInspection[]>([]);
  const [ncs, setNcs] = useState<SstNonconformity[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [templateDialog, setTemplateDialog] = useState(false);
  const [templateForm, setTemplateForm] = useState<TemplateForm>(EMPTY_TEMPLATE);

  const [inspectionDialog, setInspectionDialog] = useState(false);
  const [inspectionForm, setInspectionForm] = useState({
    title: "",
    unitId: "",
    templateId: "",
    inspector: "",
    date: new Date().toISOString().slice(0, 10),
    notes: "",
  });

  const [detail, setDetail] = useState<SstInspection | null>(null);
  const [detailItems, setDetailItems] = useState<SstInspectionItem[]>([]);
  const [detailPhotos, setDetailPhotos] = useState<SstInspectionPhoto[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [detailNotes, setDetailNotes] = useState("");
  const [busyPhoto, setBusyPhoto] = useState(false);

  const [ncDialog, setNcDialog] = useState(false);
  const [ncForm, setNcForm] = useState<NcForm>(EMPTY_NC);
  const [busyNcId, setBusyNcId] = useState<string | null>(null);
  const [actionOrigin, setActionOrigin] = useState<{ id: string; title: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [templateRows, inspectionRows, ncRows] = await Promise.all([
        fetchChecklistTemplates(companyId),
        fetchInspections(companyId),
        fetchNonconformities(companyId),
      ]);
      setTemplates(templateRows);
      setInspections(inspectionRows);
      setNcs(ncRows);
    } catch (error) {
      toast.error("Não foi possível carregar inspeções", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const loadPhotos = async (inspectionId: string) => {
    const photos = await fetchInspectionPhotos(inspectionId);
    setDetailPhotos(photos);
    const entries = await Promise.all(
      photos.map(async (photo) => [photo.storage_path, await inspectionPhotoUrl(photo.storage_path)] as const),
    );
    setPhotoUrls(
      Object.fromEntries(entries.filter((entry): entry is [string, string] => Boolean(entry[1]))),
    );
  };

  const openTemplate = (template?: SstChecklistTemplate) => {
    setTemplateForm(
      template
        ? {
            id: template.id,
            name: template.name,
            description: template.description ?? "",
            labels: parseChecklistItems(template.items).map((item) => item.label),
            active: template.is_active,
          }
        : { ...EMPTY_TEMPLATE, labels: [""] },
    );
    setTemplateDialog(true);
  };

  const setTemplateLabel = (index: number, label: string) => {
    setTemplateForm((current) => ({
      ...current,
      labels: current.labels.map((value, i) => (i === index ? label : value)),
    }));
  };

  const saveTemplate = async () => {
    const labels = templateForm.labels.map((label) => label.trim()).filter(Boolean);
    if (!templateForm.name.trim() || labels.length === 0) {
      toast.warning("Informe o nome e ao menos um item do checklist.");
      return;
    }
    const items: ChecklistItemDefinition[] = labels.map((label, index) => ({
      key: `item_${index + 1}`,
      label,
    }));
    setSaving(true);
    try {
      if (templateForm.id) {
        await updateChecklistTemplate(templateForm.id, {
          name: templateForm.name,
          description: templateForm.description,
          items,
          isActive: templateForm.active,
        });
        toast.success("Modelo de checklist atualizado");
      } else {
        await createChecklistTemplate({
          companyId,
          name: templateForm.name,
          description: templateForm.description,
          items,
        });
        toast.success("Modelo de checklist criado");
      }
      setTemplateDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o checklist", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openInspectionDialog = () => {
    const firstTemplate = templates.find((template) => template.is_active);
    setInspectionForm({
      title: firstTemplate?.name ?? "",
      unitId: "",
      templateId: firstTemplate?.id ?? "",
      inspector: "",
      date: new Date().toISOString().slice(0, 10),
      notes: "",
    });
    setInspectionDialog(true);
  };

  const saveInspection = async () => {
    if (!inspectionForm.title.trim()) {
      toast.warning("Informe o título da inspeção.");
      return;
    }
    const template = templates.find((item) => item.id === inspectionForm.templateId);
    if (!template) {
      toast.warning("Selecione um modelo de checklist.");
      return;
    }
    const items = parseChecklistItems(template.items);
    if (items.length === 0) {
      toast.warning("O modelo selecionado não possui itens.");
      return;
    }
    setSaving(true);
    try {
      const created = await createInspection({
        companyId,
        unitId: inspectionForm.unitId || null,
        templateId: template?.id ?? null,
        title: inspectionForm.title,
        inspectorName: inspectionForm.inspector,
        inspectionDate: inspectionForm.date,
        notes: inspectionForm.notes,
        items,
      });
      toast.success("Inspeção criada");
      setInspectionDialog(false);
      await load();
      await openDetail(created);
    } catch (error) {
      toast.error("Falha ao criar a inspeção", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openDetail = async (inspection: SstInspection) => {
    setDetail(inspection);
    setDetailNotes(inspection.notes ?? "");
    try {
      const items = await fetchInspectionItems(inspection.id);
      setDetailItems(items);
      await loadPhotos(inspection.id);
    } catch (error) {
      toast.error("Não foi possível carregar a inspeção", { description: errorMessage(error) });
    }
  };

  const setItemResult = (id: string, result: string) => {
    setDetailItems((current) =>
      current.map((item) => (item.id === id ? { ...item, result } : item)),
    );
  };

  const setItemNotes = (id: string, notes: string) => {
    setDetailItems((current) =>
      current.map((item) => (item.id === id ? { ...item, notes } : item)),
    );
  };

  const saveInspectionDetail = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      for (const item of detailItems) {
        await updateInspectionItem(item.id, { result: item.result, notes: item.notes });
      }
      await updateInspection(detail.id, { notes: detailNotes });
      toast.success("Inspeção salva");
      await load();
      setDetail({ ...detail, notes: detailNotes || null });
    } catch (error) {
      toast.error("Falha ao salvar a inspeção", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const concludeInspection = async () => {
    if (!detail) return;
    if (detailItems.some((item) => item.result === "pendente")) {
      toast.warning("Classifique todos os itens antes de concluir.");
      return;
    }
    setSaving(true);
    try {
      for (const item of detailItems) {
        await updateInspectionItem(item.id, { result: item.result, notes: item.notes });
      }
      await updateInspection(detail.id, { status: "concluida", notes: detailNotes });
      toast.success("Inspeção concluída");
      await load();
      setDetail({ ...detail, status: "concluida", notes: detailNotes || null });
    } catch (error) {
      toast.error("Falha ao concluir a inspeção", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (file: File, itemId?: string) => {
    if (!detail) return;
    if (!file.type.startsWith("image/")) {
      toast.warning("Envie uma imagem.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.warning("A imagem deve ter no máximo 10 MB.");
      return;
    }
    setBusyPhoto(true);
    try {
      await uploadInspectionPhoto({
        companyId,
        inspectionId: detail.id,
        inspectionItemId: itemId ?? null,
        file,
      });
      toast.success("Evidência enviada");
      await loadPhotos(detail.id);
    } catch (error) {
      toast.error("Falha ao enviar a evidência", { description: errorMessage(error) });
    } finally {
      setBusyPhoto(false);
    }
  };

  const openNc = (item?: SstInspectionItem) => {
    setNcForm(
      item && detail
        ? {
            title: `Não conformidade: ${item.label}`,
            description: item.notes ?? "",
            severity: "media",
            responsible: "",
            dueDate: "",
            unitId: detail.unit_id ?? "",
            inspectionId: detail.id,
            inspectionItemId: item.id,
          }
        : { ...EMPTY_NC, unitId: detail?.unit_id ?? "" },
    );
    setNcDialog(true);
  };

  const saveNc = async () => {
    if (!ncForm.title.trim()) {
      toast.warning("Informe o título da não conformidade.");
      return;
    }
    setSaving(true);
    try {
      await createNonconformity({
        companyId,
        unitId: ncForm.unitId || null,
        inspectionId: ncForm.inspectionId,
        inspectionItemId: ncForm.inspectionItemId,
        title: ncForm.title,
        description: ncForm.description,
        severity: ncForm.severity,
        responsibleName: ncForm.responsible,
        dueDate: ncForm.dueDate || null,
      });
      toast.success("Não conformidade registrada");
      setNcDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao registrar a não conformidade", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const changeNcStatus = async (nc: SstNonconformity, status: string) => {
    setBusyNcId(nc.id);
    try {
      await updateNonconformityStatus(nc.id, status);
      toast.success("Não conformidade atualizada");
      await load();
    } catch (error) {
      toast.error("Falha ao atualizar a não conformidade", { description: errorMessage(error) });
    } finally {
      setBusyNcId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Tabs defaultValue="inspecoes" className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="inspecoes">Inspeções</TabsTrigger>
          <TabsTrigger value="modelos">Modelos de checklist</TabsTrigger>
          <TabsTrigger value="nao-conformidades">Não conformidades</TabsTrigger>
        </TabsList>

        <TabsContent value="inspecoes" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{inspections.length} inspeção(ões).</p>
            {canOperate && (
              <Button type="button" variant="glow" onClick={openInspectionDialog}>
                <Plus className="h-4 w-4" />
                Nova inspeção
              </Button>
            )}
          </div>
          {loading ? (
            <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando inspeções...
            </Card>
          ) : inspections.length === 0 ? (
            <Card className="p-6 text-sm text-muted-foreground">
              Nenhuma inspeção registrada.
            </Card>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {inspections.map((inspection) => (
                <Card key={inspection.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{inspection.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {dateLabel(inspection.inspection_date)}
                        {inspection.inspector_name ? ` • ${inspection.inspector_name}` : ""}
                      </p>
                    </div>
                    <Badge variant={inspection.status === "concluida" ? "default" : "outline"}>
                      {INSPECTION_STATUS_LABELS[inspection.status] ?? inspection.status}
                    </Badge>
                  </div>
                  <div className="mt-3 flex justify-end">
                    <Button type="button" size="sm" variant="glass" onClick={() => void openDetail(inspection)}>
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      Abrir
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="modelos" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{templates.length} modelo(s) de checklist.</p>
            {canManage && (
              <Button type="button" variant="glow" onClick={() => openTemplate()}>
                <Plus className="h-4 w-4" />
                Novo modelo
              </Button>
            )}
          </div>
          {templates.length === 0 ? (
            <Card className="p-6 text-sm text-muted-foreground">
              Nenhum modelo cadastrado. Crie um checklist reutilizável.
            </Card>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {templates.map((template) => (
                <Card key={template.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{template.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {parseChecklistItems(template.items).length} item(ns)
                      </p>
                      {template.description && (
                        <p className="mt-2 text-xs text-muted-foreground">{template.description}</p>
                      )}
                    </div>
                    <Badge variant={template.is_active ? "default" : "outline"}>
                      {template.is_active ? "Ativo" : "Inativo"}
                    </Badge>
                  </div>
                  {canManage && (
                    <div className="mt-3 flex justify-end">
                      <Button type="button" size="sm" variant="glass" onClick={() => openTemplate(template)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Editar
                      </Button>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="nao-conformidades" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{ncs.length} não conformidade(s).</p>
            {canOperate && (
              <Button type="button" variant="glow" onClick={() => openNc()}>
                <Plus className="h-4 w-4" />
                Nova não conformidade
              </Button>
            )}
          </div>
          {ncs.length === 0 ? (
            <Card className="p-6 text-sm text-muted-foreground">
              Nenhuma não conformidade registrada.
            </Card>
          ) : (
            <div className="space-y-2">
              {ncs.map((nc) => (
                <Card key={nc.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{nc.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Severidade: {nc.severity}
                        {nc.responsible_name ? ` • Responsável: ${nc.responsible_name}` : ""}
                        {nc.due_date ? ` • Prazo: ${dateLabel(nc.due_date)}` : ""}
                      </p>
                      {nc.description && (
                        <p className="mt-2 text-xs text-muted-foreground">{nc.description}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{NC_STATUS_LABELS[nc.status] ?? nc.status}</Badge>
                      {canOperate && (
                        <select
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                          value={nc.status}
                          disabled={busyNcId === nc.id}
                          onChange={(event) => void changeNcStatus(nc, event.target.value)}
                        >
                          <option value="aberta">Aberta</option>
                          <option value="em_andamento">Em andamento</option>
                          <option value="resolvida">Resolvida</option>
                          <option value="cancelada">Cancelada</option>
                        </select>
                      )}
                      {canManage && (
                        <Button type="button" size="sm" variant="glass" onClick={() => setActionOrigin({ id: nc.id, title: nc.title })}>
                          Criar ação
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={templateDialog} onOpenChange={setTemplateDialog}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{templateForm.id ? "Editar modelo de checklist" : "Novo modelo de checklist"}</DialogTitle>
            <DialogDescription>
              O modelo é reutilizável; ao iniciar uma inspeção, os itens são copiados para o registro.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="checklist-name">Nome</Label>
              <Input id="checklist-name" value={templateForm.name} onChange={(event) => setTemplateForm({ ...templateForm, name: event.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="checklist-description">Descrição</Label>
              <textarea id="checklist-description" className={TEXTAREA_CLASS} value={templateForm.description} onChange={(event) => setTemplateForm({ ...templateForm, description: event.target.value })} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Itens</Label>
              <Button type="button" size="sm" variant="glass" onClick={() => setTemplateForm({ ...templateForm, labels: [...templateForm.labels, ""] })}>
                <Plus className="h-3.5 w-3.5" />
                Item
              </Button>
            </div>
            <div className="space-y-2">
              {templateForm.labels.map((label, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    value={label}
                    placeholder={`Item ${index + 1}`}
                    onChange={(event) => setTemplateLabel(index, event.target.value)}
                  />
                  <Button type="button" size="sm" variant="ghost" onClick={() => setTemplateForm({ ...templateForm, labels: templateForm.labels.filter((_, i) => i !== index) })}>
                    Remover
                  </Button>
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label>Situação</Label>
              <select className={SELECT_CLASS} value={templateForm.active ? "ativa" : "inativa"} onChange={(event) => setTemplateForm({ ...templateForm, active: event.target.value === "ativa" })}>
                <option value="ativa">Ativo</option>
                <option value="inativa">Inativo</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setTemplateDialog(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void saveTemplate()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={inspectionDialog} onOpenChange={setInspectionDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Nova inspeção</DialogTitle>
            <DialogDescription>Os itens do modelo serão copiados para este registro.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="inspection-template">Modelo</Label>
              <select
                id="inspection-template"
                className={SELECT_CLASS}
                value={inspectionForm.templateId}
                onChange={(event) => {
                  const template = templates.find((item) => item.id === event.target.value);
                  setInspectionForm({
                    ...inspectionForm,
                    templateId: event.target.value,
                    title: template?.name ?? inspectionForm.title,
                  });
                }}
              >
                <option value="">Sem modelo</option>
                {templates.filter((template) => template.is_active).map((template) => (
                  <option key={template.id} value={template.id}>{template.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inspection-title">Título</Label>
              <Input id="inspection-title" value={inspectionForm.title} onChange={(event) => setInspectionForm({ ...inspectionForm, title: event.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="inspection-date">Data</Label>
                <Input id="inspection-date" type="date" value={inspectionForm.date} onChange={(event) => setInspectionForm({ ...inspectionForm, date: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inspection-unit">Unidade</Label>
                <select id="inspection-unit" className={SELECT_CLASS} value={inspectionForm.unitId} onChange={(event) => setInspectionForm({ ...inspectionForm, unitId: event.target.value })}>
                  <option value="">Empresa</option>
                  {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inspection-inspector">Responsável pela inspeção</Label>
              <Input id="inspection-inspector" value={inspectionForm.inspector} onChange={(event) => setInspectionForm({ ...inspectionForm, inspector: event.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inspection-notes">Observações</Label>
              <textarea id="inspection-notes" className={TEXTAREA_CLASS} value={inspectionForm.notes} onChange={(event) => setInspectionForm({ ...inspectionForm, notes: event.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setInspectionDialog(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void saveInspection()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Criar inspeção
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={detail !== null} onOpenChange={(open) => { if (!open) setDetail(null); }}>
        <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle>{detail.title}</DialogTitle>
                <DialogDescription>
                  {dateLabel(detail.inspection_date)} • {INSPECTION_STATUS_LABELS[detail.status] ?? detail.status}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="inspection-detail-notes">Observações da inspeção</Label>
                  <textarea id="inspection-detail-notes" className={TEXTAREA_CLASS} value={detailNotes} disabled={!canOperate} onChange={(event) => setDetailNotes(event.target.value)} />
                </div>
                <div className="space-y-3">
                  {detailItems.map((item) => {
                    const itemPhotos = detailPhotos.filter((photo) => photo.inspection_item_id === item.id);
                    return (
                      <div key={item.id} className="rounded-lg border border-border/60 p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="text-sm font-medium text-foreground">{item.label}</p>
                          <Badge variant={item.result === "nao_conforme" ? "destructive" : "outline"}>
                            {ITEM_RESULT_LABELS[item.result] ?? item.result}
                          </Badge>
                        </div>
                        <div className="mt-2 grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)]">
                          <select
                            className={SELECT_CLASS}
                            value={item.result}
                            disabled={!canOperate}
                            onChange={(event) => setItemResult(item.id, event.target.value)}
                          >
                            <option value="pendente">Pendente</option>
                            <option value="conforme">Conforme</option>
                            <option value="nao_conforme">Não conforme</option>
                            <option value="na">Não aplicável</option>
                          </select>
                          <Input
                            value={item.notes ?? ""}
                            disabled={!canOperate}
                            placeholder="Observação do item"
                            onChange={(event) => setItemNotes(item.id, event.target.value)}
                          />
                        </div>
                        {canOperate && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-2 py-1 text-xs">
                              <ImagePlus className="h-3.5 w-3.5" />
                              {busyPhoto ? "Enviando..." : "Evidência"}
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={busyPhoto}
                                onChange={(event) => {
                                  const file = event.target.files?.[0];
                                  if (file) void uploadPhoto(file, item.id);
                                  event.target.value = "";
                                }}
                              />
                            </label>
                            {item.result === "nao_conforme" && (
                              <Button type="button" size="sm" variant="glass" onClick={() => openNc(item)}>
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Criar não conformidade
                              </Button>
                            )}
                          </div>
                        )}
                        {itemPhotos.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {itemPhotos.map((photo) => (
                              <a key={photo.id} href={photoUrls[photo.storage_path] ?? "#"} target="_blank" rel="noreferrer" className="text-xs text-primary underline">
                                {photo.file_name}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {canOperate && (
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" variant="glass" onClick={() => void saveInspectionDetail()} disabled={saving}>
                      Salvar inspeção
                    </Button>
                    {detail.status !== "concluida" && (
                      <Button type="button" variant="glow" onClick={() => void concludeInspection()} disabled={saving}>
                        Concluir inspeção
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={ncDialog} onOpenChange={setNcDialog}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Não conformidade</DialogTitle>
            <DialogDescription>
              Registro integrado à inspeção e ao plano de ação da empresa.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="nc-title">Título</Label>
              <Input id="nc-title" value={ncForm.title} onChange={(event) => setNcForm({ ...ncForm, title: event.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nc-description">Descrição</Label>
              <textarea id="nc-description" className={TEXTAREA_CLASS} value={ncForm.description} onChange={(event) => setNcForm({ ...ncForm, description: event.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="nc-severity">Severidade</Label>
                <select id="nc-severity" className={SELECT_CLASS} value={ncForm.severity} onChange={(event) => setNcForm({ ...ncForm, severity: event.target.value })}>
                  <option value="baixa">Baixa</option>
                  <option value="media">Média</option>
                  <option value="alta">Alta</option>
                  <option value="critica">Crítica</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nc-unit">Unidade</Label>
                <select id="nc-unit" className={SELECT_CLASS} value={ncForm.unitId} onChange={(event) => setNcForm({ ...ncForm, unitId: event.target.value })}>
                  <option value="">Empresa</option>
                  {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nc-responsible">Responsável</Label>
                <Input id="nc-responsible" value={ncForm.responsible} onChange={(event) => setNcForm({ ...ncForm, responsible: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nc-due">Prazo</Label>
                <Input id="nc-due" type="date" value={ncForm.dueDate} onChange={(event) => setNcForm({ ...ncForm, dueDate: event.target.value })} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setNcDialog(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void saveNc()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QuickActionDialog
        open={actionOrigin !== null}
        onOpenChange={(open) => { if (!open) setActionOrigin(null); }}
        companyId={companyId}
        defaults={actionOrigin ? { originType: "nonconformity", originId: actionOrigin.id, title: `Ação: ${actionOrigin.title}` } : null}
        onSaved={() => void load()}
      />
    </div>
  );
}
