import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  ExternalLink,
  FileText,
  History,
  Link2,
  Loader2,
  Paperclip,
  Plus,
  Search,
  Settings2,
} from "lucide-react";
import { Link } from "react-router-dom";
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
import { fetchDocuments, SST_DOC_STATUS_LABELS, type SstDocument } from "@/lib/sst-docs";
import { fetchEmergencyPlans } from "@/lib/sst-emergency";
import {
  createDocumentLink,
  fetchDocumentControls,
  fetchDocumentLinks,
  upsertDocumentControl,
  type SstDocumentControl,
  type SstDocumentLink,
} from "@/lib/sst-reports";
import {
  fetchIncidents,
  fetchInspections,
  fetchPgrPlans,
  fetchRisks,
  fetchTrainings,
} from "@/lib/sst-operations";
import { fetchTechnicalReports } from "@/lib/sst-reports";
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

function isDueSoon(value: string | null): boolean {
  if (!value) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${value}T12:00:00`);
  const days = Math.round((due.getTime() - today.getTime()) / 86400000);
  return days <= 30;
}

interface EntityOption {
  id: string;
  label: string;
}

const LINK_TYPES: { value: string; label: string }[] = [
  { value: "technical_report", label: "Laudo / avaliação técnica" },
  { value: "emergency_plan", label: "Plano de emergência" },
  { value: "inspection", label: "Inspeção" },
  { value: "incident", label: "Acidente / incidente" },
  { value: "risk", label: "Risco" },
  { value: "pgr_plan", label: "PGR" },
  { value: "training", label: "Treinamento" },
];

export function OpsAdvancedDocs({
  companyId,
  canManage,
  canOperate,
  refreshKey,
}: {
  companyId: string;
  canManage: boolean;
  canOperate: boolean;
  refreshKey: number;
}) {
  const { profile } = useAuth();
  const [documents, setDocuments] = useState<SstDocument[]>([]);
  const [controls, setControls] = useState<SstDocumentControl[]>([]);
  const [links, setLinks] = useState<SstDocumentLink[]>([]);
  const [entities, setEntities] = useState<Record<string, EntityOption[]>>({});
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [expiryFilter, setExpiryFilter] = useState("");
  const [controlDocument, setControlDocument] = useState<SstDocument | null>(null);
  const [expiresAt, setExpiresAt] = useState("");
  const [reviewDueAt, setReviewDueAt] = useState("");
  const [controlNotes, setControlNotes] = useState("");
  const [attachmentDocument, setAttachmentDocument] = useState<SstDocument | null>(null);
  const [linkDocument, setLinkDocument] = useState<SstDocument | null>(null);
  const [linkType, setLinkType] = useState("technical_report");
  const [linkEntityId, setLinkEntityId] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [docRows, controlRows, linkRows, reports, emergencyPlans, inspections, incidents, risks, pgrPlans, trainings] =
        await Promise.all([
          fetchDocuments(companyId),
          fetchDocumentControls(companyId),
          fetchDocumentLinks(companyId),
          fetchTechnicalReports(companyId),
          fetchEmergencyPlans(companyId),
          fetchInspections(companyId),
          fetchIncidents(companyId),
          fetchRisks(companyId),
          fetchPgrPlans(companyId),
          fetchTrainings(companyId),
        ]);
      setDocuments(docRows);
      setControls(controlRows);
      setLinks(linkRows);
      setEntities({
        technical_report: reports.map((row) => ({ id: row.id, label: row.title })),
        emergency_plan: emergencyPlans.map((row) => ({ id: row.id, label: row.title })),
        inspection: inspections.map((row) => ({ id: row.id, label: row.title })),
        incident: incidents.map((row) => ({ id: row.id, label: row.description.slice(0, 90) })),
        risk: risks.map((row) => ({ id: row.id, label: row.hazard })),
        pgr_plan: pgrPlans.map((row) => ({ id: row.id, label: row.title })),
        training: trainings.map((row) => ({ id: row.id, label: row.title })),
      });
    } catch (error) {
      toast.error("Não foi possível carregar a gestão documental", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const controlsByDocument = useMemo(
    () => new Map(controls.map((control) => [control.document_id, control])),
    [controls],
  );
  const linkCount = (documentId: string) => links.filter((link) => link.document_id === documentId).length;

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const today = new Date().toISOString().slice(0, 10);
    return documents.filter((document) => {
      if (statusFilter && document.status !== statusFilter) return false;
      const control = controlsByDocument.get(document.id);
      if (expiryFilter === "expired" && (!control?.expires_at || control.expires_at >= today)) return false;
      if (expiryFilter === "soon") {
        if (!control?.expires_at) return false;
        const days = Math.round(
          (new Date(`${control.expires_at}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86400000,
        );
        if (days < 0 || days > 30) return false;
      }
      if (!needle) return true;
      return document.title.toLowerCase().includes(needle);
    });
  }, [documents, search, statusFilter, expiryFilter, controlsByDocument]);

  const expiring = controls.filter((control) => isDueSoon(control.expires_at)).length;

  const openControls = (document: SstDocument) => {
    const control = controlsByDocument.get(document.id);
    setControlDocument(document);
    setExpiresAt(control?.expires_at ?? "");
    setReviewDueAt(control?.review_due_at ?? "");
    setControlNotes(control?.notes ?? "");
  };

  const saveControls = async () => {
    if (!controlDocument) return;
    setSaving(true);
    try {
      await upsertDocumentControl({
        documentId: controlDocument.id,
        companyId,
        expiresAt: expiresAt || null,
        reviewDueAt: reviewDueAt || null,
        notes: controlNotes,
        userId: profile?.userId,
      });
      toast.success("Controle documental atualizado");
      setControlDocument(null);
      await load();
    } catch (error) {
      toast.error("Falha ao atualizar o controle", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const saveLink = async () => {
    if (!linkDocument || !linkEntityId) {
      toast.warning("Selecione o registro a vincular.");
      return;
    }
    setSaving(true);
    try {
      await createDocumentLink({
        companyId,
        documentId: linkDocument.id,
        entityType: linkType,
        entityId: linkEntityId,
      });
      toast.success("Vínculo criado");
      setLinkDocument(null);
      await load();
    } catch (error) {
      toast.error("Falha ao criar o vínculo", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const linkOptions = entities[linkType] ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-foreground">Gestão documental avançada</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Documentos do motor existente com vencimentos, anexos privados e vínculos com os registros SST.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="glass" asChild>
            <Link to="/sst/documentos">
              <Plus className="h-4 w-4" /> Documentos e modelos
            </Link>
          </Button>
          {expiring > 0 && <Badge variant="destructive">{expiring} vencimento(s) próximos</Badge>}
        </div>
      </div>

      <Card className="p-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="relative text-[10px] uppercase tracking-wide text-muted-foreground">
            Pesquisar documento
            <Search className="pointer-events-none absolute left-2.5 top-7 h-3.5 w-3.5 text-muted-foreground" />
            <Input className="mt-0.5 h-9 pl-8" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Título" />
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Situação
            <select className={`${SELECT_CLASS} mt-0.5`} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">Todas</option>
              {Object.entries(SST_DOC_STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Vencimento
            <select className={`${SELECT_CLASS} mt-0.5`} value={expiryFilter} onChange={(event) => setExpiryFilter(event.target.value)}>
              <option value="">Todos</option>
              <option value="soon">Próximos 30 dias</option>
              <option value="expired">Vencidos</option>
            </select>
          </label>
        </div>
      </Card>

      {loading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando documentos...
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">Nenhum documento encontrado.</Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((document) => {
            const control = controlsByDocument.get(document.id);
            const due = control?.expires_at && isDueSoon(control.expires_at);
            return (
              <Card key={document.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <FileText className="h-4 w-4 text-primary" />
                      <p className="text-sm font-semibold text-foreground">{document.title}</p>
                      <Badge variant={document.status === "aprovado" ? "default" : "outline"}>
                        {SST_DOC_STATUS_LABELS[document.status] ?? document.status}
                      </Badge>
                      <Badge variant="secondary">v{document.current_version}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Atualizado em {new Date(document.updated_at).toLocaleString("pt-BR")} • {document.model_name}
                    </p>
                    <p className={`mt-1 text-xs ${due ? "text-destructive" : "text-muted-foreground"}`}>
                      Vencimento: {dateLabel(control?.expires_at ?? null)} • Revisão: {dateLabel(control?.review_due_at ?? null)}
                      {linkCount(document.id) > 0 ? ` • ${linkCount(document.id)} vínculo(s)` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" size="sm" variant="glass" asChild>
                      <Link to={`/sst/documentos/${document.id}`}>
                        <ExternalLink className="h-3.5 w-3.5" /> Abrir
                      </Link>
                    </Button>
                    <Button type="button" size="sm" variant="glass" onClick={() => setAttachmentDocument(document)}>
                      <Paperclip className="h-3.5 w-3.5" /> Anexos
                    </Button>
                    {canManage && (
                      <>
                        <Button type="button" size="sm" variant="glass" onClick={() => openControls(document)}>
                          <CalendarClock className="h-3.5 w-3.5" /> Vencimento
                        </Button>
                        <Button type="button" size="sm" variant="glass" onClick={() => { setLinkDocument(document); setLinkType("technical_report"); setLinkEntityId(""); }}>
                          <Link2 className="h-3.5 w-3.5" /> Vincular
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                <p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground">
                  <History className="h-3 w-3" /> Histórico completo de versões disponível no editor do documento.
                </p>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={controlDocument !== null} onOpenChange={(open) => { if (!open) setControlDocument(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Controle de vencimento</DialogTitle><DialogDescription>{controlDocument?.title}</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Vencimento</Label><Input type="date" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></div>
              <div className="space-y-1.5"><Label>Próxima revisão</Label><Input type="date" value={reviewDueAt} onChange={(event) => setReviewDueAt(event.target.value)} /></div>
            </div>
            <div className="space-y-1.5"><Label>Notas de controle</Label><textarea className={TEXTAREA_CLASS} value={controlNotes} onChange={(event) => setControlNotes(event.target.value)} /></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setControlDocument(null)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void saveControls()} disabled={saving}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={attachmentDocument !== null} onOpenChange={(open) => { if (!open) setAttachmentDocument(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Anexos privados do documento</DialogTitle><DialogDescription>{attachmentDocument?.title}</DialogDescription></DialogHeader>
          {attachmentDocument && <SstAttachmentPanel companyId={companyId} entityType="document" entityId={attachmentDocument.id} canWrite={canOperate} />}
        </DialogContent>
      </Dialog>

      <Dialog open={linkDocument !== null} onOpenChange={(open) => { if (!open) setLinkDocument(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Vincular documento a registro SST</DialogTitle><DialogDescription>{linkDocument?.title}</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Tipo de registro</Label><select className={SELECT_CLASS} value={linkType} onChange={(event) => { setLinkType(event.target.value); setLinkEntityId(""); }}>{LINK_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></div>
            <div className="space-y-1.5"><Label>Registro</Label><select className={SELECT_CLASS} value={linkEntityId} onChange={(event) => setLinkEntityId(event.target.value)}><option value="">Selecione...</option>{linkOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setLinkDocument(null)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void saveLink()} disabled={saving}>Vincular</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
