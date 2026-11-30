import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, Loader2, RefreshCw, Search, Trash2, TriangleAlert, X } from "lucide-react";
import { AuditorShell } from "@/components/auditor/auditor-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { CELLS, type CellKey } from "@/lib/auditor";
import { useCycles } from "@/lib/cycles";
import { MigrarDuplicadoDialogo, MigrarDuplicadosLoteDialogo } from "@/components/auditor/migrar-duplicado";
import {
  buildDuplicatesWorkbook,
  deleteDuplicateUploads,
  fetchDuplicateUploads,
  type DuplicateUpload,
} from "@/lib/auditor-duplicates";

const dataBR = (valor: string | null) => {
  if (!valor) {
    return "—";
  }
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? "—" : data.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};

/**
 * Aba Duplicados: registro das importações que tentaram entrar com um PDF que
 * já existia. Mostra o ciclo, a célula e o arquivo de origem, permite migrar a
 * tratativa existente e, ao apagar, remove os PDFs/documentos sem tratativa.
 */
export default function AuditorDuplicados() {
  const [linhas, setLinhas] = useState<DuplicateUpload[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [apagarOpen, setApagarOpen] = useState(false);
  const [apagarTudo, setApagarTudo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [migrarLinha, setMigrarLinha] = useState<DuplicateUpload | null>(null);
  const [loteOpen, setLoteOpen] = useState(false);
  const ciclos = useCycles();

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      setLinhas(await fetchDuplicateUploads());
      setErro("");
    } catch (problema) {
      setErro(problema instanceof Error ? problema.message : "Falha ao carregar os duplicados");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) {
      return linhas;
    }
    return linhas.filter((linha) => {
      const nomeAtual = ciclos.find((ciclo) => ciclo.id === linha.cycleId)?.name ?? linha.cycleName;
      return [linha.fileName, linha.existingFileName, linha.fac, linha.os, nomeAtual]
        .join(" ")
        .toLowerCase()
        .includes(termo);
    });
  }, [linhas, busca, ciclos]);

  const alternar = (id: string) => {
    setSelecionados((anteriores) => {
      const proximo = new Set(anteriores);
      if (proximo.has(id)) {
        proximo.delete(id);
      } else {
        proximo.add(id);
      }
      return proximo;
    });
  };

  const exportar = async () => {
    const base = filtradas.length > 0 ? filtradas : linhas;
    const alvos = base.map((linha) => ({
      ...linha,
      cycleName: ciclos.find((ciclo) => ciclo.id === linha.cycleId)?.name ?? linha.cycleName,
    }));
    if (alvos.length === 0) {
      toast.info("Nada para exportar", { description: "Nenhum duplicado registrado." });
      return;
    }

    setExportando(true);
    try {
      const blob = await buildDuplicatesWorkbook(alvos);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `duplicados-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success("Excel gerado", { description: `${alvos.length} arquivo(s) duplicado(s) na planilha.` });
    } catch (problema) {
      toast.error("Falha ao gerar o Excel", {
        description: problema instanceof Error ? problema.message : undefined,
      });
    } finally {
      setExportando(false);
    }
  };

  const apagar = async () => {
    const alvos = apagarTudo ? undefined : Array.from(selecionados);
    if (!apagarTudo && (!alvos || alvos.length === 0)) {
      return;
    }

    setBusy(true);
    try {
      const resultado = await deleteDuplicateUploads(alvos);
      const partes = [`${resultado.logs} registro(s) de duplicidade apagado(s)`];
      if (resultado.files > 0) {
        partes.push(`${resultado.files} PDF(s) sem tratativa removido(s) do armazenamento`);
      }
      if (resultado.documents > 0) {
        partes.push(`${resultado.documents} documento(s) sem tratativa apagado(s)`);
      }
      if (resultado.preserved > 0) {
        partes.push(`${resultado.preserved} documento(s) com tratativa preservado(s)`);
      }
      toast.success("Duplicados apagados", { description: partes.join(" · ") });
      setSelecionados(new Set());
      setApagarOpen(false);
      setApagarTudo(false);
      await carregar();
    } catch (problema) {
      toast.error("Falha ao apagar", { description: problema instanceof Error ? problema.message : undefined });
    } finally {
      setBusy(false);
    }
  };

  const rotuloCelula = (valor: string) => (valor ? CELLS[valor as CellKey]?.label ?? valor : "—");
  const nomeCiclo = (linha: DuplicateUpload) =>
    ciclos.find((ciclo) => ciclo.id === linha.cycleId)?.name || linha.cycleName || "—";
  const todosVisiveisMarcados = filtradas.length > 0 && filtradas.every((linha) => selecionados.has(linha.id));
  const itensLote = linhas
    .filter((linha) => selecionados.has(linha.id))
    .map((linha) => ({
      documentId: linha.existingDocumentId,
      fac: linha.fac,
      os: linha.os,
      fileName: linha.fileName,
      existingFileName: linha.existingFileName,
      existingCycleId: linha.cycleId,
      existingCycleName: nomeCiclo(linha),
      existingCell: linha.existingCell,
    }));

  return (
    <AuditorShell>
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-sm font-semibold text-foreground">Duplicados</h1>
            <p className="mt-0.5 max-w-2xl text-[11px] leading-relaxed text-muted-foreground">
              Tentativas de importar um PDF que já existia na base. A regra é <strong className="text-foreground">mesma FV e mesma OS</strong> (ex.: FV 47387 / OS 2694290011). Elas não entram na célula e não criam documento novo. Abaixo você vê o ciclo, a célula e o arquivo onde cada duplicado está; use <strong className="text-foreground">Migrar de ciclo</strong> para mover a tratativa existente para o ciclo escolhido, mantendo célula e histórico. Ao apagar os duplicados, os PDFs e documentos sem tratativa são removidos de verdade do armazenamento; documentos com tratativa são preservados. O Excel serve para localizar os repetidos no computador.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="glass" size="sm" onClick={() => void carregar()} disabled={carregando}>
              {carregando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Atualizar
            </Button>
            <Button type="button" variant="glow" size="sm" onClick={() => void exportar()} disabled={exportando || linhas.length === 0}>
              {exportando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Baixar Excel
            </Button>
            <Button
              type="button"
              variant="glow"
              size="sm"
              onClick={() => setLoteOpen(true)}
              disabled={selecionados.size === 0 || busy}
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Migrar selecionados
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setApagarTudo(false);
                setApagarOpen(true);
              }}
              disabled={selecionados.size === 0 || busy}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Apagar selecionados
            </Button>
            <Button
              type="button"
              variant="glass"
              size="sm"
              className="text-destructive"
              onClick={() => {
                setApagarTudo(true);
                setApagarOpen(true);
              }}
              disabled={linhas.length === 0 || busy}
            >
              <X className="h-3.5 w-3.5" />
              Apagar todos
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              placeholder="Buscar arquivo, FV ou OS"
              className="h-8 w-[260px] pl-8 text-xs"
            />
          </div>
          <Badge variant="secondary" className="auditor-num">
            {linhas.length} duplicado(s)
          </Badge>
          {selecionados.size > 0 && (
            <Badge variant="secondary" className="auditor-num">
              {selecionados.size} selecionado(s)
            </Badge>
          )}
          {filtradas.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[11px]"
              onClick={() =>
                setSelecionados(
                  todosVisiveisMarcados ? new Set() : new Set(filtradas.map((linha) => linha.id)),
                )
              }
            >
              {todosVisiveisMarcados ? "Desmarcar todos" : "Selecionar todos"}
            </Button>
          )}
        </div>
      </Card>

      {erro && (
        <Card className="border-destructive/40 bg-destructive/5 p-3 text-xs text-foreground">
          Não foi possível carregar os duplicados: {erro}
        </Card>
      )}

      <Card className="overflow-hidden p-0">
        {carregando ? (
          <div className="flex items-center justify-center gap-2 px-4 py-12 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando duplicados...
          </div>
        ) : filtradas.length === 0 ? (
          <p className="px-4 py-10 text-center text-xs text-muted-foreground">
            Nenhum duplicado registrado. Arquivos repetidos passam a aparecer aqui na próxima importação.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="border-b border-glass-border/60 bg-glass/40 text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="w-8 px-3 py-2" />
                  <th className="px-3 py-2">Arquivo duplicado</th>
                  <th className="px-3 py-2">Já existia como</th>
                  <th className="px-3 py-2">Origem</th>
                  <th className="px-3 py-2">FV / OS</th>
                  <th className="px-3 py-2">Ciclo</th>
                  <th className="px-3 py-2">Módulo</th>
                  <th className="px-3 py-2">Detectado em</th>
                  <th className="px-3 py-2">Ação</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map((linha) => (
                  <tr key={linha.id} className="border-b border-glass-border/40 last:border-0">
                    <td className="px-3 py-2">
                      <Checkbox
                        checked={selecionados.has(linha.id)}
                        onCheckedChange={() => alternar(linha.id)}
                        aria-label={`Selecionar ${linha.fileName}`}
                      />
                    </td>
                    <td className="max-w-[280px] truncate px-3 py-2 font-medium text-foreground" title={linha.fileName}>
                      {linha.fileName}
                    </td>
                    <td className="max-w-[280px] truncate px-3 py-2 text-muted-foreground" title={linha.existingFileName}>
                      {linha.existingFileName || "—"}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {linha.origin === "lote"
                        ? "Mesma FV/OS no lote"
                        : linha.origin === "arquivo"
                          ? "Mesmo arquivo já guardado"
                          : "Mesma FV/OS na base"}
                    </td>
                    <td className="auditor-num px-3 py-2 text-foreground">
                      {[linha.fac, linha.os].filter(Boolean).join(" / ") || "—"}
                    </td>
                    <td className="max-w-[200px] truncate px-3 py-2 text-muted-foreground" title={nomeCiclo(linha)}>
                      {nomeCiclo(linha)}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{rotuloCelula(linha.existingCell)}</td>
                    <td className="auditor-num px-3 py-2 text-muted-foreground">{dataBR(linha.createdAt)}</td>
                    <td className="px-3 py-2">
                      <Button
                        type="button"
                        variant="glass"
                        size="sm"
                        className="h-7 px-2 text-[10px]"
                        onClick={() => setMigrarLinha(linha)}
                        disabled={!linha.existingDocumentId && !linha.fac && !linha.os}
                        title="Migrar a tratativa para outro ciclo"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                        Migrar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <MigrarDuplicadosLoteDialogo
        aberto={loteOpen}
        onOpenChange={setLoteOpen}
        itens={itensLote}
        onMigrated={() => {
          setSelecionados(new Set());
          setLoteOpen(false);
          void carregar();
        }}
      />

      {migrarLinha && (
        <MigrarDuplicadoDialogo
          aberto
          onOpenChange={(aberto) => {
            if (!aberto) {
              setMigrarLinha(null);
            }
          }}
          documentId={migrarLinha.existingDocumentId}
          fac={migrarLinha.fac}
          os={migrarLinha.os}
          fileName={migrarLinha.fileName}
          existingFileName={migrarLinha.existingFileName}
          existingCycleId={migrarLinha.cycleId}
          existingCycleName={nomeCiclo(migrarLinha)}
          existingCell={migrarLinha.existingCell}
          onMigrated={() => {
            setMigrarLinha(null);
            void carregar();
          }}
        />
      )}

      <Dialog open={apagarOpen} onOpenChange={setApagarOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{apagarTudo ? "Apagar todos os duplicados" : "Apagar duplicados selecionados"}</DialogTitle>
            <DialogDescription>
              {apagarTudo
                ? `Os ${linhas.length} registros de duplicidade serão apagados.`
                : `${selecionados.size} registro(s) de duplicidade serão apagados.`}{" "}
              Também serão removidos do armazenamento os PDFs e documentos que não têm nenhuma
              tratativa vinculada, para liberar espaço. Documentos com tratativa são preservados.
            </DialogDescription>
          </DialogHeader>
          <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Se algum desses duplicados precisa ser migrado, faça a migração antes: os PDFs sem
            tratativa serão apagados definitivamente. Esta ação não pode ser desfeita.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setApagarOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" onClick={() => void apagar()} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Apagar definitivamente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AuditorShell>
  );
}
