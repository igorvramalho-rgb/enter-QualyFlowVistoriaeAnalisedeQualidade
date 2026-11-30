import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { ArrowRightLeft, Download, FileUp, FileWarning, Loader2, StopCircle, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/sonner";
import {
  getQueueState,
  startImport,
  stopImport,
  subscribeQueue,
} from "@/lib/auditor-queue";
import { CELLS, cellLabel, type CellKey } from "@/lib/auditor";
import { downloadCsv } from "@/lib/csv";
import { useCycles } from "@/lib/cycles";
import type { BatchDuplicate, BatchResult } from "@/lib/auditor-save";
import { deleteDuplicateUploadsForDetails } from "@/lib/auditor-duplicates";
import { MigrarDuplicado, MigrarDuplicadosLoteDialogo } from "@/components/auditor/migrar-duplicado";

/** Limite operacional por importação. */
const MAX_FILES = 1000;

const isPdf = (file: File) => /\.pdf$/i.test(file.name) || file.type === "application/pdf";

/**
 * Importação manual em lote, direto na célula escolhida.
 * A fila vive fora do componente: sair da tela não reinicia o processo.
 */
export function AuditorImport({ cell, onSaved }: { cell: CellKey; onSaved: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [ocr, setOcr] = useState(false);
  const [abrirFalhas, setAbrirFalhas] = useState(false);
  const [migrados, setMigrados] = useState<Set<string>>(new Set());
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [loteOpen, setLoteOpen] = useState(false);
  const [excluirOpen, setExcluirOpen] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const estado = useSyncExternalStore(subscribeQueue, getQueueState, getQueueState);
  const ultimo = useRef<BatchResult | null>(null);
  const ciclos = useCycles();

  useEffect(() => {
    if (!estado.result || estado.result === ultimo.current) {
      return;
    }
    ultimo.current = estado.result;
    setMigrados(new Set());
    setSelecionados(new Set());

    const r = estado.result;
    const partes = [`${r.registrados} registrado(s)`];
    if (r.duplicados) partes.push(`${r.duplicados} duplicado(s) — localizados abaixo`);
    if (r.pendentes) partes.push(`${r.pendentes} com PDF pendente`);
    if (r.falhas) partes.push(`${r.falhas} falha(s)`);
    const descricao = r.primeiroErro ? `${partes.join(" · ")} — ${r.primeiroErro}` : partes.join(" · ");

    if (r.registrados > 0 || r.movidos > 0) {
      toast.success("Importação concluída", { description: descricao });
    } else {
      toast.warning("Nenhum documento novo foi registrado", { description: descricao });
    }
    onSaved();
  }, [estado.result, onSaved]);

  useEffect(() => {
    if (estado.error) {
      toast.error("Falha na importação", { description: estado.error });
    }
  }, [estado.error]);

  // Lote grande (até 1000 PDFs): evita perder o progresso por um F5 acidental.
  useEffect(() => {
    if (!estado.running) {
      return;
    }
    const avisar = (evento: BeforeUnloadEvent) => {
      evento.preventDefault();
      evento.returnValue = "";
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [estado.running]);

  const enviar = async (list: FileList | null) => {
    if (!list || list.length === 0) return;

    const todos = Array.from(list);
    const pdfs = todos.filter(isPdf);
    const ignorados = todos.length - pdfs.length;
    const arquivos = pdfs.slice(0, MAX_FILES);
    const excedentes = pdfs.length - arquivos.length;

    if (arquivos.length === 0) {
      toast.error("Nenhum PDF selecionado", { description: "A importação aceita apenas .pdf." });
      return;
    }
    if (ignorados > 0 || excedentes > 0) {
      toast.info("Seleção ajustada", {
        description: `${arquivos.length} PDF(s) na fila${ignorados ? ` · ${ignorados} ignorado(s)` : ""}${
          excedentes ? ` · ${excedentes} acima do limite de ${MAX_FILES}` : ""
        }`,
      });
    }

    await startImport(arquivos, cell, ocr);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  const percentual = estado.total > 0 ? Math.round((estado.done / estado.total) * 100) : 0;
  const nestaCelula = estado.running && estado.cell === cell;

  const duplicados = estado.result?.duplicadosDetalhe ?? [];
  const soDigitos = (valor: string) => (valor ?? "").replace(/\D/g, "");
  const chaveDuplicado = (item: BatchDuplicate) =>
    item.existingDocumentId ??
    (item.fac || item.os ? `${soDigitos(item.fac)}|${soDigitos(item.os)}` : item.fileName);
  const nomeCicloDuplicado = (item: BatchDuplicate) =>
    ciclos.find((ciclo) => ciclo.id === item.existingCycleId)?.name ||
    item.existingCycleName ||
    "ciclo não identificado";
  const duplicadosVisiveis = duplicados.filter((item) => !migrados.has(chaveDuplicado(item)));
  const duplicadosNaTela = duplicadosVisiveis.slice(0, 30);

  const alternarSelecionado = (item: BatchDuplicate) => {
    const chave = chaveDuplicado(item);
    setSelecionados((anteriores) => {
      const proximo = new Set(anteriores);
      if (proximo.has(chave)) {
        proximo.delete(chave);
      } else {
        proximo.add(chave);
      }
      return proximo;
    });
  };

  const todosSelecionados =
    duplicadosVisiveis.length > 0 &&
    duplicadosVisiveis.every((item) => selecionados.has(chaveDuplicado(item)));

  const alternarTodos = () => {
    setSelecionados(
      todosSelecionados ? new Set() : new Set(duplicadosVisiveis.map(chaveDuplicado)),
    );
  };

  const itensLote = duplicadosVisiveis.filter((item) =>
    selecionados.has(chaveDuplicado(item)),
  );

  const marcarMigrado = (item: BatchDuplicate) => {
    const chave = chaveDuplicado(item);
    setMigrados((anteriores) => {
      const proximo = new Set(anteriores);
      proximo.add(chave);
      return proximo;
    });
    setSelecionados((anteriores) => {
      const proximo = new Set(anteriores);
      proximo.delete(chave);
      return proximo;
    });
    onSaved();
  };

  const excluirTodos = async () => {
    if (duplicados.length === 0) {
      return;
    }
    setExcluindo(true);
    try {
      const resultado = await deleteDuplicateUploadsForDetails(
        duplicados.map((item) => ({
          existingDocumentId: item.existingDocumentId,
          fac: item.fac,
          os: item.os,
        })),
      );
      const partes = [`${resultado.logs} registro(s) apagado(s)`];
      if (resultado.files > 0) {
        partes.push(`${resultado.files} PDF(s) sem tratativa removido(s)`);
      }
      if (resultado.documents > 0) {
        partes.push(`${resultado.documents} documento(s) sem tratativa apagado(s)`);
      }
      if (resultado.preserved > 0) {
        partes.push(`${resultado.preserved} documento(s) com tratativa preservado(s)`);
      }
      toast.success("Duplicados excluídos", { description: partes.join(" · ") });
      setMigrados(new Set(duplicados.map(chaveDuplicado)));
      setSelecionados(new Set());
      setExcluirOpen(false);
      onSaved();
    } catch (problema) {
      toast.error("Não foi possível excluir", {
        description: problema instanceof Error ? problema.message : undefined,
      });
    } finally {
      setExcluindo(false);
    }
  };

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf"
          multiple
          className="hidden"
          disabled={estado.running}
          onChange={(event) => void enviar(event.target.files)}
        />
        <Button
          type="button"
          variant="glow"
          size="sm"
          disabled={estado.running}
          onClick={() => inputRef.current?.click()}
        >
          {estado.running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
          {estado.running ? "Importando..." : "Importar PDFs"}
        </Button>

        {estado.running && (
          <Button type="button" variant="outline" size="sm" onClick={stopImport}>
            <StopCircle className="h-3.5 w-3.5" />
            Parar
          </Button>
        )}

        <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <Switch checked={ocr} onCheckedChange={setOcr} disabled={estado.running} />
          OCR se não houver texto
        </label>

        <span className="text-[11px] text-muted-foreground">até {MAX_FILES} arquivos</span>
      </div>

      {estado.running && (
        <div className="mt-2">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span className="truncate">
              {nestaCelula ? "nesta célula" : `em ${estado.cell ? CELLS[estado.cell].label : "outra célula"}`} ·{" "}
              {estado.name || "preparando"} · {estado.done}/{estado.total}
            </span>
            <span>{percentual}%</span>
          </div>
          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percentual}%` }} />
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground">
            Falhas de rede são repetidas automaticamente. Mantenha esta aba aberta até concluir.
          </p>
        </div>
      )}

      {!estado.running && estado.result && (
        <Card className="mt-2 space-y-2 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <div>
                <p className="text-[11px] font-semibold text-foreground">Última importação</p>
                <p className="text-[11px] text-muted-foreground">
                  {[
                    `${estado.result.registrados} novo(s)`,
                    estado.result.duplicados > 0 ? `${estado.result.duplicados} duplicado(s) — localizados abaixo` : null,
                    estado.result.pendentes > 0 ? `${estado.result.pendentes} com PDF pendente` : null,
                    estado.result.falhas > 0 ? `${estado.result.falhas} com falha` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {estado.result.duplicados > 0 && (
                <Button asChild size="sm" variant="glass">
                  <Link to="/auditor/duplicados">Ver aba Duplicados</Link>
                </Button>
              )}
              {estado.result.falhasDetalhe.length > 0 && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="glass"
                    onClick={() =>
                      downloadCsv(
                        `falhas-importacao-${new Date().toISOString().slice(0, 10)}.csv`,
                        ["Arquivo", "Motivo"],
                        estado.result!.falhasDetalhe.map((item) => [item.fileName, item.error]),
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" />
                    Falhas (CSV)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setAbrirFalhas((anterior) => !anterior)}
                  >
                    {abrirFalhas ? "Ocultar motivos" : "Ver motivos"}
                  </Button>
                </>
              )}
            </div>
          </div>

          {abrirFalhas && estado.result.falhasDetalhe.length > 0 && (
            <ul className="max-h-44 space-y-1 overflow-auto rounded-md border border-glass-border/50 bg-glass/30 p-2 text-[11px]">
              {estado.result.falhasDetalhe.map((item) => (
                <li key={`${item.fileName}-${item.error.slice(0, 20)}`} className="flex gap-1">
                  <span className="font-medium text-foreground">{item.fileName}</span>
                  <span className="text-muted-foreground">— {item.error}</span>
                </li>
              ))}
            </ul>
          )}

          {duplicados.length > 0 && (
            <div className="space-y-1.5 border-t border-glass-border/50 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Duplicados desta importação — veja onde cada arquivo está
                </p>
                <div className="flex items-center gap-2">
                  <Link to="/auditor/duplicados" className="text-[10px] font-medium underline">
                    Ver todos
                  </Link>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-7 px-2 text-[10px]"
                    onClick={() => setExcluirOpen(true)}
                    disabled={duplicadosVisiveis.length === 0 || excluindo}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Excluir todos
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-md border border-glass-border/60 bg-glass/30 px-2 py-1.5">
                <Checkbox
                  checked={todosSelecionados}
                  onCheckedChange={() => alternarTodos()}
                  disabled={duplicadosVisiveis.length === 0}
                  aria-label="Selecionar todos os duplicados"
                />
                <span className="text-[10px] text-muted-foreground">Selecionar todos</span>
                <Button
                  type="button"
                  variant="glow"
                  size="sm"
                  className="h-7 px-2 text-[10px]"
                  onClick={() => setLoteOpen(true)}
                  disabled={itensLote.length === 0 || excluindo}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  Migrar selecionados ({itensLote.length})
                </Button>
              </div>

              {duplicadosVisiveis.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  Nenhum duplicado pendente nesta importação.
                </p>
              ) : (
                <ul className="max-h-64 space-y-1.5 overflow-auto pr-1">
                  {duplicadosNaTela.map((item, indice) => (
                    <li
                      key={`${chaveDuplicado(item)}-${indice}`}
                      className="rounded-md border border-glass-border/50 bg-glass/30 p-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <Checkbox
                            checked={selecionados.has(chaveDuplicado(item))}
                            onCheckedChange={() => alternarSelecionado(item)}
                            className="mt-0.5"
                            aria-label={`Selecionar ${item.fileName}`}
                          />
                          <div className="min-w-0">
                          <p className="truncate text-[11px] font-medium text-foreground" title={item.fileName}>
                            {item.fileName}
                          </p>
                          <p className="text-[10px] leading-relaxed text-muted-foreground">
                            {item.existingCycleName || item.existingCycleId ? (
                              <>
                                Já está em{" "}
                                <strong className="text-foreground">{nomeCicloDuplicado(item)}</strong>
                              </>
                            ) : (
                              <>O arquivo já existe na base, sem ciclo definido</>
                            )}
                            {item.existingCell ? ` · ${cellLabel(item.existingCell)}` : ""}
                            {item.existingFileName ? ` · arquivo ${item.existingFileName}` : ""}
                          </p>
                          {(item.fac || item.os) && (
                            <p className="auditor-num text-[10px] text-muted-foreground">
                              FV/OS {[item.fac, item.os].filter(Boolean).join(" / ")}
                            </p>
                          )}
                          </div>
                        </div>
                        <MigrarDuplicado
                          documentId={item.existingDocumentId}
                          fac={item.fac}
                          os={item.os}
                          fileName={item.fileName}
                          existingFileName={item.existingFileName}
                          existingCycleId={item.existingCycleId}
                          existingCycleName={item.existingCycleName}
                          existingCell={item.existingCell}
                          onMigrated={() => marcarMigrado(item)}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {duplicadosVisiveis.length > duplicadosNaTela.length && (
                <p className="text-[10px] text-muted-foreground">
                  Mostrando {duplicadosNaTela.length} de {duplicadosVisiveis.length}. Os demais estão na
                  aba Duplicados.
                </p>
              )}
            </div>
          )}
        </Card>
      )}

      <MigrarDuplicadosLoteDialogo
        aberto={loteOpen}
        onOpenChange={setLoteOpen}
        itens={itensLote}
        onMigrated={(resultado) => {
          const resolvidos = new Set(resultado.resolved);
          setMigrados((anteriores) => {
            const proximo = new Set(anteriores);
            for (const chave of resolvidos) {
              proximo.add(chave);
            }
            return proximo;
          });
          setSelecionados((anteriores) => {
            const proximo = new Set(anteriores);
            for (const chave of resolvidos) {
              proximo.delete(chave);
            }
            return proximo;
          });
          onSaved();
        }}
      />

      <Dialog open={excluirOpen} onOpenChange={setExcluirOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Excluir todos os duplicados desta importação</DialogTitle>
            <DialogDescription>
              Os registros de duplicidade desta importação serão apagados. Também serão
              removidos do armazenamento os PDFs e documentos que não têm nenhuma tratativa
              vinculada, para liberar espaço. Documentos com tratativa são preservados.
            </DialogDescription>
          </DialogHeader>
          <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Se algum duplicado precisa ser migrado para outro ciclo, faça a migração antes.
            Os PDFs sem tratativa serão apagados definitivamente; esta ação não pode ser desfeita.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setExcluirOpen(false)} disabled={excluindo}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" onClick={() => void excluirTodos()} disabled={excluindo}>
              {excluindo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Excluir definitivamente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
