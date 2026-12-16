import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Loader2, Pencil, Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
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
import type { SstCompany, SstUnit } from "@/lib/sst";
import type { SstTechnicalContext, SstSimpleItem } from "@/lib/sst-registry";
import { updateSimpleItem } from "@/lib/sst-registry";
import {
  buildDocumentData,
  createSstDocument,
  fetchDocModels,
  parseModelFields,
} from "@/lib/sst-docs";
import {
  createPpeItem,
  createPpeMovement,
  fetchPpeItems,
  fetchPpeMovements,
  type SstEquipment,
  type SstPpeMovement,
} from "@/lib/sst-operations";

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

interface ItemForm {
  id: string | null;
  name: string;
  kind: "epi" | "epc";
  caNumber: string;
  caValidUntil: string;
  manufacturer: string;
  code: string;
  unitId: string;
  notes: string;
}

const EMPTY_ITEM: ItemForm = {
  id: null,
  name: "",
  kind: "epi",
  caNumber: "",
  caValidUntil: "",
  manufacturer: "",
  code: "",
  unitId: "",
  notes: "",
};

interface MovementForm {
  itemId: string;
  workerId: string;
  type: string;
  date: string;
  quantity: string;
  reason: string;
  notes: string;
}

const today = new Date().toISOString().slice(0, 10);
const EMPTY_MOVEMENT: MovementForm = {
  itemId: "",
  workerId: "",
  type: "entrega",
  date: today,
  quantity: "1",
  reason: "",
  notes: "",
};

export function OpsPpe({
  company,
  companyId,
  units,
  technicalContext,
  canManage,
  canOperate,
  refreshKey,
}: {
  company: SstCompany | null;
  companyId: string;
  units: SstUnit[];
  technicalContext: SstTechnicalContext;
  canManage: boolean;
  canOperate: boolean;
  refreshKey: number;
}) {
  const navigate = useNavigate();
  const [items, setItems] = useState<SstEquipment[]>([]);
  const [movements, setMovements] = useState<SstPpeMovement[]>([]);
  const [loading, setLoading] = useState(false);
  const [itemDialog, setItemDialog] = useState(false);
  const [itemForm, setItemForm] = useState<ItemForm>(EMPTY_ITEM);
  const [movementDialog, setMovementDialog] = useState(false);
  const [movementForm, setMovementForm] = useState<MovementForm>(EMPTY_MOVEMENT);
  const [workerFilter, setWorkerFilter] = useState("");
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [itemRows, movementRows] = await Promise.all([
        fetchPpeItems(companyId),
        fetchPpeMovements(companyId),
      ]);
      setItems(itemRows);
      setMovements(movementRows);
    } catch (error) {
      toast.error("Não foi possível carregar EPI/EPC", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const workerName = (id: string | null) =>
    technicalContext.workers.find((worker) => worker.id === id)?.name ?? "Sem trabalhador";
  const itemName = (id: string) => items.find((item) => item.id === id)?.name ?? "Item removido";
  const filteredMovements = useMemo(
    () => (workerFilter ? movements.filter((movement) => movement.worker_id === workerFilter) : movements),
    [movements, workerFilter],
  );

  const openItem = (item?: SstEquipment) => {
    setItemForm(
      item
        ? {
            id: item.id,
            name: item.name,
            kind: item.item_kind === "epc" ? "epc" : "epi",
            caNumber: item.ca_number ?? "",
            caValidUntil: item.ca_valid_until ?? "",
            manufacturer: item.manufacturer ?? "",
            code: item.code ?? "",
            unitId: item.unit_id ?? "",
            notes: item.description ?? "",
          }
        : EMPTY_ITEM,
    );
    setItemDialog(true);
  };

  const saveItem = async () => {
    if (!itemForm.name.trim()) {
      toast.warning("Informe o nome do item.");
      return;
    }
    setSaving(true);
    try {
      if (itemForm.id) {
        await updateSimpleItem("sst_equipment", itemForm.id, {
          name: itemForm.name,
          itemKind: itemForm.kind,
          caNumber: itemForm.caNumber,
          caValidUntil: itemForm.caValidUntil,
          manufacturer: itemForm.manufacturer,
          code: itemForm.code,
          unitId: itemForm.unitId || null,
          description: itemForm.notes,
          status: "ativo",
        });
        toast.success("Item atualizado");
      } else {
        await createPpeItem({
          companyId,
          name: itemForm.name,
          itemKind: itemForm.kind,
          caNumber: itemForm.caNumber,
          caValidUntil: itemForm.caValidUntil || null,
          manufacturer: itemForm.manufacturer,
          code: itemForm.code,
          unitId: itemForm.unitId || null,
          notes: itemForm.notes,
        });
        toast.success("Item cadastrado");
      }
      setItemDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o item", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const saveMovement = async () => {
    if (!movementForm.itemId) {
      toast.warning("Selecione o item de EPI/EPC.");
      return;
    }
    const quantity = Number(movementForm.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      toast.warning("Informe uma quantidade válida.");
      return;
    }
    setSaving(true);
    try {
      await createPpeMovement({
        companyId,
        equipmentId: movementForm.itemId,
        workerId: movementForm.workerId || null,
        movementType: movementForm.type,
        movementDate: movementForm.date,
        quantity,
        reason: movementForm.reason,
        notes: movementForm.notes,
      });
      toast.success("Movimentação registrada");
      setMovementDialog(false);
      await load();
    } catch (error) {
      toast.error("Falha ao registrar a movimentação", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const generateReceipt = async (movement: SstPpeMovement) => {
    if (!canManage || !company) return;
    setGenerating(movement.id);
    try {
      const models = await fetchDocModels(companyId);
      const model = models.find(
        (item) => item.template_key === "ficha-entrega-epi" && item.is_active,
      );
      if (!model) {
        toast.info("O modelo Ficha de Entrega de EPI não está ativo na biblioteca.");
        return;
      }
      const fields = parseModelFields(model.fields);
      const context = {
        worker_id: movement.worker_id,
        equipment_id: movement.equipment_id,
      };
      const base = buildDocumentData(
        fields,
        technicalContext,
        context,
        company,
        {
          data: movement.movement_date,
          quantidade: String(movement.quantity),
          observacoes: movement.reason ?? movement.notes ?? "",
        },
      );
      const id = await createSstDocument({
        companyId,
        unitId: null,
        modelId: model.id,
        title: `Ficha de Entrega de EPI — ${workerName(movement.worker_id)}`,
        data: base,
        context,
      });
      toast.success("Ficha criada como rascunho");
      navigate(`/sst/documentos/${id}`);
    } catch (error) {
      toast.error("Falha ao gerar a ficha", { description: errorMessage(error) });
    } finally {
      setGenerating(null);
    }
  };

  const currentWorker = workerFilter
    ? technicalContext.workers.find((worker) => worker.id === workerFilter)
    : null;

  return (
    <div className="space-y-4">
      <Tabs defaultValue="itens" className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="itens">Itens EPI/EPC</TabsTrigger>
          <TabsTrigger value="movimentacoes">Movimentações</TabsTrigger>
        </TabsList>

        <TabsContent value="itens" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{items.length} item(ns) de EPI/EPC.</p>
            {canManage && (
              <Button type="button" variant="glow" onClick={() => openItem()}>
                <Plus className="h-4 w-4" />
                Novo item
              </Button>
            )}
          </div>
          {loading ? (
            <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando itens...
            </Card>
          ) : items.length === 0 ? (
            <Card className="p-6 text-sm text-muted-foreground">
              Nenhum EPI/EPC cadastrado. O catálogo usa o mesmo cadastro de equipamentos da empresa.
            </Card>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {items.map((item) => {
                const expired = item.ca_valid_until ? item.ca_valid_until < new Date().toISOString().slice(0, 10) : false;
                return (
                  <Card key={item.id} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{item.name}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {item.item_kind.toUpperCase()}
                          {item.ca_number ? ` • CA ${item.ca_number}` : ""}
                          {item.ca_valid_until ? ` • validade ${dateLabel(item.ca_valid_until)}` : ""}
                        </p>
                        {item.manufacturer && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Fabricante: {item.manufacturer}
                            {item.code ? ` • Código: ${item.code}` : ""}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {expired && <Badge variant="destructive">CA vencido</Badge>}
                        {canManage && (
                          <Button type="button" size="sm" variant="glass" onClick={() => openItem(item)}>
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </Button>
                        )}
                      </div>
                    </div>
                    {item.description && (
                      <p className="mt-2 text-xs text-muted-foreground">{item.description}</p>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="movimentacoes" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="max-w-xs space-y-1.5">
              <Label htmlFor="ppe-worker-filter">Histórico por trabalhador</Label>
              <select
                id="ppe-worker-filter"
                className={SELECT_CLASS}
                value={workerFilter}
                onChange={(event) => setWorkerFilter(event.target.value)}
              >
                <option value="">Todos os trabalhadores</option>
                {technicalContext.workers.map((worker) => (
                  <option key={worker.id} value={worker.id}>{worker.name}</option>
                ))}
              </select>
            </div>
            {canOperate && (
              <Button
                type="button"
                variant="glow"
                onClick={() => {
                  setMovementForm({ ...EMPTY_MOVEMENT, workerId: workerFilter });
                  setMovementDialog(true);
                }}
                disabled={items.length === 0}
              >
                <Plus className="h-4 w-4" />
                Nova movimentação
              </Button>
            )}
          </div>
          {currentWorker && (
            <p className="text-xs text-muted-foreground">
              Exibindo o histórico de <strong className="text-foreground">{currentWorker.name}</strong>.
            </p>
          )}
          {filteredMovements.length === 0 ? (
            <Card className="p-6 text-sm text-muted-foreground">
              Nenhuma movimentação registrada para este filtro.
            </Card>
          ) : (
            <div className="space-y-2">
              {filteredMovements.map((movement) => (
                <Card key={movement.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {movement.movement_type} — {itemName(movement.equipment_id)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {workerName(movement.worker_id)} • {dateLabel(movement.movement_date)} •{" "}
                        {movement.quantity} unidade(s)
                      </p>
                      {movement.reason && (
                        <p className="mt-1 text-xs text-muted-foreground">{movement.reason}</p>
                      )}
                    </div>
                    {canManage && movement.worker_id && (
                      <Button
                        type="button"
                        size="sm"
                        variant="glass"
                        onClick={() => void generateReceipt(movement)}
                        disabled={generating === movement.id}
                      >
                        {generating === movement.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FileText className="h-3.5 w-3.5" />
                        )}
                        Gerar ficha
                      </Button>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={itemDialog} onOpenChange={setItemDialog}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{itemForm.id ? "Editar item EPI/EPC" : "Novo item EPI/EPC"}</DialogTitle>
            <DialogDescription>
              O catálogo é o mesmo cadastro de equipamentos da empresa; não há duplicação.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ppe-name">Nome</Label>
                <Input id="ppe-name" value={itemForm.name} onChange={(event) => setItemForm({ ...itemForm, name: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ppe-kind">Tipo</Label>
                <select id="ppe-kind" className={SELECT_CLASS} value={itemForm.kind} onChange={(event) => setItemForm({ ...itemForm, kind: event.target.value as "epi" | "epc" })}>
                  <option value="epi">EPI</option>
                  <option value="epc">EPC</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ppe-ca">CA</Label>
                <Input id="ppe-ca" value={itemForm.caNumber} onChange={(event) => setItemForm({ ...itemForm, caNumber: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ppe-ca-valid">Validade do CA</Label>
                <Input id="ppe-ca-valid" type="date" value={itemForm.caValidUntil} onChange={(event) => setItemForm({ ...itemForm, caValidUntil: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ppe-manufacturer">Fabricante</Label>
                <Input id="ppe-manufacturer" value={itemForm.manufacturer} onChange={(event) => setItemForm({ ...itemForm, manufacturer: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ppe-code">Código interno</Label>
                <Input id="ppe-code" value={itemForm.code} onChange={(event) => setItemForm({ ...itemForm, code: event.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ppe-unit">Unidade</Label>
              <select id="ppe-unit" className={SELECT_CLASS} value={itemForm.unitId} onChange={(event) => setItemForm({ ...itemForm, unitId: event.target.value })}>
                <option value="">Empresa</option>
                {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ppe-notes">Observações</Label>
              <textarea id="ppe-notes" className={TEXTAREA_CLASS} value={itemForm.notes} onChange={(event) => setItemForm({ ...itemForm, notes: event.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setItemDialog(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void saveItem()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={movementDialog} onOpenChange={setMovementDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Movimentação de EPI/EPC</DialogTitle>
            <DialogDescription>Entrega, substituição ou devolução com histórico por trabalhador.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="movement-type">Tipo</Label>
                <select id="movement-type" className={SELECT_CLASS} value={movementForm.type} onChange={(event) => setMovementForm({ ...movementForm, type: event.target.value })}>
                  <option value="entrega">Entrega</option>
                  <option value="substituicao">Substituição</option>
                  <option value="devolucao">Devolução</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="movement-date">Data</Label>
                <Input id="movement-date" type="date" value={movementForm.date} onChange={(event) => setMovementForm({ ...movementForm, date: event.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="movement-item">Item</Label>
              <select id="movement-item" className={SELECT_CLASS} value={movementForm.itemId} onChange={(event) => setMovementForm({ ...movementForm, itemId: event.target.value })}>
                <option value="">Selecione...</option>
                {items.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.item_kind.toUpperCase()})</option>)}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="movement-worker">Trabalhador</Label>
                <select id="movement-worker" className={SELECT_CLASS} value={movementForm.workerId} onChange={(event) => setMovementForm({ ...movementForm, workerId: event.target.value })}>
                  <option value="">Sem trabalhador (EPC)</option>
                  {technicalContext.workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="movement-quantity">Quantidade</Label>
                <Input id="movement-quantity" type="number" min="1" value={movementForm.quantity} onChange={(event) => setMovementForm({ ...movementForm, quantity: event.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="movement-reason">Motivo / observação</Label>
              <textarea id="movement-reason" className={TEXTAREA_CLASS} value={movementForm.reason} onChange={(event) => setMovementForm({ ...movementForm, reason: event.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setMovementDialog(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void saveMovement()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Registrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
