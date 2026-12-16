import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  ExternalLink,
  FileWarning,
  Loader2,
  Plus,
  Radar,
  Search,
  ShieldCheck,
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
import { useAuth } from "@/hooks/auth-context";
import { fetchDocuments } from "@/lib/sst-docs";
import { fetchEmergencyPlans } from "@/lib/sst-emergency";
import {
  IMPACT_STATUS_LABELS,
  LEGAL_ENTITY_LABELS,
  LEGAL_STATUS_LABELS,
  createLegalLink,
  createLegalVersion,
  fetchLegalImpacts,
  fetchLegalLinks,
  fetchLegalNorms,
  fetchLegalVersions,
  reviewLegalImpact,
  updateLegalNormStatus,
  type SstLegalImpact,
  type SstLegalLink,
  type SstLegalNorm,
  type SstLegalVersion,
} from "@/lib/sst-legal";
import {
  fetchIncidents,
  fetchInspections,
  fetchPgrPlans,
  fetchRisks,
  fetchTrainings,
} from "@/lib/sst-operations";
import { fetchTechnicalReports } from "@/lib/sst-reports";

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

interface EntityOption {
  id: string;
  label: string;
}

export function OpsLegal({
  companyId,
  canManage,
  isPlatformAdmin,
  refreshKey,
}: {
  companyId: string;
  canManage: boolean;
  isPlatformAdmin: boolean;
  refreshKey: number;
}) {
  const { profile } = useAuth();
  const [norms, setNorms] = useState<SstLegalNorm[]>([]);
  const [versions, setVersions] = useState<SstLegalVersion[]>([]);
  const [links, setLinks] = useState<SstLegalLink[]>([]);
  const [impacts, setImpacts] = useState<SstLegalImpact[]>([]);
  const [entities, setEntities] = useState<Record<string, EntityOption[]>>({});
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedNormId, setSelectedNormId] = useState("");
  const [versionDialog, setVersionDialog] = useState(false);
  const [versionForm, setVersionForm] = useState({
    versionLabel: "",
    publishedAt: "",
    effectiveAt: "",
    sourceUrl: "",
    consultedAt: new Date().toISOString().slice(0, 10),
    changeSummary: "",
  });
  const [linkDialog, setLinkDialog] = useState(false);
  const [linkEntityType, setLinkEntityType] = useState("document");
  const [linkEntityId, setLinkEntityId] = useState("");
  const [reviewImpact, setReviewImpact] = useState<SstLegalImpact | null>(null);
  const [reviewStatus, setReviewStatus] = useState("em_revisao");
  const [reviewNotes, setReviewNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [
        normRows,
        versionRows,
        linkRows,
        impactRows,
        documents,
        reports,
        emergencyPlans,
        inspections,
        incidents,
        risks,
        pgrPlans,
        trainings,
      ] = await Promise.all([
        fetchLegalNorms(),
        fetchLegalVersions(),
        fetchLegalLinks(companyId),
        fetchLegalImpacts(companyId),
        fetchDocuments(companyId),
        fetchTechnicalReports(companyId),
        fetchEmergencyPlans(companyId),
        fetchInspections(companyId),
        fetchIncidents(companyId),
        fetchRisks(companyId),
        fetchPgrPlans(companyId),
        fetchTrainings(companyId),
      ]);
      setNorms(normRows);
      setVersions(versionRows);
      setLinks(linkRows);
      setImpacts(impactRows);
      setEntities({
        document: documents.map((row) => ({ id: row.id, label: row.title })),
        technical_report: reports.map((row) => ({ id: row.id, label: row.title })),
        emergency_plan: emergencyPlans.map((row) => ({ id: row.id, label: row.title })),
        inspection: inspections.map((row) => ({ id: row.id, label: row.title })),
        incident: incidents.map((row) => ({ id: row.id, label: row.description.slice(0, 80) })),
        risk: risks.map((row) => ({ id: row.id, label: row.hazard })),
        pgr_plan: pgrPlans.map((row) => ({ id: row.id, label: row.title })),
        training: trainings.map((row) => ({ id: row.id, label: row.title })),
      });
      setSelectedNormId((current) =>
        current && normRows.some((row) => row.id === current) ? current : (normRows[0]?.id ?? ""),
      );
    } catch (error) {
      toast.error("Não foi possível carregar a biblioteca legal", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const filteredNorms = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return norms.filter((norm) => {
      if (statusFilter && norm.status !== statusFilter) return false;
      if (!needle) return true;
      return `${norm.code} ${norm.title}`.toLowerCase().includes(needle);
    });
  }, [norms, search, statusFilter]);

  const selectedNorm = norms.find((norm) => norm.id === selectedNormId) ?? null;
  const normVersions = versions
    .filter((version) => version.norm_id === selectedNormId)
    .sort((a, b) => b.consulted_at.localeCompare(a.consulted_at));
  const currentVersion = normVersions.find((version) => version.is_current) ?? normVersions[0] ?? null;
  const normLinks = links.filter((link) => link.norm_id === selectedNormId);
  const normImpacts = impacts.filter((impact) => impact.norm_id === selectedNormId);
  const pendingImpacts = impacts.filter((impact) => impact.status === "pendente" || impact.status === "em_revisao");

  const entityOptions = entities[linkEntityType] ?? [];
  const entityLabel = (type: string, id: string) =>
    entities[type]?.find((row) => row.id === id)?.label ?? id;
  const normLabel = (id: string) => norms.find((norm) => norm.id === id)?.code ?? "—";

  const changeNormStatus = async (status: string) => {
    if (!selectedNorm || !isPlatformAdmin) return;
    setStatusBusy(true);
    try {
      await updateLegalNormStatus(selectedNorm.id, status);
      toast.success("Situação da norma atualizada");
      await load();
    } catch (error) {
      toast.error("Falha ao atualizar a norma", { description: errorMessage(error) });
    } finally {
      setStatusBusy(false);
    }
  };

  const openVersion = () => {
    if (!selectedNorm) return;
    setVersionForm({
      versionLabel: "",
      publishedAt: "",
      effectiveAt: "",
      sourceUrl: selectedNorm.source_url,
      consultedAt: new Date().toISOString().slice(0, 10),
      changeSummary: "",
    });
    setVersionDialog(true);
  };

  const saveVersion = async () => {
    if (!selectedNorm) return;
    if (!versionForm.versionLabel.trim() || !versionForm.sourceUrl.trim() || !versionForm.consultedAt) {
      toast.warning("Informe versão, fonte oficial e data de consulta.");
      return;
    }
    setSaving(true);
    try {
      await createLegalVersion({
        normId: selectedNorm.id,
        versionLabel: versionForm.versionLabel,
        publishedAt: versionForm.publishedAt || null,
        effectiveAt: versionForm.effectiveAt || null,
        sourceUrl: versionForm.sourceUrl,
        consultedAt: versionForm.consultedAt,
        changeSummary: versionForm.changeSummary,
        isCurrent: true,
      });
      toast.success("Versão registrada. O radar sinalizará os vínculos para revisão humana.");
      setVersionDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao registrar a versão", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openLink = () => {
    setLinkEntityType("document");
    setLinkEntityId("");
    setLinkDialog(true);
  };

  const saveLink = async () => {
    if (!selectedNorm || !linkEntityId) {
      toast.warning("Selecione o registro a vincular.");
      return;
    }
    setSaving(true);
    try {
      await createLegalLink({
        companyId,
        normId: selectedNorm.id,
        entityType: linkEntityType,
        entityId: linkEntityId,
      });
      toast.success("Vínculo criado. Ele será considerado em futuras versões da NR.");
      setLinkDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao criar o vínculo", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openReview = (impact: SstLegalImpact) => {
    setReviewImpact(impact);
    setReviewStatus(impact.status === "pendente" ? "em_revisao" : impact.status);
    setReviewNotes(impact.review_notes ?? "");
  };

  const saveReview = async () => {
    if (!reviewImpact) return;
    if (reviewStatus === "dispensado" && !reviewNotes.trim()) {
      toast.warning("Explique o motivo da dispensa.");
      return;
    }
    setSaving(true);
    try {
      await reviewLegalImpact(reviewImpact.id, {
        status: reviewStatus,
        reviewNotes,
        reviewerId: profile?.userId,
      });
      toast.success("Análise de impacto registrada");
      setReviewImpact(null);
      await load();
    } catch (error) {
      toast.error("Falha ao registrar a análise", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
        A biblioteca registra códigos, títulos e fontes oficiais consultadas. Não há interpretação jurídica automática.
        O radar aponta vínculos explícitos para revisão humana; a decisão permanece com a empresa.
        Os registros iniciais são consultas à fonte oficial; versões normativas devem ser cadastradas pelo administrador da plataforma a partir do documento oficial.
      </div>

      <Tabs defaultValue="biblioteca" className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="biblioteca">Biblioteca de NRs</TabsTrigger>
          <TabsTrigger value="radar">Radar legislativo ({pendingImpacts.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="biblioteca" className="space-y-4">
          <Card className="p-3">
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_190px]">
              <label className="relative text-[10px] uppercase tracking-wide text-muted-foreground">
                Pesquisar norma
                <Search className="pointer-events-none absolute left-2.5 top-7 h-3.5 w-3.5 text-muted-foreground" />
                <Input className="mt-0.5 h-9 pl-8" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Código ou título" />
              </label>
              <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Situação
                <select className={`${SELECT_CLASS} mt-0.5`} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="">Todas</option>
                  <option value="vigente">Vigente na fonte oficial</option>
                  <option value="alterada">Alterada</option>
                  <option value="revogada">Revogada</option>
                </select>
              </label>
            </div>
          </Card>

          {loading ? (
            <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando biblioteca...
            </Card>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
              <div className="space-y-2">
                {filteredNorms.map((norm) => (
                  <button
                    key={norm.id}
                    type="button"
                    onClick={() => setSelectedNormId(norm.id)}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      norm.id === selectedNormId
                        ? "border-primary bg-primary/5"
                        : "border-border/60 bg-glass/20 hover:border-primary/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">{norm.code}</span>
                      <Badge variant={norm.status === "revogada" ? "destructive" : "outline"}>
                        {LEGAL_STATUS_LABELS[norm.status] ?? norm.status}
                      </Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{norm.title}</p>
                  </button>
                ))}
              </div>

              <Card className="p-4">
                {!selectedNorm ? (
                  <p className="text-sm text-muted-foreground">Selecione uma norma.</p>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-foreground">{selectedNorm.code}</h3>
                          <Badge variant={selectedNorm.status === "revogada" ? "destructive" : "outline"}>
                            {LEGAL_STATUS_LABELS[selectedNorm.status] ?? selectedNorm.status}
                          </Badge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{selectedNorm.title}</p>
                        <a href={selectedNorm.source_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline">
                          <ExternalLink className="h-3.5 w-3.5" />
                          {selectedNorm.source_name}
                        </a>
                        {isPlatformAdmin && (
                          <div className="mt-2 flex items-center gap-2">
                            <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Situação da norma</span>
                            <select
                              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                              value={selectedNorm.status}
                              disabled={statusBusy}
                              onChange={(event) => void changeNormStatus(event.target.value)}
                            >
                              <option value="vigente">Vigente na fonte oficial</option>
                              <option value="alterada">Alterada</option>
                              <option value="revogada">Revogada</option>
                            </select>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {canManage && (
                          <Button type="button" size="sm" variant="glass" onClick={openLink}>
                            <Plus className="h-3.5 w-3.5" /> Vincular registro
                          </Button>
                        )}
                        {isPlatformAdmin && (
                          <Button type="button" size="sm" variant="glow" onClick={openVersion}>
                            <Plus className="h-3.5 w-3.5" /> Nova versão oficial
                          </Button>
                        )}
                      </div>
                    </div>

                    {currentVersion && (
                      <div className="rounded-lg border border-border/60 p-3">
                        <p className="text-xs font-medium text-foreground">Versão atual registrada</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {currentVersion.version_label} • consulta {dateLabel(currentVersion.consulted_at)}
                          {currentVersion.published_at ? ` • publicação ${dateLabel(currentVersion.published_at)}` : ""}
                          {currentVersion.effective_at ? ` • vigência ${dateLabel(currentVersion.effective_at)}` : ""}
                        </p>
                        {currentVersion.change_summary && <p className="mt-2 text-xs text-muted-foreground">{currentVersion.change_summary}</p>}
                        <a href={currentVersion.source_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline">
                          <ExternalLink className="h-3 w-3" /> Abrir fonte oficial
                        </a>
                      </div>
                    )}

                    <div>
                      <p className="text-xs font-medium text-foreground">Histórico de versões ({normVersions.length})</p>
                      <div className="mt-2 space-y-1">
                        {normVersions.map((version) => (
                          <div key={version.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/40 px-2 py-1.5 text-xs">
                            <span>{version.version_label} {version.is_current ? "(atual)" : ""}</span>
                            <span className="text-muted-foreground">consulta {dateLabel(version.consulted_at)}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-foreground">Registros vinculados ({normLinks.length})</p>
                      {normLinks.length === 0 ? (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Nenhum vínculo explícito. Vincule documentos, laudos, planos ou outros registros para que o radar possa sinalizá-los em uma nova versão.
                        </p>
                      ) : (
                        <div className="mt-2 space-y-1">
                          {normLinks.map((link) => (
                            <div key={link.id} className="flex items-center justify-between gap-2 rounded-md border border-border/40 px-2 py-1.5 text-xs">
                              <span>{LEGAL_ENTITY_LABELS[link.entity_type] ?? link.entity_type}: {entityLabel(link.entity_type, link.entity_id)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {normImpacts.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-foreground">Sinalizações do radar ({normImpacts.length})</p>
                        <div className="mt-2 space-y-1">
                          {normImpacts.map((impact) => (
                            <div key={impact.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/40 px-2 py-1.5 text-xs">
                              <span>{LEGAL_ENTITY_LABELS[impact.entity_type] ?? impact.entity_type}: {entityLabel(impact.entity_type, impact.entity_id)}</span>
                              <Badge variant={impact.status === "pendente" ? "destructive" : "outline"}>
                                {IMPACT_STATUS_LABELS[impact.status] ?? impact.status}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            </div>
          )}
        </TabsContent>

        <TabsContent value="radar" className="space-y-4">
          <Card className="p-4">
            <div className="flex items-start gap-3">
              <Radar className="mt-0.5 h-5 w-5 text-primary" />
              <div>
                <p className="text-sm font-semibold text-foreground">Radar de impacto normativo</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Sinalizações geradas por novas versões oficiais sobre vínculos explícitos. Nenhuma revisão é concluída automaticamente.
                </p>
              </div>
            </div>
          </Card>
          {impacts.length === 0 ? (
            <Card className="flex items-start gap-3 p-6 text-sm text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 text-primary" />
              Nenhuma sinalização de impacto registrada.
            </Card>
          ) : (
            <div className="space-y-2">
              {impacts.map((impact) => (
                <Card key={impact.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {normLabel(impact.norm_id)} — {LEGAL_ENTITY_LABELS[impact.entity_type] ?? impact.entity_type}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Registro: {entityLabel(impact.entity_type, impact.entity_id)}
                      </p>
                      {impact.review_notes && <p className="mt-1 text-xs text-muted-foreground">Revisão: {impact.review_notes}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={impact.status === "pendente" ? "destructive" : "outline"}>
                        {IMPACT_STATUS_LABELS[impact.status] ?? impact.status}
                      </Badge>
                      {canManage && (
                        <Button type="button" size="sm" variant="glass" onClick={() => openReview(impact)}>
                          <FileWarning className="h-3.5 w-3.5" /> Revisar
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

      <Dialog open={versionDialog} onOpenChange={setVersionDialog}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Registrar versão oficial</DialogTitle>
            <DialogDescription>
              Registre manualmente a versão a partir da fonte oficial. A data de consulta e a fonte são obrigatórias.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Versão / identificação</Label><Input value={versionForm.versionLabel} onChange={(event) => setVersionForm({ ...versionForm, versionLabel: event.target.value })} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Publicação</Label><Input type="date" value={versionForm.publishedAt} onChange={(event) => setVersionForm({ ...versionForm, publishedAt: event.target.value })} /></div>
              <div className="space-y-1.5"><Label>Vigência</Label><Input type="date" value={versionForm.effectiveAt} onChange={(event) => setVersionForm({ ...versionForm, effectiveAt: event.target.value })} /></div>
            </div>
            <div className="space-y-1.5"><Label>Fonte oficial (URL)</Label><Input value={versionForm.sourceUrl} onChange={(event) => setVersionForm({ ...versionForm, sourceUrl: event.target.value })} /></div>
            <div className="space-y-1.5"><Label>Data da consulta</Label><Input type="date" value={versionForm.consultedAt} onChange={(event) => setVersionForm({ ...versionForm, consultedAt: event.target.value })} /></div>
            <div className="space-y-1.5"><Label>Resumo da alteração</Label><textarea className={TEXTAREA_CLASS} value={versionForm.changeSummary} onChange={(event) => setVersionForm({ ...versionForm, changeSummary: event.target.value })} /></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setVersionDialog(false)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void saveVersion()} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Registrar versão</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={linkDialog} onOpenChange={setLinkDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Vincular registro à {selectedNorm?.code}</DialogTitle><DialogDescription>O vínculo será considerado pelo radar em futuras versões.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Tipo de registro</Label><select className={SELECT_CLASS} value={linkEntityType} onChange={(event) => { setLinkEntityType(event.target.value); setLinkEntityId(""); }}>{Object.entries(LEGAL_ENTITY_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
            <div className="space-y-1.5"><Label>Registro</Label><select className={SELECT_CLASS} value={linkEntityId} onChange={(event) => setLinkEntityId(event.target.value)}><option value="">Selecione...</option>{entityOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setLinkDialog(false)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void saveLink()} disabled={saving}>Vincular</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reviewImpact !== null} onOpenChange={(open) => { if (!open) setReviewImpact(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Revisão humana de impacto</DialogTitle><DialogDescription>{reviewImpact ? `${normLabel(reviewImpact.norm_id)} • ${entityLabel(reviewImpact.entity_type, reviewImpact.entity_id)}` : ""}</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Situação</Label><select className={SELECT_CLASS} value={reviewStatus} onChange={(event) => setReviewStatus(event.target.value)}><option value="em_revisao">Em revisão humana</option><option value="revisado">Revisado</option><option value="dispensado">Dispensado</option></select></div>
            <div className="space-y-1.5"><Label>Notas da revisão</Label><textarea className={TEXTAREA_CLASS} value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} /></div>
          </div>
          <DialogFooter><Button type="button" variant="glass" onClick={() => setReviewImpact(null)}>Cancelar</Button><Button type="button" variant="glow" onClick={() => void saveReview()} disabled={saving}>Registrar revisão</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
