import { useCallback, useEffect, useState } from "react";
import { Activity, HardHat, Loader2, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { SstSectionNav } from "@/pages/sst/SstSectionNav";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/sonner";
import { useSstAccess } from "@/hooks/use-sst-access";
import { fetchSstCompanies, fetchSstUnits, type SstCompany, type SstUnit } from "@/lib/sst";
import {
  EMPTY_TECHNICAL_CONTEXT,
  fetchTechnicalContext,
  type SstTechnicalContext,
} from "@/lib/sst-registry";
import { OpsPgr } from "@/pages/sst/operations/OpsPgr";
import { OpsInspections } from "@/pages/sst/operations/OpsInspections";
import { OpsAuthorizations } from "@/pages/sst/operations/OpsAuthorizations";
import { OpsPpe } from "@/pages/sst/operations/OpsPpe";
import { OpsTrainings } from "@/pages/sst/operations/OpsTrainings";
import { OpsIncidents } from "@/pages/sst/operations/OpsIncidents";
import { OpsActions } from "@/pages/sst/operations/OpsActions";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

export default function SstOperations() {
  const { isPlatformAdmin, roleFor, loading: accessLoading, hasAccess } = useSstAccess();
  const [companies, setCompanies] = useState<SstCompany[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [units, setUnits] = useState<SstUnit[]>([]);
  const [technicalContext, setTechnicalContext] =
    useState<SstTechnicalContext>(EMPTY_TECHNICAL_CONTEXT);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [tab, setTab] = useState("pgr");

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

  const loadCompanyContext = useCallback(async (companyId: string) => {
    setLoading(true);
    try {
      const [unitRows, contextRows] = await Promise.all([
        fetchSstUnits(companyId),
        fetchTechnicalContext(companyId),
      ]);
      setUnits(unitRows);
      setTechnicalContext(contextRows);
    } catch (error) {
      toast.error("Não foi possível carregar a operação da empresa", {
        description: errorMessage(error),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasAccess) void loadCompanies();
  }, [hasAccess, loadCompanies]);

  useEffect(() => {
    if (selectedCompanyId) void loadCompanyContext(selectedCompanyId);
    else {
      setUnits([]);
      setTechnicalContext(EMPTY_TECHNICAL_CONTEXT);
    }
  }, [selectedCompanyId, loadCompanyContext, refreshKey]);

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
          icon={Activity}
          title="QualyFlow SST — Operação"
          description="Gestão operacional de riscos, PGR, inspeções, autorizações, EPI/EPC, treinamentos e acidentes."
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
  const canOperate =
    canManage || currentRole === "sst_technician";

  return (
    <div className="space-y-5">
      <PageHeader
        icon={HardHat}
        title="QualyFlow SST — Operação"
        description="PGR, riscos, inspeções, APR/AST/PT, EPI/EPC, treinamentos e acidentes. Dados e permissões isolados por empresa."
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
            Cadastre a empresa na Fundação para iniciar a gestão operacional.
          </p>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="max-w-md space-y-1.5">
              <Label htmlFor="sst-operation-company">Empresa</Label>
              <select
                id="sst-operation-company"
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
            {selectedCompany && (
              <p className="text-xs text-muted-foreground">
                {canManage
                  ? "Seu papel permite operar e administrar todos os módulos desta empresa."
                  : canOperate
                    ? "Seu papel permite registrar inspeções, evidências, EPI/EPC e acidentes."
                    : "Seu papel permite consultar os registros desta empresa."}
              </p>
            )}
          </div>

          {loading ? (
            <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando operação...
            </Card>
          ) : selectedCompanyId ? (
            <Tabs value={tab} onValueChange={setTab} className="space-y-4">
              <TabsList className="h-auto flex-wrap justify-start">
                <TabsTrigger value="pgr">PGR e riscos</TabsTrigger>
                <TabsTrigger value="inspecoes">Inspeções</TabsTrigger>
                <TabsTrigger value="autorizacoes">APR / AST / PT</TabsTrigger>
                <TabsTrigger value="epi">EPI / EPC</TabsTrigger>
                <TabsTrigger value="treinamentos">Treinamentos</TabsTrigger>
                <TabsTrigger value="acidentes">Acidentes</TabsTrigger>
                <TabsTrigger value="acoes">Ações</TabsTrigger>
              </TabsList>

              <TabsContent value="pgr">
                <OpsPgr
                  companyId={selectedCompanyId}
                  units={units}
                  technicalContext={technicalContext}
                  canManage={canManage}
                  refreshKey={refreshKey}
                />
              </TabsContent>
              <TabsContent value="inspecoes">
                <OpsInspections
                  companyId={selectedCompanyId}
                  units={units}
                  canManage={canManage}
                  canOperate={canOperate}
                  refreshKey={refreshKey}
                />
              </TabsContent>
              <TabsContent value="autorizacoes">
                <OpsAuthorizations
                  companyId={selectedCompanyId}
                  units={units}
                  canManage={canManage}
                  refreshKey={refreshKey}
                />
              </TabsContent>
              <TabsContent value="epi">
                <OpsPpe
                  company={selectedCompany}
                  companyId={selectedCompanyId}
                  units={units}
                  technicalContext={technicalContext}
                  canManage={canManage}
                  canOperate={canOperate}
                  refreshKey={refreshKey}
                />
              </TabsContent>
              <TabsContent value="treinamentos">
                <OpsTrainings
                  company={selectedCompany}
                  companyId={selectedCompanyId}
                  units={units}
                  technicalContext={technicalContext}
                  canManage={canManage}
                  refreshKey={refreshKey}
                />
              </TabsContent>
              <TabsContent value="acidentes">
                <OpsIncidents
                  companyId={selectedCompanyId}
                  units={units}
                  technicalContext={technicalContext}
                  canOperate={canOperate}
                  canManage={canManage}
                  refreshKey={refreshKey}
                />
              </TabsContent>
              <TabsContent value="acoes">
                <OpsActions
                  companyId={selectedCompanyId}
                  units={units}
                  canManage={canManage}
                  refreshKey={refreshKey}
                />
              </TabsContent>
            </Tabs>
          ) : (
            <Card className="p-6 text-sm text-muted-foreground">
              Selecione uma empresa.
            </Card>
          )}
        </>
      )}
    </div>
  );
}
