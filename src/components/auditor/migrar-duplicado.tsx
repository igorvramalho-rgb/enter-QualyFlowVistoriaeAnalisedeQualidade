import { useEffect, useState } from "react";
import { ArrowRightLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { CELLS, type CellKey } from "@/lib/auditor";
import { getActiveCycleId, useCycles, type AuditCycle } from "@/lib/cycles";
import { migrateDuplicateCase } from "@/lib/auditor-duplicates";

export interface MigrarDuplicadoDados {
  documentId: string | null;
  fac: string;
  os: string;
  fileName: string;
  existingFileName?: string;
  existingCycleId?: string | null;
  existingCycleName?: string;
  existingCell?: string;
}

interface MigrarDuplicadoProps extends MigrarDuplicadoDados {
  onMigrated: () => void;
}

interface MigrarDuplicadoDialogoProps extends MigrarDuplicadoDados {
  aberto: boolean;
  onOpenChange: (aberto: boolean) => void;
  onMigrated: () => void;
}

function rotuloCelula(valor?: string): string {
  if (!valor) {
    return "célula não identificada";
  }
  return CELLS[valor as CellKey]?.label ?? valor;
}

function destinoInicial(ciclos: AuditCycle[], cicloAtual?: string | null): string {
  const ativo = getActiveCycleId();
  const ativoValido = ativo && ciclos.some((ciclo) => ciclo.id === ativo) ? ativo : null;
  if (ativoValido && ativoValido !== cicloAtual) {
    return ativoValido;
  }
  return ciclos.find((ciclo) => ciclo.id !== cicloAtual)?.id ?? "";
}

/**
 * Diálogo compartilhado: mostra onde o arquivo já está e move a tratativa
 * existente para o ciclo escolhido. A célula e o histórico são mantidos.
 */
export function MigrarDuplicadoDialogo({
  aberto,
  onOpenChange,
  documentId,
  fac,
  os,
  fileName,
  existingFileName,
  existingCycleId,
  existingCycleName,
  existingCell,
  onMigrated,
}: MigrarDuplicadoDialogoProps) {
  const ciclos = useCycles();
  const [destino, setDestino] = useState("");
  const [migrando, setMigrando] = useState(false);

  const origemNome =
    ciclos.find((ciclo) => ciclo.id === existingCycleId)?.name || existingCycleName || "ciclo não identificado";
  const temCiclo = Boolean(existingCycleName || existingCycleId);
  const celula = rotuloCelula(existingCell);
  const arquivoExistente = existingFileName || fileName;
  const fvOs = [fac, os].filter(Boolean).join(" / ");
  const destinoNome = ciclos.find((ciclo) => ciclo.id === destino)?.name ?? "";

  useEffect(() => {
    if (!aberto) {
      return;
    }
    setDestino(destinoInicial(ciclos, existingCycleId));
  }, [aberto, ciclos, existingCycleId]);

  const migrar = async () => {
    if (!destino) {
      toast.error("Escolha o ciclo de destino");
      return;
    }
    if (destino === existingCycleId) {
      toast.info("O arquivo já está neste ciclo", {
        description: "Escolha outro ciclo para mover a tratativa.",
      });
      return;
    }

    setMigrando(true);
    try {
      const resultado = await migrateDuplicateCase({
        documentId,
        fac,
        os,
        fromCell: existingCell,
        toCycleId: destino,
      });
      if (resultado.alreadyThere) {
        toast.info("O arquivo já está neste ciclo");
        return;
      }
      toast.success(resultado.created ? "Tratativa criada no ciclo" : "Duplicado migrado", {
        description: resultado.created
          ? `O documento foi vinculado a uma nova tratativa em ${destinoNome || "outro ciclo"}, na célula ${celula}.`
          : `A tratativa agora está em ${destinoNome || "outro ciclo"} e a célula ${celula} foi mantida.`,
      });
      onMigrated();
      onOpenChange(false);
    } catch (problema) {
      toast.error("Não foi possível migrar", {
        description: problema instanceof Error ? problema.message : undefined,
      });
    } finally {
      setMigrando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Migrar duplicado para outro ciclo</DialogTitle>
          <DialogDescription>
            O arquivo <strong className="text-foreground">{arquivoExistente}</strong>
            {fvOs ? ` (FV/OS ${fvOs})` : ""}{" "}
            {temCiclo ? (
              <>
                já está em <strong className="text-foreground">{origemNome}</strong>, na célula{" "}
                <strong className="text-foreground">{celula}</strong>.
              </>
            ) : (
              <>
                já existe na base, ainda sem ciclo definido, na célula{" "}
                <strong className="text-foreground">{celula}</strong>.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-[11px]">
          <div className="rounded-md border border-glass-border/60 bg-glass/30 p-2.5">
            <p className="text-muted-foreground">
              Tentativa de importação: <span className="font-medium text-foreground">{fileName}</span>
            </p>
            <p className="mt-1 text-muted-foreground">
              A célula, os dados e o histórico são mantidos; muda apenas o ciclo da tratativa.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-foreground">Ciclo de destino</label>
            <Select value={destino} onValueChange={setDestino} disabled={migrando || ciclos.length === 0}>
              <SelectTrigger className="h-9">
                <SelectValue placeholder={ciclos.length === 0 ? "Nenhum ciclo disponível" : "Escolha o ciclo"} />
              </SelectTrigger>
              <SelectContent>
                {ciclos.map((ciclo) => (
                  <SelectItem key={ciclo.id} value={ciclo.id}>
                    {ciclo.name}
                    {ciclo.id === existingCycleId ? " (ciclo atual)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {destino && destino === existingCycleId && (
            <p className="rounded-md border border-warning/40 bg-warning/10 px-2.5 py-2 text-[10px] text-warning">
              O arquivo já está neste ciclo. Escolha outro destino para mover a tratativa.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={migrando}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="glow"
            onClick={() => void migrar()}
            disabled={migrando || !destino || destino === existingCycleId || ciclos.length === 0}
          >
            {migrando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRightLeft className="h-4 w-4" />}
            {migrando ? "Migrando..." : "Migrar para este ciclo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Botão pronto com o diálogo, usado na lista da importação. */
export function MigrarDuplicado({
  onMigrated,
  ...dados
}: MigrarDuplicadoProps) {
  const [aberto, setAberto] = useState(false);
  const podeMigrar = Boolean(dados.documentId || dados.fac || dados.os);

  return (
    <>
      <Button
        type="button"
        variant="glass"
        size="sm"
        onClick={() => setAberto(true)}
        disabled={!podeMigrar}
        className="h-7 shrink-0 px-2 text-[10px]"
        title={
          podeMigrar
            ? "Migrar este arquivo para outro ciclo"
            : "Não foi possível localizar a tratativa existente"
        }
      >
        <ArrowRightLeft className="h-3.5 w-3.5" />
        Migrar de ciclo
      </Button>

      <MigrarDuplicadoDialogo
        {...dados}
        aberto={aberto}
        onOpenChange={setAberto}
        onMigrated={onMigrated}
      />
    </>
  );
}
