import {
  getBlob,
  listBlobPaths,
  putBlob,
  readRows,
  writeRows,
} from "@/lib/offline/db";
import { SNAPSHOT_TABLES, garantirSnapshotRecente } from "@/lib/offline/gateway";

/**
 * Pasta local do computador (Chrome/Edge — File System Access API).
 *
 * A nuvem continua sendo a base compartilhada entre os usuários. A pasta local
 * guarda uma cópia completa dos dados operacionais e dos arquivos em cache
 * (fotos/PDFs já abertos ou enviados neste computador), atualizada
 * automaticamente, e permite recarregar essa cópia no modo contingência.
 *
 * O site nunca grava sem a permissão do operador: a pasta é escolhida uma vez
 * e o navegador pede autorização de leitura/escrita.
 */

interface ArquivoHandle {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: Blob | string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

interface PastaHandle {
  name: string;
  queryPermission: (options?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
  requestPermission: (options?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<ArquivoHandle>;
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<PastaHandle>;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: "read" | "readwrite";
    }) => Promise<PastaHandle>;
  }
}

const DB_NAME = "qualyflow-pasta-local";
const STORE = "handles";
const KEY = "dir";
const ARQUIVO_DADOS = "qualyflow-dados.json";
const ARQUIVO_MANIFESTO = "qualyflow-arquivos.json";
const PASTA_ARQUIVOS = "arquivos";
const INTERVALO_AUTO_MS = 5 * 60_000;

export interface EntradaArquivo {
  updatedAt: number;
  contentType: string;
  arquivo: string;
  tamanho: number;
}

export interface ManifestoArquivos {
  formato: string;
  geradoEm: string;
  arquivos: Record<string, EntradaArquivo>;
}

export interface CopiaLocalDados {
  formato: string;
  geradoEm: string;
  contagens: Record<string, number>;
  tabelas: Record<string, unknown[]>;
}

export interface ResumoGravacao {
  geradoEm: string;
  totalRegistros: number;
  arquivosGravados: number;
  arquivosIgnorados: number;
}

export interface PastaLocalStatus {
  suportada: boolean;
  nome: string | null;
  permissao: PermissionState | null;
  gravando: boolean;
  ultimaGravacao: number | null;
  ultimoErro: string | null;
  ultimoResumo: ResumoGravacao | null;
}

let status: PastaLocalStatus = {
  suportada: pastaLocalSuportada(),
  nome: null,
  permissao: null,
  gravando: false,
  ultimaGravacao: null,
  ultimoErro: null,
  ultimoResumo: null,
};

const listeners = new Set<() => void>();

function emitir(): void {
  listeners.forEach((listener) => listener());
}

function atualizar(patch: Partial<PastaLocalStatus>): void {
  status = { ...status, ...patch };
  emitir();
}

export function subscribePastaLocal(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function pastaLocalStatus(): PastaLocalStatus {
  return status;
}

export function pastaLocalSuportada(): boolean {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

/* ----------------------------------------------------- guarda da pasta (IDB) */

function abrirBanco(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    let requisicao: IDBOpenDBRequest;
    try {
      requisicao = indexedDB.open(DB_NAME, 1);
    } catch {
      resolve(null);
      return;
    }
    requisicao.onupgradeneeded = () => {
      const banco = requisicao.result;
      if (!banco.objectStoreNames.contains(STORE)) {
        banco.createObjectStore(STORE);
      }
    };
    requisicao.onsuccess = () => resolve(requisicao.result);
    requisicao.onerror = () => resolve(null);
    requisicao.onblocked = () => resolve(null);
  });
}

async function gravarHandle(handle: PastaHandle | null): Promise<void> {
  const banco = await abrirBanco();
  if (!banco) {
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = banco.transaction(STORE, "readwrite");
      if (handle) {
        tx.objectStore(STORE).put(handle, KEY);
      } else {
        tx.objectStore(STORE).delete(KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function lerHandle(): Promise<PastaHandle | null> {
  const banco = await abrirBanco();
  if (!banco) {
    return null;
  }
  return new Promise<PastaHandle | null>((resolve) => {
    try {
      const tx = banco.transaction(STORE, "readonly");
      const pedido = tx.objectStore(STORE).get(KEY);
      pedido.onsuccess = () => {
        const valor = pedido.result as PastaHandle | undefined;
        resolve(valor && typeof valor.name === "string" ? valor : null);
      };
      pedido.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/* ------------------------------------------------------------- utilidades */

function segmentoSeguro(valor: string): string {
  let limpo = "";
  for (const caractere of valor) {
    const codigo = caractere.charCodeAt(0);
    limpo += codigo < 32 || '<>:"\\|?*'.includes(caractere) ? "_" : caractere;
  }
  const final = limpo.trim();
  return final.length > 0 ? final : "_";
}

async function garantirArquivo(
  raiz: PastaHandle,
  caminho: string,
  conteudo: string | Blob,
): Promise<void> {
  const partes = caminho.split("/").filter(Boolean).map(segmentoSeguro);
  const nomeArquivo = partes.pop();
  if (!nomeArquivo) {
    return;
  }
  let pasta = raiz;
  for (const parte of partes) {
    pasta = await pasta.getDirectoryHandle(parte, { create: true });
  }
  const arquivo = await pasta.getFileHandle(nomeArquivo, { create: true });
  const escritor = await arquivo.createWritable();
  await escritor.write(conteudo);
  await escritor.close();
}

async function lerTexto(raiz: PastaHandle, caminho: string): Promise<string | null> {
  const partes = caminho.split("/").filter(Boolean);
  const nomeArquivo = partes.pop();
  if (!nomeArquivo) {
    return null;
  }
  try {
    let pasta = raiz;
    for (const parte of partes) {
      pasta = await pasta.getDirectoryHandle(parte);
    }
    const arquivo = await pasta.getFileHandle(nomeArquivo);
    return await (await arquivo.getFile()).text();
  } catch {
    return null;
  }
}

async function lerManifesto(raiz: PastaHandle): Promise<ManifestoArquivos> {
  const texto = await lerTexto(raiz, ARQUIVO_MANIFESTO);
  if (!texto) {
    return { formato: "qualyflow-arquivos-v1", geradoEm: "", arquivos: {} };
  }
  try {
    const bruto = JSON.parse(texto) as ManifestoArquivos;
    if (bruto && bruto.formato === "qualyflow-arquivos-v1" && bruto.arquivos) {
      return bruto;
    }
  } catch {
    /* manifesto inválido: será refeito */
  }
  return { formato: "qualyflow-arquivos-v1", geradoEm: "", arquivos: {} };
}

/* ------------------------------------------------------------- operações */

async function consultarPermissao(handle: PastaHandle): Promise<PermissionState> {
  try {
    return await handle.queryPermission({ mode: "readwrite" });
  } catch {
    return "prompt";
  }
}

/** Carrega a pasta já autorizada (se existir) e liga a gravação automática. */
let iniciado = false;

export function iniciarPastaLocal(): void {
  if (iniciado || !pastaLocalSuportada()) {
    return;
  }
  iniciado = true;

  void (async () => {
    const handle = await lerHandle();
    if (!handle) {
      return;
    }
    const permissao = await consultarPermissao(handle);
    atualizar({ nome: handle.name, permissao });
  })();

  window.setInterval(() => {
    if (status.nome && status.permissao === "granted" && !status.gravando) {
      void salvarNaPastaLocal().catch(() => undefined);
    }
  }, INTERVALO_AUTO_MS);

  window.addEventListener("online", () => {
    if (status.nome && status.permissao === "granted" && !status.gravando) {
      void salvarNaPastaLocal().catch(() => undefined);
    }
  });

  // Depois que a nuvem sincroniza com a cópia local, atualiza a pasta.
  let agendado: number | null = null;
  window.addEventListener("qualyflow:refresh", () => {
    if (!status.nome || status.permissao !== "granted") {
      return;
    }
    if (agendado !== null) {
      window.clearTimeout(agendado);
    }
    agendado = window.setTimeout(() => {
      agendado = null;
      if (!status.gravando) {
        void salvarNaPastaLocal().catch(() => undefined);
      }
    }, 20_000);
  });
}

/** Abre o seletor de pasta do navegador (precisa de clique do operador). */
export async function escolherPastaLocal(): Promise<PastaLocalStatus> {
  if (!pastaLocalSuportada() || !window.showDirectoryPicker) {
    throw new Error(
      "A pasta local está disponível no Chrome ou Edge no computador. Neste navegador, use o backup em JSON.",
    );
  }
  const handle = await window.showDirectoryPicker({ id: "qualyflow-local", mode: "readwrite" });
  await gravarHandle(handle);
  const permissao = await consultarPermissao(handle);
  atualizar({ nome: handle.name, permissao, ultimoErro: null, ultimaGravacao: null, ultimoResumo: null });
  return status;
}

/** Reativa a permissão de uma pasta já escolhida (precisa de clique do operador). */
export async function reativarPermissaoPastaLocal(): Promise<PastaLocalStatus> {
  const handle = await lerHandle();
  if (!handle) {
    throw new Error("Nenhuma pasta local escolhida ainda.");
  }
  const permissao = await handle.requestPermission({ mode: "readwrite" });
  atualizar({ nome: handle.name, permissao, ultimoErro: null });
  return status;
}

/** Esquece a pasta escolhida (não apaga os arquivos do computador). */
export async function esquecerPastaLocal(): Promise<void> {
  await gravarHandle(null);
  atualizar({
    nome: null,
    permissao: null,
    ultimaGravacao: null,
    ultimoErro: null,
    ultimoResumo: null,
  });
}

/** Grava a cópia local completa (dados + arquivos em cache) na pasta escolhida. */
export async function salvarNaPastaLocal(): Promise<ResumoGravacao> {
  const handle = await lerHandle();
  if (!handle) {
    throw new Error("Escolha uma pasta local antes de salvar.");
  }
  const permissao = await consultarPermissao(handle);
  if (permissao !== "granted") {
    atualizar({ nome: handle.name, permissao });
    throw new Error("O navegador pediu permissão para a pasta local. Autorize para continuar.");
  }
  if (status.gravando) {
    throw new Error("A cópia local já está sendo gravada.");
  }

  atualizar({ gravando: true, ultimoErro: null, nome: handle.name, permissao });

  try {
    // Se a nuvem estiver disponível, garante que a cópia local esteja recente
    // antes de espelhá-la para a pasta. Em contingência usa o que já está local.
    await garantirSnapshotRecente().catch(() => undefined);

    const tabelas: Record<string, unknown[]> = {};
    const contagens: Record<string, number> = {};
    let totalRegistros = 0;
    for (const tabela of SNAPSHOT_TABLES) {
      const linhas = await readRows<unknown>(tabela);
      tabelas[tabela] = linhas;
      contagens[tabela] = linhas.length;
      totalRegistros += linhas.length;
    }

    const dados: CopiaLocalDados = {
      formato: "qualyflow-pasta-local-v1",
      geradoEm: new Date().toISOString(),
      contagens,
      tabelas,
    };
    await garantirArquivo(handle, ARQUIVO_DADOS, JSON.stringify(dados));

    const manifestoAnterior = await lerManifesto(handle);
    const manifesto: ManifestoArquivos = {
      formato: "qualyflow-arquivos-v1",
      geradoEm: dados.geradoEm,
      arquivos: { ...manifestoAnterior.arquivos },
    };

    let arquivosGravados = 0;
    let arquivosIgnorados = 0;
    const caminhos = await listBlobPaths();
    for (const caminho of caminhos) {
      const registro = await getBlob(caminho);
      if (!registro) {
        continue;
      }
      const anterior = manifesto.arquivos[caminho];
      if (anterior && anterior.updatedAt === registro.updatedAt) {
        arquivosIgnorados += 1;
        continue;
      }
      const relativo = `${PASTA_ARQUIVOS}/${caminho}`;
      await garantirArquivo(handle, relativo, registro.blob);
      manifesto.arquivos[caminho] = {
        updatedAt: registro.updatedAt,
        contentType: registro.contentType,
        arquivo: relativo,
        tamanho: registro.blob.size,
      };
      arquivosGravados += 1;
    }
    await garantirArquivo(handle, ARQUIVO_MANIFESTO, JSON.stringify(manifesto));

    const resumo: ResumoGravacao = {
      geradoEm: dados.geradoEm,
      totalRegistros,
      arquivosGravados,
      arquivosIgnorados,
    };
    atualizar({
      gravando: false,
      ultimaGravacao: Date.now(),
      ultimoResumo: resumo,
      ultimoErro: null,
    });
    return resumo;
  } catch (problema) {
    const mensagem =
      problema instanceof Error ? problema.message : "Não foi possível gravar na pasta local.";
    atualizar({ gravando: false, ultimoErro: mensagem });
    throw problema instanceof Error ? problema : new Error(mensagem);
  }
}

/** Lê a cópia de dados da pasta escolhida. */
export async function lerCopiaLocal(): Promise<CopiaLocalDados> {
  const handle = await lerHandle();
  if (!handle) {
    throw new Error("Nenhuma pasta local escolhida.");
  }
  const permissao = await consultarPermissao(handle);
  if (permissao !== "granted") {
    throw new Error("Autorize o acesso à pasta local para carregar a cópia.");
  }
  const texto = await lerTexto(handle, ARQUIVO_DADOS);
  if (!texto) {
    throw new Error(`A pasta "${handle.name}" não tem o arquivo ${ARQUIVO_DADOS}.`);
  }
  const dados = JSON.parse(texto) as CopiaLocalDados;
  if (!dados || dados.formato !== "qualyflow-pasta-local-v1" || !dados.tabelas) {
    throw new Error("O arquivo de dados da pasta local não está no formato esperado.");
  }
  return dados;
}

export interface ResumoRestauracao {
  geradoEm: string;
  linhasRestauradas: number;
  arquivosRestaurados: number;
}

/**
 * Copia os dados da pasta local para a cópia de contingência deste navegador
 * (IndexedDB). Não altera a nuvem: serve para continuar trabalhando offline
 * se a cópia do navegador foi apagada ou está desatualizada.
 */
export async function carregarPastaLocalNoNavegador(): Promise<ResumoRestauracao> {
  const handle = await lerHandle();
  if (!handle) {
    throw new Error("Nenhuma pasta local escolhida.");
  }
  const dados = await lerCopiaLocal();
  let linhasRestauradas = 0;
  for (const tabela of SNAPSHOT_TABLES) {
    const linhas = dados.tabelas[tabela];
    if (!Array.isArray(linhas)) {
      continue;
    }
    await writeRows(tabela, linhas);
    linhasRestauradas += linhas.length;
  }

  let arquivosRestaurados = 0;
  const textoManifesto = await lerTexto(handle, ARQUIVO_MANIFESTO);
  if (textoManifesto) {
    try {
      const manifesto = JSON.parse(textoManifesto) as ManifestoArquivos;
      for (const [caminho, entrada] of Object.entries(manifesto.arquivos ?? {})) {
        const partes = (entrada.arquivo ?? "").split("/").filter(Boolean);
        const nomeArquivo = partes.pop();
        if (!nomeArquivo) continue;
        try {
          let pasta = handle;
          for (const parte of partes) {
            pasta = await pasta.getDirectoryHandle(parte);
          }
          const arquivo = await pasta.getFileHandle(nomeArquivo);
          const file = await arquivo.getFile();
          await putBlob(caminho, file, entrada.contentType || file.type || "application/octet-stream");
          arquivosRestaurados += 1;
        } catch {
          /* arquivo ausente ou movido: segue com os demais */
        }
      }
    } catch {
      /* manifesto inválido: apenas os dados foram restaurados */
    }
  }

  return { geradoEm: dados.geradoEm, linhasRestauradas, arquivosRestaurados };
}
