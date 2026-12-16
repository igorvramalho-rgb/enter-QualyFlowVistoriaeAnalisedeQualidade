import { useCallback, useEffect, useState } from "react";
import {
  ClipboardList,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
} from "lucide-react";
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
import { fetchSstCompanies, fetchSstUnits, type SstCompany, type SstUnit } from "@/lib/sst";
import {
  createSimpleItem,
  createWorker,
  fetchSimpleItems,
  fetchWorkers,
  updateSimpleItem,
  updateWorker,
  type SstSimpleInput,
  type SstSimpleItem,
  type SstSimpleTable,
  type SstWorker,
} from "@/lib/sst-registry";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";
const TEXTAREA_CLASS =
  "flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm";
const STATUS_LABELS: Record<string, string> = { ativo: "Ativo", inativo: "Inativo" };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

interface SimpleConfig {
  table: SstSimpleTable;
  tab: string;
  label: string;
  singular: string;
  hasUnit: boolean;
  isEquipment?: boolean;
}

const SIMPLE_CONFIGS: SimpleConfig[] = [
  { table: "sst_sectors", tab: "setores", label: "Setores", singular: "setor", hasUnit: true },
  { table: "sst_positions", tab: "cargos", label: "Cargos", singular: "cargo", hasUnit: true },
  { table: "sst_functions", tab: "funcoes", label: "Funções", singular: "função", hasUnit: true },
  { table: "sst_environments", tab: "ambientes", label: "Ambientes", singular: "ambiente", hasUnit: true },
  { table: "sst_activities", tab: "atividades", label: "Atividades", singular: "atividade", hasUnit: true },
  { table: "sst_equipment", tab: "equipamentos", label: "Equipamentos", singular: "equipamento", hasUnit: true, isEquipment: true },
];

interface SimpleForm {
  name: string;
  code: string;
  unitId: string;
  description: string;
  status: "ativo" | "inativo";
  manufacturer: string;
  serial: string;
  location: string;
  itemKind: string;
  caNumber: string;
  caValidUntil: string;
}

const EMPTY_SIMPLE_FORM: SimpleForm = {
  name: "",
  code: "",
  unitId: "",
  description: "",
  status: "ativo",
  manufacturer: "",
  serial: "",
  location: "",
  itemKind: "equipamento",
  caNumber: "",
  caValidUntil: "",
};

interface WorkerForm {
  name: string;
  registration: string;
  document: string;
  admissionDate: string;
  unitId: string;
  sectorId: string;
  positionId: string;
  functionId: string;
  environmentId: string;
  activityId: string;
  status: "ativo" | "inativo";
  notes: string;
}

const EMPTY_WORKER_FORM: WorkerForm = {
  name: "",
  registration: "",
  document: "",
  admissionDate: "",
  unitId: "",
  sectorId: "",
  positionId: "",
  functionId: "",
  environmentId: "",
  activityId: "",
  status: "ativo",
  notes: "",
};

function unitName(units: SstUnit[], id: string | null | undefined): string {
  return units.find((unit) => unit.id === id)?.name ?? "Empresa (sem unidade)";
}

function itemName(items: SstSimpleItem[], id: string | null | undefined): string {
  return items.find((item) => item.id === id)?.name ?? "—";
}

function SimpleRegistry({
  config,
  companyId,
  units,
  canManage,
  refreshKey,
}: {
  config: SimpleConfig;
  companyId: string;
  units: SstUnit[];
  canManage: boolean;
  refreshKey: number;
}) {
  const [rows, setRows] = useState<SstSimpleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SstSimpleItem | null>(null);
  const [form, setForm] = useState<SimpleForm>(EMPTY_SIMPLE_FORM);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await fetchSimpleItems(config.table, companyId));
    } catch (error) {
      toast.error(`Não foi possível carregar ${config.label.toLowerCase()}`, {
        description: errorMessage(error),
      });
    } finally {
      setLoading(false);
    }
  }, [config.table, config.label, companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const openDialog = (item?: SstSimpleItem) => {
    setEditing(item ?? null);
    setForm(
      item
        ? {
            name: item.name,
            code: item.code ?? "",
            unitId: item.unit_id ?? "",
            description: item.description ?? "",
            status: item.status === "inativo" ? "inativo" : "ativo",
            manufacturer: item.manufacturer ?? "",
            serial: item.serial ?? "",
            location: item.location ?? "",
            itemKind: item.item_kind ?? "equipamento",
            caNumber: item.ca_number ?? "",
            caValidUntil: item.ca_valid_until ?? "",
          }
        : EMPTY_SIMPLE_FORM,
    );
    setDialogOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      toast.warning("Informe o nome.");
      return;
    }
    const input: SstSimpleInput = {
      companyId,
      unitId: form.unitId || null,
      name: form.name,
      code: form.code,
      description: form.description,
      status: form.status,
      manufacturer: form.manufacturer,
      serial: form.serial,
      location: form.location,
      itemKind: form.itemKind,
      caNumber: form.caNumber,
      caValidUntil: form.caValidUntil,
    };
    setSaving(true);
    try {
      if (editing) {
        await updateSimpleItem(config.table, editing.id, input);
        toast.success(`${config.singular[0].toUpperCase()}${config.singular.slice(1)} atualizado`);
      } else {
        await createSimpleItem(config.table, input);
        toast.success(`${config.singular[0].toUpperCase()}${config.singular.slice(1)} criado`);
      }
      setDialogOpen(false);
      await load();
    } catch (error) {
      toast.error(`Falha ao salvar ${config.singular}`, { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{rows.length} registro(s).</p>
        {canManage && (
          <Button type="button" variant="glow" onClick={() => openDialog()}>
            <Plus className="h-4 w-4" />
            Novo {config.singular}
          </Button>
        )}
      </div>

      {loading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
        </Card>
      ) : rows.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Nenhum registro cadastrado nesta empresa.
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map((item) => (
            <Card key={item.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{item.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.code ? `Código: ${item.code} • ` : ""}
                    {item.unit_id ? unitName(units, item.unit_id) : "Empresa"}
                  </p>
                  {config.isEquipment && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.item_kind ? `Tipo: ${item.item_kind.toUpperCase()} • ` : ""}
                      {item.manufacturer ? `Fabricante: ${item.manufacturer} • ` : ""}
                      {item.serial ? `Série: ${item.serial} • ` : ""}
                      {item.location || "Local não informado"}
                      {item.ca_number ? ` • CA: ${item.ca_number}` : ""}
                      {item.ca_valid_until ? ` • Validade CA: ${item.ca_valid_until}` : ""}
                    </p>
                  )}
                  {item.description && (
                    <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
                      {item.description}
                    </p>
                  )}
                </div>
                <Badge variant={item.status === "ativo" ? "default" : "outline"}>
                  {STATUS_LABELS[item.status] ?? item.status}
                </Badge>
              </div>
              {canManage && (
                <div className="mt-3 flex justify-end">
                  <Button type="button" size="sm" variant="glass" onClick={() => openDialog(item)}>
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Editar ${config.singular}` : `Novo ${config.singular}`}
            </DialogTitle>
            <DialogDescription>
              Vinculado à empresa selecionada e, opcionalmente, a uma unidade.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="simple-name">Nome</Label>
              <Input
                id="simple-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="simple-code">Código</Label>
                <Input
                  id="simple-code"
                  value={form.code}
                  onChange={(event) => setForm({ ...form, code: event.target.value })}
                  placeholder="Opcional"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="simple-unit">Unidade</Label>
                <select
                  id="simple-unit"
                  className={SELECT_CLASS}
                  value={form.unitId}
                  onChange={(event) => setForm({ ...form, unitId: event.target.value })}
                >
                  <option value="">Empresa (sem unidade)</option>
                  {units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {config.isEquipment && (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="simple-kind">Tipo de item</Label>
                    <select
                      id="simple-kind"
                      className={SELECT_CLASS}
                      value={form.itemKind}
                      onChange={(event) => setForm({ ...form, itemKind: event.target.value })}
                    >
                      <option value="equipamento">Equipamento</option>
                      <option value="epi">EPI</option>
                      <option value="epc">EPC</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="simple-ca">CA</Label>
                    <Input
                      id="simple-ca"
                      value={form.caNumber}
                      onChange={(event) => setForm({ ...form, caNumber: event.target.value })}
                      placeholder="Opcional"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="simple-ca-valid">Validade do CA</Label>
                    <Input
                      id="simple-ca-valid"
                      type="date"
                      value={form.caValidUntil}
                      onChange={(event) => setForm({ ...form, caValidUntil: event.target.value })}
                    />
                  </div>
                </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="simple-manufacturer">Fabricante</Label>
                  <Input
                    id="simple-manufacturer"
                    value={form.manufacturer}
                    onChange={(event) => setForm({ ...form, manufacturer: event.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="simple-serial">Número de série</Label>
                  <Input
                    id="simple-serial"
                    value={form.serial}
                    onChange={(event) => setForm({ ...form, serial: event.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="simple-location">Localização</Label>
                  <Input
                    id="simple-location"
                    value={form.location}
                    onChange={(event) => setForm({ ...form, location: event.target.value })}
                  />
                </div>
              </div>
              </>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="simple-description">Descrição / observações</Label>
              <textarea
                id="simple-description"
                className={TEXTAREA_CLASS}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="simple-status">Situação</Label>
              <select
                id="simple-status"
                className={SELECT_CLASS}
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as "ativo" | "inativo" })
                }
              >
                <option value="ativo">Ativo</option>
                <option value="inativo">Inativo</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="glow" onClick={() => void save()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function WorkersRegistry({
  companyId,
  units,
  canManage,
  refreshKey,
}: {
  companyId: string;
  units: SstUnit[];
  canManage: boolean;
  refreshKey: number;
}) {
  const [workers, setWorkers] = useState<SstWorker[]>([]);
  const [sectors, setSectors] = useState<SstSimpleItem[]>([]);
  const [positions, setPositions] = useState<SstSimpleItem[]>([]);
  const [functions, setFunctions] = useState<SstSimpleItem[]>([]);
  const [environments, setEnvironments] = useState<SstSimpleItem[]>([]);
  const [activities, setActivities] = useState<SstSimpleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SstWorker | null>(null);
  const [form, setForm] = useState<WorkerForm>(EMPTY_WORKER_FORM);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [workerRows, sectorRows, positionRows, functionRows, environmentRows, activityRows] =
        await Promise.all([
          fetchWorkers(companyId),
          fetchSimpleItems("sst_sectors", companyId),
          fetchSimpleItems("sst_positions", companyId),
          fetchSimpleItems("sst_functions", companyId),
          fetchSimpleItems("sst_environments", companyId),
          fetchSimpleItems("sst_activities", companyId),
        ]);
      setWorkers(workerRows);
      setSectors(sectorRows);
      setPositions(positionRows);
      setFunctions(functionRows);
      setEnvironments(environmentRows);
      setActivities(activityRows);
    } catch (error) {
      toast.error("Não foi possível carregar os trabalhadores", {
        description: errorMessage(error),
      });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const openDialog = (worker?: SstWorker) => {
    setEditing(worker ?? null);
    setForm(
      worker
        ? {
            name: worker.name,
            registration: worker.registration ?? "",
            document: worker.document ?? "",
            admissionDate: worker.admission_date ?? "",
            unitId: worker.unit_id ?? "",
            sectorId: worker.sector_id ?? "",
            positionId: worker.position_id ?? "",
            functionId: worker.function_id ?? "",
            environmentId: worker.environment_id ?? "",
            activityId: worker.activity_id ?? "",
            status: worker.status === "inativo" ? "inativo" : "ativo",
            notes: worker.notes ?? "",
          }
        : EMPTY_WORKER_FORM,
    );
    setDialogOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      toast.warning("Informe o nome do trabalhador.");
      return;
    }
    const payload = {
      unit_id: form.unitId || null,
      sector_id: form.sectorId || null,
      position_id: form.positionId || null,
      function_id: form.functionId || null,
      environment_id: form.environmentId || null,
      activity_id: form.activityId || null,
      name: form.name.trim(),
      registration: form.registration.trim() || null,
      document: form.document.trim() || null,
      admission_date: form.admissionDate || null,
      status: form.status,
      notes: form.notes.trim() || null,
    };
    setSaving(true);
    try {
      if (editing) {
        await updateWorker(editing.id, payload);
        toast.success("Trabalhador atualizado");
      } else {
        await createWorker({ ...payload, company_id: companyId });
        toast.success("Trabalhador criado");
      }
      setDialogOpen(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o trabalhador", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const selectProps = (
    id: string,
    label: string,
    value: string,
    options: { value: string; label: string }[],
    onChange: (value: string) => void,
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        className={SELECT_CLASS}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Não informado</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{workers.length} trabalhador(es).</p>
        {canManage && (
          <Button type="button" variant="glow" onClick={() => openDialog()}>
            <Plus className="h-4 w-4" />
            Novo trabalhador
          </Button>
        )}
      </div>

      {loading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
        </Card>
      ) : workers.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Nenhum trabalhador cadastrado nesta empresa.
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {workers.map((worker) => (
            <Card key={worker.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{worker.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {worker.registration ? `Matrícula: ${worker.registration} • ` : ""}
                    {unitName(units, worker.unit_id)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {itemName(sectors, worker.sector_id)} • {itemName(positions, worker.position_id)} •{" "}
                    {itemName(functions, worker.function_id)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {itemName(environments, worker.environment_id)} •{" "}
                    {itemName(activities, worker.activity_id)}
                  </p>
                </div>
                <Badge variant={worker.status === "ativo" ? "default" : "outline"}>
                  {STATUS_LABELS[worker.status] ?? worker.status}
                </Badge>
              </div>
              {canManage && (
                <div className="mt-3 flex justify-end">
                  <Button type="button" size="sm" variant="glass" onClick={() => openDialog(worker)}>
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Editar trabalhador" : "Novo trabalhador"}
            </DialogTitle>
            <DialogDescription>
              Dados cadastrais vinculados à empresa; os vínculos abaixo são opcionais.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="worker-name">Nome</Label>
                <Input
                  id="worker-name"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="worker-registration">Matrícula</Label>
                <Input
                  id="worker-registration"
                  value={form.registration}
                  onChange={(event) => setForm({ ...form, registration: event.target.value })}
                  placeholder="Opcional"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="worker-document">Documento / CPF</Label>
                <Input
                  id="worker-document"
                  value={form.document}
                  onChange={(event) => setForm({ ...form, document: event.target.value })}
                  placeholder="Opcional"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="worker-admission">Data de admissão</Label>
                <Input
                  id="worker-admission"
                  type="date"
                  value={form.admissionDate}
                  onChange={(event) => setForm({ ...form, admissionDate: event.target.value })}
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {selectProps(
                "worker-unit",
                "Unidade",
                form.unitId,
                units.map((unit) => ({ value: unit.id, label: unit.name })),
                (value) => setForm({ ...form, unitId: value }),
              )}
              {selectProps(
                "worker-sector",
                "Setor",
                form.sectorId,
                sectors.map((item) => ({ value: item.id, label: item.name })),
                (value) => setForm({ ...form, sectorId: value }),
              )}
              {selectProps(
                "worker-position",
                "Cargo",
                form.positionId,
                positions.map((item) => ({ value: item.id, label: item.name })),
                (value) => setForm({ ...form, positionId: value }),
              )}
              {selectProps(
                "worker-function",
                "Função",
                form.functionId,
                functions.map((item) => ({ value: item.id, label: item.name })),
                (value) => setForm({ ...form, functionId: value }),
              )}
              {selectProps(
                "worker-environment",
                "Ambiente",
                form.environmentId,
                environments.map((item) => ({ value: item.id, label: item.name })),
                (value) => setForm({ ...form, environmentId: value }),
              )}
              {selectProps(
                "worker-activity",
                "Atividade",
                form.activityId,
                activities.map((item) => ({ value: item.id, label: item.name })),
                (value) => setForm({ ...form, activityId: value }),
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="worker-notes">Observações</Label>
              <textarea
                id="worker-notes"
                className={TEXTAREA_CLASS}
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="worker-status">Situação</Label>
              <select
                id="worker-status"
                className={SELECT_CLASS}
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as "ativo" | "inativo" })
                }
              >
                <option value="ativo">Ativo</option>
                <option value="inativo">Inativo</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="glow" onClick={() => void save()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SstTechnical() {
  const { isPlatformAdmin, roleFor, loading: accessLoading, hasAccess } = useSstAccess();
  const [companies, setCompanies] = useState<SstCompany[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [units, setUnits] = useState<SstUnit[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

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

  useEffect(() => {
    if (hasAccess) void loadCompanies();
  }, [hasAccess, loadCompanies]);

  useEffect(() => {
    if (!selectedCompanyId) {
      setUnits([]);
      return;
    }
    let active = true;
    fetchSstUnits(selectedCompanyId)
      .then((rows) => {
        if (active) setUnits(rows);
      })
      .catch((error) => {
        if (active) setUnits([]);
        toast.error("Não foi possível carregar as unidades", { description: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [selectedCompanyId, refreshKey]);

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
          icon={ClipboardList}
          title="QualyFlow SST — Cadastro técnico"
          description="Trabalhadores, setores, cargos, funções, ambientes, atividades e equipamentos."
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

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ClipboardList}
        title="QualyFlow SST — Cadastro técnico"
        description="Dados técnicos da empresa e das unidades, usados como base para os modelos documentais. Acesso e edição seguem as permissões SST por empresa."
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

      {loading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando empresas...
        </Card>
      ) : companies.length === 0 ? (
        <Card className="p-6">
          <p className="text-sm font-medium">Nenhuma empresa SST disponível.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Cadastre a empresa na seção Fundação para começar o cadastro técnico.
          </p>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="max-w-md space-y-1.5">
              <Label htmlFor="sst-tech-company">Empresa</Label>
              <select
                id="sst-tech-company"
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
                  ? "Seu papel permite incluir e editar os cadastros desta empresa."
                  : "Seu papel permite consultar os cadastros desta empresa."}
              </p>
            )}
          </div>

          {selectedCompanyId && (
            <Tabs defaultValue="trabalhadores" className="space-y-4">
              <TabsList className="h-auto flex-wrap justify-start">
                <TabsTrigger value="trabalhadores">Trabalhadores</TabsTrigger>
                <TabsTrigger value="setores">Setores</TabsTrigger>
                <TabsTrigger value="cargos">Cargos</TabsTrigger>
                <TabsTrigger value="funcoes">Funções</TabsTrigger>
                <TabsTrigger value="ambientes">Ambientes</TabsTrigger>
                <TabsTrigger value="atividades">Atividades</TabsTrigger>
                <TabsTrigger value="equipamentos">Equipamentos</TabsTrigger>
              </TabsList>

              <TabsContent value="trabalhadores">
                <WorkersRegistry
                  companyId={selectedCompanyId}
                  units={units}
                  canManage={canManage}
                  refreshKey={refreshKey}
                />
              </TabsContent>
              {SIMPLE_CONFIGS.map((config) => (
                <TabsContent key={config.table} value={config.tab}>
                  <SimpleRegistry
                    config={config}
                    companyId={selectedCompanyId}
                    units={units}
                    canManage={canManage}
                    refreshKey={refreshKey}
                  />
                </TabsContent>
              ))}
            </Tabs>
          )}
        </>
      )}
    </div>
  );
}
