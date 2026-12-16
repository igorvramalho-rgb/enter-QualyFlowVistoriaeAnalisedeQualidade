import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  HardHat,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/sonner";
import { useSstAccess } from "@/hooks/use-sst-access";
import {
  assignSstMember,
  createSstCompany,
  createSstUnit,
  fetchSstCompanies,
  fetchSstMembers,
  fetchSstProfiles,
  fetchSstUnits,
  removeSstMember,
  SST_ROLE_LABELS,
  SST_ROLE_OPTIONS,
  updateSstCompany,
  updateSstUnit,
  type SstCompany,
  type SstCompanyStatus,
  type SstMember,
  type SstMemberStatus,
  type SstProfileOption,
  type SstRole,
  type SstUnit,
} from "@/lib/sst";

const STATUS_LABELS: Record<string, string> = {
  ativa: "Ativa",
  inativa: "Inativa",
  ativo: "Ativo",
  inativo: "Inativo",
};

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

export default function SstFoundation() {
  const { isPlatformAdmin, roleFor, loading: accessLoading, hasAccess } = useSstAccess();

  const [companies, setCompanies] = useState<SstCompany[]>([]);
  const [units, setUnits] = useState<SstUnit[]>([]);
  const [members, setMembers] = useState<SstMember[]>([]);
  const [profiles, setProfiles] = useState<SstProfileOption[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);

  const [companyDialog, setCompanyDialog] = useState(false);
  const [editingCompany, setEditingCompany] = useState<SstCompany | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [companyDocument, setCompanyDocument] = useState("");
  const [companyStatus, setCompanyStatus] = useState<SstCompanyStatus>("ativa");

  const [unitDialog, setUnitDialog] = useState(false);
  const [editingUnit, setEditingUnit] = useState<SstUnit | null>(null);
  const [unitName, setUnitName] = useState("");
  const [unitCode, setUnitCode] = useState("");
  const [unitAddress, setUnitAddress] = useState("");
  const [unitStatus, setUnitStatus] = useState<SstCompanyStatus>("ativa");

  const [memberDialog, setMemberDialog] = useState(false);
  const [editingMember, setEditingMember] = useState<SstMember | null>(null);
  const [memberUserId, setMemberUserId] = useState("");
  const [memberRole, setMemberRole] = useState<SstRole>("sst_viewer");
  const [memberStatus, setMemberStatus] = useState<SstMemberStatus>("ativo");

  const selectedCompany = companies.find((company) => company.id === selectedCompanyId) ?? null;
  const currentRole = selectedCompanyId ? roleFor(selectedCompanyId) : null;
  const canManageUnits =
    isPlatformAdmin || currentRole === "sst_admin" || currentRole === "sst_manager";
  const canManageAccess = isPlatformAdmin || currentRole === "sst_admin";

  const loadCompanies = useCallback(async (preferredId?: string) => {
    setLoadingCompanies(true);
    try {
      const rows = await fetchSstCompanies();
      setCompanies(rows);
      setSelectedCompanyId((current) => {
        const target = preferredId ?? current;
        return target && rows.some((row) => row.id === target) ? target : (rows[0]?.id ?? "");
      });
    } catch (error) {
      toast.error("Não foi possível carregar as empresas", { description: errorMessage(error) });
    } finally {
      setLoadingCompanies(false);
    }
  }, []);

  const loadCompanyData = useCallback(async (companyId: string) => {
    setLoadingData(true);
    try {
      const [nextUnits, nextMembers] = await Promise.all([
        fetchSstUnits(companyId),
        fetchSstMembers(companyId),
      ]);
      setUnits(nextUnits);
      setMembers(nextMembers);
    } catch (error) {
      toast.error("Não foi possível carregar os dados da empresa", {
        description: errorMessage(error),
      });
    } finally {
      setLoadingData(false);
    }
  }, []);

  const loadProfiles = useCallback(async () => {
    try {
      setProfiles(await fetchSstProfiles());
    } catch (error) {
      toast.error("Não foi possível listar os usuários", { description: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    if (hasAccess) {
      void loadCompanies();
    }
  }, [hasAccess, loadCompanies]);

  useEffect(() => {
    if (selectedCompanyId) {
      void loadCompanyData(selectedCompanyId);
    } else {
      setUnits([]);
      setMembers([]);
    }
  }, [selectedCompanyId, loadCompanyData]);

  const openCompanyDialog = (company?: SstCompany) => {
    setEditingCompany(company ?? null);
    setCompanyName(company?.name ?? "");
    setCompanyDocument(company?.document ?? "");
    setCompanyStatus((company?.status as SstCompanyStatus | undefined) ?? "ativa");
    setCompanyDialog(true);
  };

  const saveCompany = async () => {
    if (!companyName.trim()) {
      toast.warning("Informe o nome da empresa.");
      return;
    }
    setSaving(true);
    try {
      if (editingCompany) {
        await updateSstCompany(editingCompany.id, {
          name: companyName,
          document: companyDocument,
          status: companyStatus,
        });
        toast.success("Empresa atualizada");
        await loadCompanies(editingCompany.id);
      } else {
        const created = await createSstCompany({
          name: companyName,
          document: companyDocument,
          status: companyStatus,
        });
        toast.success("Empresa criada");
        await loadCompanies(created.id);
      }
      setCompanyDialog(false);
    } catch (error) {
      toast.error("Falha ao salvar a empresa", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openUnitDialog = (unit?: SstUnit) => {
    if (!selectedCompanyId) {
      toast.info("Selecione uma empresa.");
      return;
    }
    setEditingUnit(unit ?? null);
    setUnitName(unit?.name ?? "");
    setUnitCode(unit?.code ?? "");
    setUnitAddress(unit?.address ?? "");
    setUnitStatus((unit?.status as SstCompanyStatus | undefined) ?? "ativa");
    setUnitDialog(true);
  };

  const saveUnit = async () => {
    if (!selectedCompanyId) return;
    if (!unitName.trim()) {
      toast.warning("Informe o nome da unidade.");
      return;
    }
    setSaving(true);
    try {
      if (editingUnit) {
        await updateSstUnit(editingUnit.id, {
          name: unitName,
          code: unitCode,
          address: unitAddress,
          status: unitStatus,
        });
        toast.success("Unidade atualizada");
      } else {
        await createSstUnit({
          companyId: selectedCompanyId,
          name: unitName,
          code: unitCode,
          address: unitAddress,
          status: unitStatus,
        });
        toast.success("Unidade criada");
      }
      setUnitDialog(false);
      await loadCompanyData(selectedCompanyId);
    } catch (error) {
      toast.error("Falha ao salvar a unidade", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const openMemberDialog = (member?: SstMember) => {
    if (!canManageAccess || !selectedCompanyId) return;
    setEditingMember(member ?? null);
    setMemberUserId(member?.user_id ?? "");
    setMemberRole((member?.role as SstRole | undefined) ?? "sst_viewer");
    setMemberStatus(
      (member?.membership_status as SstMemberStatus | undefined) ?? "ativo",
    );
    setMemberDialog(true);
    void loadProfiles();
  };

  const saveMember = async () => {
    if (!selectedCompanyId) return;
    if (!memberUserId) {
      toast.warning("Selecione um usuário.");
      return;
    }
    setSaving(true);
    try {
      await assignSstMember({
        companyId: selectedCompanyId,
        userId: memberUserId,
        role: memberRole,
        status: memberStatus,
      });
      toast.success(editingMember ? "Acesso atualizado" : "Acesso adicionado");
      setMemberDialog(false);
      await loadCompanyData(selectedCompanyId);
    } catch (error) {
      toast.error("Falha ao salvar o acesso", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const removeMember = async (member: SstMember) => {
    if (!selectedCompanyId) return;
    if (
      !window.confirm(
        `Remover o acesso SST de ${member.display_name || member.username} nesta empresa?`,
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      await removeSstMember(selectedCompanyId, member.user_id);
      toast.success("Acesso removido");
      await loadCompanyData(selectedCompanyId);
    } catch (error) {
      toast.error("Falha ao remover o acesso", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const refresh = () => {
    void loadCompanies(selectedCompanyId);
    if (selectedCompanyId) {
      void loadCompanyData(selectedCompanyId);
    }
  };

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
          icon={HardHat}
          title="QualyFlow SST — Fundação"
          description="Empresas, unidades e acessos do módulo de Segurança e Saúde no Trabalho."
        />
        <Card className="p-6">
          <p className="text-sm font-medium text-foreground">Sem acesso ao módulo SST</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Seu usuário ainda não possui vínculo ativo com uma empresa SST. Solicite ao
            administrador do módulo que atribua seu acesso.
          </p>
        </Card>
      </div>
    );
  }

  const companySelector =
    companies.length > 0 ? (
      <div className="max-w-md space-y-1.5">
        <Label htmlFor="sst-company-select">Empresa</Label>
        <select
          id="sst-company-select"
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
    ) : null;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={HardHat}
        title="QualyFlow SST — Fundação"
        description="Cadastro real de empresas, unidades e acessos do SST. As permissões são aplicadas no banco por empresa; Qualidade e Auditor permanecem independentes."
        actions={
          <Button type="button" variant="glass" onClick={refresh} disabled={loadingCompanies}>
            <RefreshCw className={`h-4 w-4 ${loadingCompanies ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        }
      />

      <SstSectionNav />

      <Tabs defaultValue="empresas" className="space-y-5">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="empresas" className="gap-1.5">
            <Building2 className="h-3.5 w-3.5" />
            Empresas
          </TabsTrigger>
          <TabsTrigger value="unidades" className="gap-1.5">
            <MapPin className="h-3.5 w-3.5" />
            Unidades
          </TabsTrigger>
          <TabsTrigger value="acessos" className="gap-1.5">
            <Users className="h-3.5 w-3.5" />
            Acessos
          </TabsTrigger>
        </TabsList>

        <TabsContent value="empresas" className="space-y-4">
          {!isPlatformAdmin && (
            <p className="text-xs text-muted-foreground">
              A criação de novas empresas é feita pelo gestor do QualyFlow. Você administra as
              empresas às quais está vinculado.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {companies.length} empresa(s) disponível(is) para o seu usuário.
            </p>
            {isPlatformAdmin && (
              <Button type="button" variant="glow" onClick={() => openCompanyDialog()}>
                <Plus className="h-4 w-4" />
                Nova empresa
              </Button>
            )}
          </div>

          {loadingCompanies ? (
            <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando empresas...
            </Card>
          ) : companies.length === 0 ? (
            <Card className="p-6">
              <p className="text-sm font-medium">Nenhuma empresa cadastrada.</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {isPlatformAdmin
                  ? "Crie a primeira empresa SST para começar."
                  : "Você ainda não está vinculado a uma empresa SST."}
              </p>
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {companies.map((company) => {
                const canEditCompany =
                  isPlatformAdmin || roleFor(company.id) === "sst_admin";
                return (
                  <Card key={company.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {company.name}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {company.document || "Documento não informado"}
                        </p>
                      </div>
                      <Badge variant={company.status === "ativa" ? "default" : "outline"}>
                        {STATUS_LABELS[company.status] ?? company.status}
                      </Badge>
                    </div>
                    {canEditCompany && (
                      <div className="mt-3 flex justify-end">
                        <Button
                          type="button"
                          size="sm"
                          variant="glass"
                          onClick={() => openCompanyDialog(company)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Editar
                        </Button>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="unidades" className="space-y-4">
          {companySelector}
          {!selectedCompany ? (
            <Card className="p-6 text-sm text-muted-foreground">
              Selecione ou cadastre uma empresa para gerenciar unidades.
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  Unidades de <strong className="text-foreground">{selectedCompany.name}</strong>
                </p>
                {canManageUnits && (
                  <Button type="button" variant="glow" onClick={() => openUnitDialog()}>
                    <Plus className="h-4 w-4" />
                    Nova unidade
                  </Button>
                )}
              </div>
              {loadingData ? (
                <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Carregando unidades...
                </Card>
              ) : units.length === 0 ? (
                <Card className="p-6 text-sm text-muted-foreground">
                  Nenhuma unidade cadastrada para esta empresa.
                </Card>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {units.map((unit) => (
                    <Card key={unit.id} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {unit.name}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {unit.code ? `Código: ${unit.code}` : "Sem código"}
                            {unit.address ? ` • ${unit.address}` : ""}
                          </p>
                        </div>
                        <Badge variant={unit.status === "ativa" ? "default" : "outline"}>
                          {STATUS_LABELS[unit.status] ?? unit.status}
                        </Badge>
                      </div>
                      {canManageUnits && (
                        <div className="mt-3 flex justify-end">
                          <Button
                            type="button"
                            size="sm"
                            variant="glass"
                            onClick={() => openUnitDialog(unit)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </Button>
                        </div>
                      )}
                    </Card>
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="acessos" className="space-y-4">
          {companySelector}
          {!selectedCompany ? (
            <Card className="p-6 text-sm text-muted-foreground">
              Selecione ou cadastre uma empresa para gerenciar acessos.
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm text-muted-foreground">
                    Pessoas vinculadas a{" "}
                    <strong className="text-foreground">{selectedCompany.name}</strong>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Perfis possíveis: Administrador SST, Gestor SST, Técnico SST e Consulta SST.
                  </p>
                </div>
                {canManageAccess && (
                  <Button type="button" variant="glow" onClick={() => openMemberDialog()}>
                    <UserPlus className="h-4 w-4" />
                    Adicionar acesso
                  </Button>
                )}
              </div>

              <p className="text-xs text-muted-foreground">
                As contas de login são criadas pelo gestor do QualyFlow.{" "}
                {isPlatformAdmin && (
                  <>
                    Abra{" "}
                    <Link to="/usuarios" className="font-medium text-primary hover:underline">
                      Usuários
                    </Link>{" "}
                    para criar uma conta e depois vincule a pessoa aqui.
                  </>
                )}
                {!isPlatformAdmin && "Depois, vincule uma conta existente a esta empresa."}
              </p>

              {loadingData ? (
                <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Carregando acessos...
                </Card>
              ) : members.length === 0 ? (
                <Card className="p-6 text-sm text-muted-foreground">
                  Nenhuma pessoa vinculada a esta empresa.
                </Card>
              ) : (
                <div className="space-y-2">
                  {members.map((member) => {
                    const roleName = member.role
                      ? (SST_ROLE_LABELS[member.role as SstRole] ?? member.role)
                      : "Sem papel SST";
                    return (
                      <Card key={member.user_id} className="p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground">
                              {member.display_name || `@${member.username}`}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              @{member.username} • {roleName}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline">
                              {STATUS_LABELS[member.membership_status] ??
                                member.membership_status}
                            </Badge>
                            {member.role_status === "inativo" && (
                              <Badge variant="outline">Papel inativo</Badge>
                            )}
                            {canManageAccess && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="glass"
                                  onClick={() => openMemberDialog(member)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  Editar
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => void removeMember(member)}
                                  disabled={saving}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Remover
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={companyDialog} onOpenChange={setCompanyDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingCompany ? "Editar empresa" : "Nova empresa SST"}</DialogTitle>
            <DialogDescription>
              A empresa é compartilhada com futuras estruturas SST. O Qualy Auditor não é alterado.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="sst-company-name">Nome</Label>
              <Input
                id="sst-company-name"
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
                placeholder="Razão social ou nome da empresa"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sst-company-document">CNPJ / documento</Label>
              <Input
                id="sst-company-document"
                value={companyDocument}
                onChange={(event) => setCompanyDocument(event.target.value)}
                placeholder="Opcional"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sst-company-status">Situação</Label>
              <select
                id="sst-company-status"
                className={SELECT_CLASS}
                value={companyStatus}
                onChange={(event) => setCompanyStatus(event.target.value as SstCompanyStatus)}
              >
                <option value="ativa">Ativa</option>
                <option value="inativa">Inativa</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setCompanyDialog(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="glow" onClick={() => void saveCompany()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={unitDialog} onOpenChange={setUnitDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingUnit ? "Editar unidade" : "Nova unidade"}</DialogTitle>
            <DialogDescription>
              Unidade vinculada à empresa selecionada.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="sst-unit-name">Nome</Label>
              <Input
                id="sst-unit-name"
                value={unitName}
                onChange={(event) => setUnitName(event.target.value)}
                placeholder="Ex.: Unidade Centro"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sst-unit-code">Código</Label>
                <Input
                  id="sst-unit-code"
                  value={unitCode}
                  onChange={(event) => setUnitCode(event.target.value)}
                  placeholder="Opcional"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sst-unit-status">Situação</Label>
                <select
                  id="sst-unit-status"
                  className={SELECT_CLASS}
                  value={unitStatus}
                  onChange={(event) => setUnitStatus(event.target.value as SstCompanyStatus)}
                >
                  <option value="ativa">Ativa</option>
                  <option value="inativa">Inativa</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sst-unit-address">Endereço</Label>
              <Input
                id="sst-unit-address"
                value={unitAddress}
                onChange={(event) => setUnitAddress(event.target.value)}
                placeholder="Opcional"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setUnitDialog(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="glow" onClick={() => void saveUnit()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={memberDialog} onOpenChange={setMemberDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingMember ? "Editar acesso SST" : "Adicionar acesso SST"}</DialogTitle>
            <DialogDescription>
              O vínculo e o papel valem apenas para o módulo SST da empresa selecionada.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="sst-member-user">Usuário</Label>
              {editingMember ? (
                <p className="rounded-md border border-border/60 bg-glass/20 px-3 py-2 text-sm">
                  {editingMember.display_name || `@${editingMember.username}`} (@
                  {editingMember.username})
                </p>
              ) : (
                <select
                  id="sst-member-user"
                  className={SELECT_CLASS}
                  value={memberUserId}
                  onChange={(event) => setMemberUserId(event.target.value)}
                >
                  <option value="">Selecione...</option>
                  {profiles.map((profile) => (
                    <option key={profile.user_id} value={profile.user_id}>
                      {profile.display_name || `@${profile.username}`} (@{profile.username})
                      {profile.status !== "ativo" ? ` — ${profile.status}` : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sst-member-role">Papel SST</Label>
                <select
                  id="sst-member-role"
                  className={SELECT_CLASS}
                  value={memberRole}
                  onChange={(event) => setMemberRole(event.target.value as SstRole)}
                >
                  {SST_ROLE_OPTIONS.map((role) => (
                    <option key={role} value={role}>
                      {SST_ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sst-member-status">Situação</Label>
                <select
                  id="sst-member-status"
                  className={SELECT_CLASS}
                  value={memberStatus}
                  onChange={(event) =>
                    setMemberStatus(event.target.value as SstMemberStatus)
                  }
                >
                  <option value="ativo">Ativo</option>
                  <option value="inativo">Inativo</option>
                </select>
              </div>
            </div>
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              As regras de acesso são verificadas no banco; o papel de Qualidade não é alterado.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setMemberDialog(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="glow" onClick={() => void saveMember()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
