import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  BarChart3,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import type { SstCompany, SstUnit } from "@/lib/sst";
import type { SstTechnicalContext } from "@/lib/sst-registry";
import { fetchSstBiSnapshot, type SstBiSnapshot } from "@/lib/sst-bi";
import { exportSstBiExcel, exportSstBiPdf } from "@/lib/sst-bi-export";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

const CHART_COLORS = ["#0F766E", "#0EA5E9", "#F59E0B", "#EF4444", "#8B5CF6", "#64748B"];

export function OpsBi({
  company,
  companyId,
  units,
  technicalContext,
  refreshKey,
}: {
  company: SstCompany | null;
  companyId: string;
  units: SstUnit[];
  technicalContext: SstTechnicalContext;
  refreshKey: number;
}) {
  const [unitId, setUnitId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [snapshot, setSnapshot] = useState<SstBiSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSnapshot(
        await fetchSstBiSnapshot({
          companyId,
          unitId: unitId || null,
          from: from || null,
          to: to || null,
        }),
      );
    } catch (error) {
      toast.error("Não foi possível carregar o painel", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId, unitId, from, to]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const exportContext = useMemo(
    () => ({
      companyName: company?.name ?? "Empresa",
      workerNames: Object.fromEntries(technicalContext.workers.map((worker) => [worker.id, worker.name])),
      unitNames: Object.fromEntries(units.map((unit) => [unit.id, unit.name])),
    }),
    [company, technicalContext.workers, units],
  );

  const exportFile = async (kind: "pdf" | "excel") => {
    if (!snapshot) return;
    setExporting(kind);
    try {
      if (kind === "excel") {
        await exportSstBiExcel(snapshot, exportContext);
        toast.success("Excel gerencial gerado");
      } else {
        await exportSstBiPdf(snapshot, exportContext);
        toast.success("PDF gerencial gerado");
      }
    } catch (error) {
      toast.error("Falha ao exportar o painel", { description: errorMessage(error) });
    } finally {
      setExporting(null);
    }
  };

  const chartData = (series: { label: string; value: number }[]) =>
    series.map((item, index) => ({ ...item, fill: CHART_COLORS[index % CHART_COLORS.length] }));

  const kpiCards = snapshot
    ? [
        { label: "Riscos", value: snapshot.kpis.risksTotal, detail: `${snapshot.kpis.risksHigh} alto/crítico` },
        { label: "Inspeções", value: snapshot.kpis.inspectionsTotal, detail: `${snapshot.kpis.inspectionsCompleted} concluídas` },
        { label: "NC abertas", value: snapshot.kpis.ncOpen, detail: "Aguardando tratativa" },
        { label: "Ações vencidas", value: snapshot.kpis.actionsOverdue, detail: `${snapshot.kpis.actionsOpen} abertas` },
        { label: "CA de EPI/EPC vencido", value: snapshot.kpis.ppeCaExpired, detail: `${snapshot.kpis.ppeItems} itens • ${snapshot.kpis.ppeMovements} movimentações` },
        { label: "Reciclagens vencidas", value: snapshot.kpis.trainingsExpired, detail: `${snapshot.kpis.trainingsTotal} treinamentos` },
        { label: "Acidentes/incidentes", value: snapshot.kpis.incidentsTotal, detail: `${snapshot.kpis.incidentsOpen} em aberto` },
        { label: "Laudos a validar", value: snapshot.kpis.reportsAwaitingValidation, detail: `${snapshot.kpis.reportsTotal} laudos` },
        { label: "Incêndio vencido", value: snapshot.kpis.fireEquipmentDue, detail: `${snapshot.kpis.drillsPlanned} simulado(s) planejado(s)` },
        { label: "Documentos vencendo", value: snapshot.kpis.docsExpiring, detail: "Próximos 30 dias" },
        { label: "Impactos legais", value: snapshot.kpis.legalPending, detail: "Revisão humana" },
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <BarChart3 className="h-4 w-4 text-primary" /> Painel gerencial SST
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Indicadores internos por empresa, unidade e período. Nenhum indicador substitui avaliação legal ou técnica.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="glass" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Atualizar
          </Button>
          <Button type="button" variant="glass" onClick={() => void exportFile("excel")} disabled={!snapshot || exporting !== null}>
            {exporting === "excel" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
            Excel
          </Button>
          <Button type="button" variant="glow" onClick={() => void exportFile("pdf")} disabled={!snapshot || exporting !== null}>
            {exporting === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            PDF gerencial
          </Button>
        </div>
      </div>

      <Card className="p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[220px_170px_170px_auto]">
          <div className="space-y-1.5">
            <Label htmlFor="bi-unit" className="text-[10px] uppercase tracking-wide">Unidade</Label>
            <select id="bi-unit" className={SELECT_CLASS} value={unitId} onChange={(event) => setUnitId(event.target.value)}>
              <option value="">Todas as unidades</option>
              {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bi-from" className="text-[10px] uppercase tracking-wide">De</Label>
            <Input id="bi-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bi-to" className="text-[10px] uppercase tracking-wide">Até</Label>
            <Input id="bi-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </div>
          <div className="flex items-end">
            <Button type="button" variant="glass" onClick={() => { setFrom(""); setTo(""); setUnitId(""); }}>
              Limpar filtros
            </Button>
          </div>
        </div>
      </Card>

      {loading && !snapshot ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Consolidando indicadores...
        </Card>
      ) : snapshot ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {kpiCards.map((card) => (
              <Card key={card.label} className="p-3">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{card.label}</p>
                <p className="mt-1 text-2xl font-semibold text-foreground">{card.value}</p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">{card.detail}</p>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <Card className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-foreground">Distribuição de riscos</p>
                  <p className="text-xs text-muted-foreground">Classificação registrada pela empresa.</p>
                </div>
                <Badge variant="outline">{snapshot.riskClassification.length} classes</Badge>
              </div>
              <div className="mt-3 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData(snapshot.riskClassification)} margin={{ top: 8, right: 8, left: -18, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={45} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={{ fontSize: 11 }} />
                    <Bar dataKey="value" fill="#0F766E" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <ShieldCheck className="h-4 w-4 text-primary" /> Acompanhamento interno
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Média de indicadores disponíveis. Não é conformidade legal.</p>
              <p className="mt-4 text-4xl font-semibold text-foreground">
                {snapshot.compliance.internalIndex === null ? "—" : `${snapshot.compliance.internalIndex}%`}
              </p>
              <div className="mt-4 space-y-2">
                {[
                  ["Itens de inspeção conformes", snapshot.compliance.inspectionConformity],
                  ["Ações concluídas", snapshot.compliance.actionCompletion],
                  ["NC resolvidas", snapshot.compliance.ncResolution],
                  ["Treinamentos vigentes", snapshot.compliance.trainingValidity],
                  ["Laudos validados", snapshot.compliance.reportValidation],
                ].map(([label, value]) => (
                  <div key={String(label)}>
                    <div className="flex justify-between text-[10px] text-muted-foreground">
                      <span>{label}</span>
                      <span>{value === null ? "—" : `${value}%`}</span>
                    </div>
                    <div className="mt-0.5 h-1.5 rounded-full bg-muted">
                      <div
                        className="h-1.5 rounded-full bg-primary"
                        style={{ width: `${value ?? 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <p className="text-sm font-semibold text-foreground">Ações por situação</p>
              <div className="mt-3 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData(snapshot.actionStatus)} margin={{ top: 8, right: 8, left: -18, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={{ fontSize: 11 }} />
                    <Bar dataKey="value" fill="#0F766E" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="p-4">
              <p className="text-sm font-semibold text-foreground">Acidentes e incidentes</p>
              <div className="mt-3 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData(snapshot.incidentTypes)} margin={{ top: 8, right: 8, left: -18, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={{ fontSize: 11 }} />
                    <Bar dataKey="value" fill="#0F766E" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card className="p-4">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <AlertTriangle className="h-4 w-4 text-amber-600" /> Pendências e alertas
            </p>
            {snapshot.alerts.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Nenhum alerta prioritário no recorte selecionado.</p>
            ) : (
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {snapshot.alerts.map((alert, index) => (
                  <div key={`${alert.title}-${index}`} className="rounded-lg border border-border/60 p-3">
                    <p className={`text-xs font-medium ${alert.severity === "critical" ? "text-destructive" : "text-foreground"}`}>
                      {alert.title}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">{alert.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
