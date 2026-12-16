import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { createActionPlan } from "@/lib/sst-operations";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível criar a ação.";
}

export interface QuickActionDefaults {
  title?: string;
  description?: string;
  originType: string;
  originId?: string | null;
  pgrPlanId?: string | null;
}

export function QuickActionDialog({
  open,
  onOpenChange,
  companyId,
  defaults,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string;
  defaults: QuickActionDefaults | null;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [responsible, setResponsible] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState("media");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && defaults) {
      setTitle(defaults.title ?? "");
      setDescription(defaults.description ?? "");
      setResponsible("");
      setDueDate("");
      setPriority("media");
    }
  }, [open, defaults]);

  const save = async () => {
    if (!defaults) return;
    if (!title.trim()) {
      toast.warning("Informe o título da ação.");
      return;
    }
    setSaving(true);
    try {
      await createActionPlan({
        companyId,
        pgrPlanId: defaults.pgrPlanId ?? null,
        originType: defaults.originType,
        originId: defaults.originId ?? null,
        title,
        description,
        responsibleName: responsible,
        dueDate: dueDate || null,
        priority,
      });
      toast.success("Ação registrada");
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error("Falha ao registrar a ação", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Nova ação</DialogTitle>
          <DialogDescription>
            A ação fica vinculada à origem atual e ao plano de ação da empresa.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="quick-action-title">Título</Label>
            <Input
              id="quick-action-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quick-action-description">Descrição</Label>
            <textarea
              id="quick-action-description"
              className="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="quick-action-responsible">Responsável</Label>
              <Input
                id="quick-action-responsible"
                value={responsible}
                onChange={(event) => setResponsible(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quick-action-due">Prazo</Label>
              <Input
                id="quick-action-due"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quick-action-priority">Prioridade</Label>
            <select
              id="quick-action-priority"
              className={SELECT_CLASS}
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
            >
              <option value="baixa">Baixa</option>
              <option value="media">Média</option>
              <option value="alta">Alta</option>
            </select>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="glass" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" variant="glow" onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar ação
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
