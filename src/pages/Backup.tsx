import { useState } from "react";
import { AlertTriangle, Archive, CheckCircle2, Database, Download, FileSpreadsheet, FolderOpen, Loader2, RefreshCw } from "lucide-react";
import { Navigate } from "react-router-dom";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/sonner";
import { useAuth } from "@/hooks/auth-context";
import { buildAnalysisMatrix } from "@/lib/analysis-export";
import {
  backupInstructions,
  buildBackup,
  finalizeBackup,
  validateBackup,
  type BackupPackage,
} from "@/lib/backup";
import { downloadCsv } from "@/lib/csv";
import { usePastaLocalStatus } from "@/hooks/use-local-folder";
import {
  carregarPastaLocalNoNavegador,
  escolherPastaLocal,
  esquecerPastaLocal,
  pastaLocalSuportada,
  reativarPermissaoPastaLocal,
  salvarNaPastaLocal,
} from "@/lib/local-folder";
import { downloadXlsx } from "@/lib/xlsx-export";

/** Backup integral do sistema — disponível apenas para o gestor. */
export default function Backup() {
  const { user, profile } = useAuth();
  const [pacote, setPacote] = useState<BackupPackage | null>(null);
  const [busy, setBusy] = useState(false);
  const [pastaBusy, setPastaBusy] = useState(false);
  const pastaLocal = usePastaLocalStatus();

  if (!(profile?.role === "gestor" && profile?.status === "ativo")) {
    return <Navigate to="/emissor" replace />;
  }

  const gerar = async () => {
    setBusy(true);
    try {
      const bruto = await buildBackup(profile.username || user?.email || "gestor");
      const completo = finalizeBackup(bruto);
      const validacao = validateBackup(completo);

      setPacote(completo);
      toast.success("Backup gerado", {
        description: validacao.ok
          ? `Integridade conferida (${completo.integridade.assinatura})`
          : `Atenção: ${validacao.problemas.length} divergência(s) de integridade`,
      });
    } catch (error) {
      toast.error("Não foi possível gerar o backup", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const baixarJson = () => {
    if (!pacote) {
      return;
    }
    const conteudo = JSON.stringify({ ...pacote, recuperacao: backupInstructions(pacote) }, null, 2);
    const blob = new Blob([conteudo], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `qualyflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const baixarExcel = async () => {
    if (!pacote) {
      return;
    }
    const { headers, rows } = buildAnalysisMatrix(pacote.tabelas.analyses);
    await downloadXlsx(`qualyflow-vistorias-${new Date().toISOString().slice(0, 10)}`, "Vistorias", headers, rows);
  };

  const baixarCsv = () => {
    if (!pacote) {
      return;
    }
    const headers = ["ID", "Nome", "Modelo", "OS", "FAC", "Endereço", "Data", "Atualizado em"];
    const rows = pacote.tabelas.reports.map((draft) => [
      draft.id,
      draft.name,
      draft.templateId,
      draft.values.os ?? "",
      draft.values.fac ?? "",
      draft.values.endereco ?? "",
      draft.values.dataVistoria || draft.values.data || "",
      draft.updatedAt,
    ]);
    downloadCsv(`qualyflow-relatorios-${new Date().toISOString().slice(0, 10)}`, headers, rows);
  };

  const escolherPasta = async () => {
    setPastaBusy(true);
    try {
      await escolherPastaLocal();
      const resumo = await salvarNaPastaLocal();
      toast.success("Pasta local ativada", {
        description: `Cópia gravada: ${resumo.totalRegistros} registro(s) e ${resumo.arquivosGravados} arquivo(s). Atualização automática a cada 5 minutos.`,
      });
    } catch (error) {
      toast.error("Não foi possível usar a pasta local", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setPastaBusy(false);
    }
  };

  const salvarPastaAgora = async () => {
    setPastaBusy(true);
    try {
      const resumo = await salvarNaPastaLocal();
      toast.success("Cópia local atualizada", {
        description: `${resumo.totalRegistros} registro(s) de dados e ${resumo.arquivosGravados} arquivo(s) novo(s) gravados na pasta.`,
      });
    } catch (error) {
      toast.error("Não foi possível gravar na pasta local", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setPastaBusy(false);
    }
  };

  const permitirPasta = async () => {
    setPastaBusy(true);
    try {
      await reativarPermissaoPastaLocal();
      const resumo = await salvarNaPastaLocal();
      toast.success("Acesso à pasta autorizado", {
        description: `${resumo.totalRegistros} registro(s) gravados na pasta local.`,
      });
    } catch (error) {
      toast.error("Não foi possível autorizar a pasta", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setPastaBusy(false);
    }
  };

  const carregarDaPasta = async () => {
    if (
      !window.confirm(
        "Carregar os dados da pasta local para a cópia de contingência deste navegador? A nuvem NÃO é alterada. A cópia local atual do navegador será substituída pela da pasta.",
      )
    ) {
      return;
    }
    setPastaBusy(true);
    try {
      const resumo = await carregarPastaLocalNoNavegador();
      toast.success("Cópia local carregada", {
        description: `${resumo.linhasRestauradas} registro(s) e ${resumo.arquivosRestaurados} arquivo(s) restaurados. Recarregando a tela…`,
      });
      window.setTimeout(() => window.location.reload(), 1200);
    } catch (error) {
      toast.error("Não foi possível carregar a pasta local", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setPastaBusy(false);
    }
  };

  const esquecerPasta = async () => {
    if (
      !window.confirm(
        "Parar de usar a pasta local neste computador? Os arquivos já gravados na pasta não são apagados.",
      )
    ) {
      return;
    }
    try {
      await esquecerPastaLocal();
      toast.success("Pasta local desvinculada");
    } catch (error) {
      toast.error("Não foi possível desvincular a pasta", {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  const pastaDisponivel = pastaLocalSuportada() && pastaLocal.suportada;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Archive}
        title="Backup e recuperação"
        description="Exportação integral dos dados do sistema. As fotografias ficam no armazenamento privado e são relacionadas no manifesto com links assinados."
        chips={[
          { icon: Database, label: "5 tabelas" },
          { icon: Archive, label: "Manifesto de fotos" },
        ]}
        actions={
          <Button type="button" variant="glow" onClick={() => void gerar()} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
            Gerar backup
          </Button>
        }
      />

      <Card className="p-4">
        <h2 className="text-sm font-semibold text-foreground">Como o backup funciona</h2>
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          <li>• JSON integral com as cinco tabelas, preservando identificadores e relacionamentos.</li>
          <li>• Manifesto de fotos (relatório, campo, caminho e link assinado de 12 h).</li>
          <li>• Excel das vistorias e CSV dos relatórios para conferência humana.</li>
          <li>• Bloco de instruções de recuperação dentro do próprio arquivo JSON.</li>
          <li>• Nenhuma senha, token ou chave é incluído no pacote.</li>
        </ul>
      </Card>

      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <FolderOpen className="h-4 w-4 text-primary" />
              Pasta local do computador
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
              Além da nuvem, o sistema grava uma cópia completa dos dados operacionais e dos
              arquivos já em cache neste computador (fotos e PDFs) em uma pasta escolhida por você.
              A nuvem continua sendo a base compartilhada; a pasta serve de segurança e contingência
              e pode ser recarregada para trabalhar offline.
            </p>
          </div>
          {pastaLocal.nome && pastaLocal.permissao === "granted" && (
            <span className="chip-tech">
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              {pastaLocal.ultimaGravacao
                ? `Gravada em ${new Date(pastaLocal.ultimaGravacao).toLocaleString("pt-BR")}`
                : "Aguardando primeira gravação"}
            </span>
          )}
        </div>

        {!pastaDisponivel ? (
          <p className="mt-3 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-foreground">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            A pasta local automática está disponível no Chrome ou Edge em computadores. Neste
            navegador, use o backup em JSON acima.
          </p>
        ) : !pastaLocal.nome ? (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-muted-foreground">
              Escolha uma pasta (por exemplo, dentro de Documentos). O navegador pede autorização uma
              vez; depois disso a cópia é atualizada automaticamente a cada 5 minutos enquanto o
              sistema estiver aberto e ao voltar a conexão.
            </p>
            <Button
              type="button"
              variant="glow"
              onClick={() => void escolherPasta()}
              disabled={pastaBusy}
            >
              {pastaBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FolderOpen className="h-4 w-4" />
              )}
              Escolher pasta local
            </Button>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="rounded-lg border border-glass-border/40 bg-glass/30 px-3 py-2 text-[11px] text-muted-foreground">
              <p className="text-xs text-foreground">
                Pasta atual: <strong>{pastaLocal.nome}</strong>
              </p>
              {pastaLocal.permissao !== "granted" && (
                <p className="mt-1 text-warning">
                  O Chrome precisa de uma nova autorização para esta pasta. Clique em “Permitir
                  acesso à pasta”.
                </p>
              )}
              {pastaLocal.ultimoResumo && (
                <p className="mt-1">
                  Última cópia: {pastaLocal.ultimoResumo.totalRegistros} registro(s) de dados e{" "}
                  {pastaLocal.ultimoResumo.arquivosGravados} arquivo(s) novo(s);{" "}
                  {pastaLocal.ultimoResumo.arquivosIgnorados} arquivo(s) já estavam iguais.
                </p>
              )}
            </div>

            {pastaLocal.ultimoErro && (
              <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] text-destructive">
                {pastaLocal.ultimoErro}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {pastaLocal.permissao !== "granted" ? (
                <Button
                  type="button"
                  variant="glow"
                  size="sm"
                  onClick={() => void permitirPasta()}
                  disabled={pastaBusy || pastaLocal.gravando}
                >
                  {pastaBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FolderOpen className="h-3.5 w-3.5" />
                  )}
                  Permitir acesso à pasta
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="glow"
                  size="sm"
                  onClick={() => void salvarPastaAgora()}
                  disabled={pastaBusy || pastaLocal.gravando}
                >
                  {pastaBusy || pastaLocal.gravando ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Salvar agora
                </Button>
              )}
              <Button
                type="button"
                variant="glass"
                size="sm"
                onClick={() => void escolherPasta()}
                disabled={pastaBusy || pastaLocal.gravando}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Trocar pasta
              </Button>
              <Button
                type="button"
                variant="glass"
                size="sm"
                onClick={() => void carregarDaPasta()}
                disabled={pastaBusy || pastaLocal.gravando}
              >
                <Database className="h-3.5 w-3.5" />
                Carregar desta pasta para contingência
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void esquecerPasta()}
                disabled={pastaBusy || pastaLocal.gravando}
              >
                Esquecer pasta
              </Button>
            </div>

            <p className="text-[10px] text-muted-foreground">
              “Carregar desta pasta para contingência” substitui a cópia local do navegador pelos
              dados da pasta e recarrega a tela — a nuvem não é alterada. Os arquivos ficam na
              subpasta <strong>arquivos</strong> da pasta escolhida, com o manifesto
              qualyflow-arquivos.json.
            </p>
          </div>
        )}
      </Card>

      {pacote && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <CheckCircle2 className="h-4 w-4 text-success" />
                Pacote pronto
              </p>
              <p className="text-xs text-muted-foreground">
                Integridade {pacote.integridade.assinatura} • gerado em{" "}
                {new Date(pacote.geradoEm).toLocaleString("pt-BR")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="glow" size="sm" onClick={baixarJson}>
                <Download className="h-4 w-4" />
                Baixar JSON
              </Button>
              <Button type="button" variant="glass" size="sm" onClick={() => void baixarExcel()}>
                <FileSpreadsheet className="h-4 w-4" />
                Excel das vistorias
              </Button>
              <Button type="button" variant="glass" size="sm" onClick={baixarCsv}>
                <Download className="h-4 w-4" />
                CSV dos relatórios
              </Button>
            </div>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {Object.entries(pacote.contagens).map(([chave, total]) => (
              <div key={chave} className="rounded-lg border border-glass-border/40 bg-glass/30 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{chave}</p>
                <p className="text-lg font-semibold text-foreground">{total}</p>
              </div>
            ))}
          </div>

          {pacote.avisos.length > 0 && (
            <ul className="mt-3 space-y-1 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-foreground">
              {pacote.avisos.map((aviso) => (
                <li key={aviso}>• {aviso}</li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
