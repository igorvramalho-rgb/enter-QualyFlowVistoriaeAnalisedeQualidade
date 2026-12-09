import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  ExternalLink,
  Eraser,
  FileText,
  Images,
  ImagePlus,
  MapPin,
  Info,
  Layers,
  Loader2,
  MessageSquareText,
  Plus,
  Printer,
  Save,
  RefreshCw,
} from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { DraftsList } from "@/components/emissores/drafts-list";
import { InstitutionalHeaderForm } from "@/components/emissores/institutional-header-form";
import { PhotoSlotGrid } from "@/components/emissores/photo-slot-grid";
import { ReportForm } from "@/components/emissores/report-form";
import { TemplatePickerCard } from "@/components/emissores/template-picker";
import { PrintPortal } from "@/components/report/print-portal";
import { ReportDocumentView } from "@/components/report/report-document-view";
import { signPhotoUrls, uploadPhoto } from "@/lib/photo-storage";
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
import { toast } from "@/components/ui/sonner";
import { useCloudReports, useCloudSettings } from "@/hooks/use-cloud-data";
import { useScaledContainer } from "@/hooks/use-scaled-container";
import { emptyGeotag } from "@/lib/geotag";
import {
  countFilledPhotos,
  draftLabel,
  includedSlots,
  type GeotagSettings,
  type PhotoEntry,
  type PhotoMap,
  type QualyflowSettings,
  migrateDraftValues,
  normalizeSettings,
  type ReportDraft,
  type ReportValues,
} from "@/lib/report-document";
import {
  buildReportDocument,
  buildReportFileName,
  isFilePickerAvailable,
  printReport,
  savePdfBlob,
} from "@/lib/report-export";
import { lookupReportData, syncReportToAuditor, type ReportLookup } from "@/lib/report-lookup";
import {
  getDefaultValues,
  getTemplate,
  type ReportTemplateId,
  mergeValuesForTemplate,
  REPORT_TEMPLATES,
  SGZ_SITUACOES,
} from "@/lib/report-templates";
import { createId } from "@/lib/storage";

const FIRST_TEMPLATE = REPORT_TEMPLATES[0];
const CURRENT_DRAFT_KEY = "qualyflow:current-draft:v1";
const LOCAL_DRAFT_KEY = "qualyflow:emissor:draft-local:v1";

/** Assinatura leve do conteúdo (sem serializar as imagens inteiras). */
function draftSignature(draft: {
  templateId: string;
  values: Record<string, string>;
  objeto?: string;
  observacoes?: string;
  geotag?: unknown;
  photos: PhotoMap;
}): string {
  return JSON.stringify({
    templateId: draft.templateId,
    values: draft.values,
    objeto: draft.objeto ?? "",
    observacoes: draft.observacoes ?? "",
    geotag: draft.geotag ?? null,
    photos: Object.entries(draft.photos).map(([slot, entry]) => [
      slot,
      entry.path ?? "",
      // O dataUrl de uma foto já enviada é apenas um link assinado de exibição
      // e muda a cada leitura; ele não faz parte do conteúdo salvo.
      entry.path ? 0 : entry.dataUrl.length,
      entry.include,
      entry.caption ?? "",
      entry.showGeotag ?? true,
      entry.geotag ?? null,
    ]),
  });
}

export default function Emissor() {
  const { settings, update: updateSettings } = useCloudSettings();
  const {
    drafts,
    loading: draftsLoading,
    save: saveReport,
    remove: removeReport,
    pruneExcess,
  } = useCloudReports();

  const [templateId, setTemplateId] = useState<ReportTemplateId>(FIRST_TEMPLATE.id);
  const [values, setValues] = useState<ReportValues>(() => getDefaultValues(FIRST_TEMPLATE));
  const [photos, setPhotos] = useState<PhotoMap>({});
  const [objeto, setObjeto] = useState<string>(FIRST_TEMPLATE.objeto ?? "");
  const [observacoes, setObservacoes] = useState<string>("");
  const [geotag, setGeotag] = useState<GeotagSettings>({ enabled: false, defaults: emptyGeotag() });
  const [currentDraftId, setCurrentDraftId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [buscandoFotos, setBuscandoFotos] = useState(false);
  const [preparandoImpressao, setPreparandoImpressao] = useState(false);
  const [pdfPronto, setPdfPronto] = useState<{ url: string; nome: string } | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [migrarOpen, setMigrarOpen] = useState(false);
  const [migrarDados, setMigrarDados] = useState<{
    fac: string;
    os: string;
    address: string;
    serviceType: string;
  } | null>(null);
  const [migrando, setMigrando] = useState(false);
  const [migrarCell, setMigrarCell] = useState<"respondidos" | "rpa">("respondidos");
  const savedSignature = useRef("");
  // Id estável: evita criar dois relatórios quando o autosave dispara antes de o anterior voltar.
  const draftIdRef = useRef<string | null>(null);
  const pendingDraft = useRef<ReportDraft | null>(null);

  const template = getTemplate(templateId);
  const safeSettings = useMemo(() => normalizeSettings(settings), [settings]);
  const pages = useMemo(
    () => (template.layout === "pendencias" ? 2 : includedSlots(templateId, photos).length),
    [templateId, photos, template.layout],
  );
  const filledPhotos = useMemo(() => countFilledPhotos(templateId, photos), [templateId, photos]);
  const { outerRef, innerRef, scale, height } = useScaledContainer(794);

  const documentView = (
    <ReportDocumentView
      templateId={templateId}
      values={values}
      photos={photos}
      objeto={objeto}
      observacoes={observacoes}
      settings={safeSettings}
    />
  );

  // Prévia adiada: digitar não precisa redesenhar as folhas a cada tecla.
  const valoresPreview = useDeferredValue(values);
  const fotosPreview = useDeferredValue(photos);
  const observacoesPreview = useDeferredValue(observacoes);
  const objetoPreview = useDeferredValue(objeto);

  const previewView = useMemo(
    () => (
      <ReportDocumentView
        templateId={templateId}
        values={valoresPreview}
        photos={fotosPreview}
        objeto={objetoPreview}
        observacoes={observacoesPreview}
        settings={safeSettings}
      />
    ),
    [templateId, valoresPreview, fotosPreview, objetoPreview, observacoesPreview, safeSettings],
  );

  const hasContent = useMemo(
    () =>
      Object.values(values).some((value) => value.trim().length > 0) ||
      Object.values(photos).some((entry) => entry.dataUrl.length > 0) ||
      observacoes.trim().length > 0 ||
      (template.layout === "pos60" && objeto !== (template.objeto ?? "")) ||
      geotag.enabled,
    [values, photos, observacoes, objeto, template.objeto, template.layout, geotag.enabled],
  );

  const signature = useMemo(
    () => draftSignature({ templateId, values, photos, objeto, observacoes, geotag }),
    [templateId, values, photos, objeto, observacoes, geotag],
  );

  // Retoma o relatório em andamento ao voltar para a tela
  useEffect(() => {
    if (hydrated || draftsLoading) {
      return;
    }
    setHydrated(true);

    const aplicar = (draft: ReportDraft) => {
      const draftTemplate = getTemplate(draft.templateId);
      setTemplateId(draftTemplate.id);
      setValues({ ...getDefaultValues(draftTemplate), ...migrateDraftValues(draft.values) });
      setPhotos(draft.photos ?? {});
      setObjeto(draft.objeto ?? draftTemplate.objeto ?? "");
      setObservacoes(draft.observacoes ?? "");
      setGeotag(draft.geotag ?? { enabled: false, defaults: emptyGeotag() });
      setCurrentDraftId(draft.id);
      draftIdRef.current = draft.id;
      savedSignature.current = draftSignature(draft);
      window.localStorage.setItem(CURRENT_DRAFT_KEY, draft.id);
    };

    const temConteudo = (draft: ReportDraft) =>
      Object.values(draft.photos ?? {}).some((entry) => Boolean(entry?.path)) ||
      Object.values(draft.values ?? {}).some((value) => (value ?? "").trim().length > 0) ||
      (draft.observacoes ?? "").trim().length > 0;

    const storedId = window.localStorage.getItem(CURRENT_DRAFT_KEY);
    const encontrado = storedId ? drafts.find((item) => item.id === storedId) : undefined;
    const recente = encontrado ?? drafts.find(temConteudo);

    if (recente) {
      aplicar(recente);
      if (!encontrado) {
        window.localStorage.removeItem(CURRENT_DRAFT_KEY);
        window.localStorage.setItem(CURRENT_DRAFT_KEY, recente.id);
      }
      toast.info("Relatório em andamento restaurado", { description: recente.name });
      return;
    }

    // Sem nada na nuvem: tenta a cópia local feita enquanto o operador digitava.
    void (async () => {
      try {
        const bruto = window.localStorage.getItem(LOCAL_DRAFT_KEY);
        if (!bruto) {
          return;
        }
        const local = JSON.parse(bruto) as ReportDraft & { at?: number };
        if (!local?.templateId) {
          return;
        }
        aplicar(local);
        const caminhos = Object.values(local.photos ?? {}).flatMap((entry) => [
          entry?.path,
          entry?.originalPath,
        ]);
        const assinados = await signPhotoUrls(caminhos);
        if (Object.keys(assinados).length > 0) {
          setPhotos((anterior) =>
            Object.fromEntries(
              Object.entries(anterior).map(([slot, entry]) => [
                slot,
                {
                  ...entry,
                  dataUrl: entry.path ? assinados[entry.path] ?? entry.dataUrl : entry.dataUrl,
                },
              ]),
            ),
          );
        }
        toast.warning("Relatório recuperado deste computador", {
          description: local.name || "conteúdo não sincronizado",
        });
      } catch {
        /* cópia local inválida: segue em branco */
      }
    })();
  }, [drafts, draftsLoading, hydrated]);

  // Salva automaticamente enquanto o operador preenche
  useEffect(() => {
    if (!hydrated || !hasContent || signature === savedSignature.current) {
      return;
    }

    const now = new Date().toISOString();
    const existing = currentDraftId
      ? drafts.find((item) => item.id === currentDraftId)
      : undefined;

    const idEstavel = currentDraftId ?? draftIdRef.current ?? createId();
    draftIdRef.current = idEstavel;

    const draft: ReportDraft = {
      id: idEstavel,
      name: draftLabel(templateId, values),
      templateId,
      values,
      photos,
      objeto,
      observacoes,
      geotag,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    pendingDraft.current = draft;
    const timer = window.setTimeout(() => {
      void saveReport(draft).then((saved) => {
        if (!saved) {
          return;
        }
        setCurrentDraftId(saved.id);
        window.localStorage.setItem(CURRENT_DRAFT_KEY, saved.id);
        savedSignature.current = draftSignature(saved);
        pendingDraft.current = null;
      });
    }, 700);

    return () => window.clearTimeout(timer);
  }, [
    signature,
    hydrated,
    hasContent,
    currentDraftId,
    drafts,
    templateId,
    values,
    photos,
    objeto,
    observacoes,
    geotag,
    saveReport,
  ]);

  // Cópia local de segurança: o rascunho volta mesmo sem rede ou se a página recarregar.
  useEffect(() => {
    if (!hydrated || !hasContent) {
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        const compacto = Object.fromEntries(
          Object.entries(photos).map(([slot, entry]) => [
            slot,
            { ...entry, dataUrl: entry.path ? "" : entry.dataUrl },
          ]),
        );
        window.localStorage.setItem(
          LOCAL_DRAFT_KEY,
          JSON.stringify({
            id: currentDraftId,
            name: draftLabel(templateId, values),
            templateId,
            values,
            photos: compacto,
            objeto,
            observacoes,
            geotag,
            at: Date.now(),
          }),
        );
      } catch {
        /* cota cheia: ignora a cópia local */
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    hasContent,
    currentDraftId,
    templateId,
    values,
    photos,
    objeto,
    observacoes,
    geotag,
  ]);

  // Grava o que estiver pendente ao sair da tela
  useEffect(
    () => () => {
      const pending = pendingDraft.current;
      if (pending) {
        pendingDraft.current = null;
        void saveReport(pending);
      }
    },
    [saveReport],
  );

  const handleTemplateChange = (nextId: string) => {
    if (nextId === templateId) {
      return;
    }
    const nextTemplate = getTemplate(nextId);
    setValues((previous) => mergeValuesForTemplate(nextTemplate, template, previous));
    setPhotos((previous) =>
      Object.fromEntries(
        Object.entries(previous).filter(([slotId]) =>
          nextTemplate.photoSlots.some((slot) => slot.id === slotId),
        ),
      ),
    );
    setObjeto(nextTemplate.objeto ?? "");
    setTemplateId(nextId as ReportTemplateId);
  };

  const lookupTimer = useRef<number | null>(null);
  const ultimoTermo = useRef("");
  const importandoFotos = useRef("");
  const fotosImportadas = useRef("");
  const autoFotos = useRef("");

  const handleValueChange = (fieldId: string, value: string) => {
    setValues((previous) => ({ ...previous, [fieldId]: value }));

    // Protocolo SGZ, FAC ou OS: completa endereço e OS com o que já está no banco.
    if (!["protocoloSgz", "protocolo", "fac", "os"].includes(fieldId)) {
      return;
    }
    if (lookupTimer.current) {
      window.clearTimeout(lookupTimer.current);
    }
    const termo = value.trim();
    if (termo.length < 4) {
      return;
    }

    lookupTimer.current = window.setTimeout(() => {
      void lookupReportData(termo)
        .then((achado) => {
          if (!achado) {
            if (ultimoTermo.current !== termo) {
              ultimoTermo.current = termo;
              toast.info("Nenhum cadastro encontrado para este número", { description: termo });
            }
            return;
          }
          preencherCom(achado, true);
        })
        .catch(() => undefined);
    }, 500);
  };

  const handlePhotoChange = (slotId: string, entry: PhotoEntry | null) => {
    setPhotos((previous) => {
      if (!entry) {
        const next = { ...previous };
        delete next[slotId];
        return next;
      }
      return { ...previous, [slotId]: entry };
    });
  };

  /**
   * No modelo de Pendências, as fotos 1 e 4 da página fotográfica do PDF são
   * o serviço reclamado. O serviço executado (texto e fotos) fica manual.
   */
  const importarFotosPendencias = async (pdfPath: string, force = false) => {
    if (templateId !== "fiscalizar_pendencias") {
      return;
    }
    const caminho = pdfPath.trim();
    const precisa = force || !photos.reclamado1?.dataUrl || !photos.reclamado2?.dataUrl;
    if (
      !caminho ||
      !precisa ||
      importandoFotos.current === caminho ||
      (!force && fotosImportadas.current === caminho)
    ) {
      return;
    }

    importandoFotos.current = caminho;
    try {
      console.warn("[fotos-pdf] extraindo fotos do PDF", { pdf: caminho, force });
      const { extractPendenciaPhotos } = await import("@/lib/report-pdf-photos");
      const fotos = await extractPendenciaPhotos(caminho);
      console.warn("[fotos-pdf] fotos localizadas", { pdf: caminho, fotos: fotos.length });
      if (fotos.length < 4) {
        throw new Error("O PDF não tem as quatro fotos no formato esperado.");
      }
      const [foto1, foto4] = await Promise.all([
        uploadPhoto(fotos[0]),
        uploadPhoto(fotos[3]),
      ]);

      setPhotos((anteriores) => {
        const proximo = { ...anteriores };
        let alterou = false;
        if (force || !proximo.reclamado1?.dataUrl) {
          proximo.reclamado1 = {
            dataUrl: foto1.url,
            path: foto1.path,
            include: true,
            showGeotag: false,
          };
          alterou = true;
        }
        if (force || !proximo.reclamado2?.dataUrl) {
          proximo.reclamado2 = {
            dataUrl: foto4.url,
            path: foto4.path,
            include: true,
            showGeotag: false,
          };
          alterou = true;
        }
        return alterou ? proximo : anteriores;
      });
      fotosImportadas.current = caminho;
      toast.success("Fotos 1 e 4 importadas do PDF", {
        description:
          "Fotos do serviço reclamado preenchidas. O serviço executado continua manual.",
      });
    } catch (problema) {
      console.warn("[fotos-pdf] falha ao importar", problema);
      toast.warning("Não foi possível importar as fotos do PDF", {
        description:
          problema instanceof Error
            ? problema.message
            : "Adicione as fotos manualmente no relatório.",
      });
    } finally {
      importandoFotos.current = "";
    }
  };

  const importarFotosRef = useRef(importarFotosPendencias);
  importarFotosRef.current = importarFotosPendencias;

  // Rascunhos já preenchidos também recebem as fotos do PDF ao serem abertos.
  useEffect(() => {
    if (!hydrated || templateId !== "fiscalizar_pendencias") {
      return;
    }
    const termo = (values.protocolo || values.os || values.fac || "").trim();
    if (termo.length < 4) {
      return;
    }
    if (photos.reclamado1?.dataUrl && photos.reclamado2?.dataUrl) {
      return;
    }
    if (autoFotos.current === termo) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (autoFotos.current === termo) {
        return;
      }
      autoFotos.current = termo;
      void lookupReportData(termo)
        .then((achado) => {
          if (achado?.pdfPath) {
            void importarFotosRef.current(achado.pdfPath);
          }
        })
        .catch(() => undefined);
    }, 900);

    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    templateId,
    values.protocolo,
    values.os,
    values.fac,
    photos.reclamado1?.dataUrl,
    photos.reclamado2?.dataUrl,
  ]);

  const buildDraft = (id?: string): ReportDraft => {
    const now = new Date().toISOString();
    const existing = id ? drafts.find((draft) => draft.id === id) : undefined;

    return {
      id: id ?? createId(),
      name: draftLabel(templateId, values),
      templateId,
      values,
      photos,
      objeto,
      observacoes,
      geotag,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
  };

  const hydrateDraft = (draft: ReportDraft) => {
    const draftTemplate = getTemplate(draft.templateId);
    setTemplateId(draftTemplate.id);
    setValues({ ...getDefaultValues(draftTemplate), ...migrateDraftValues(draft.values) });
    setPhotos(draft.photos ?? {});
    setObjeto(draft.objeto ?? draftTemplate.objeto ?? "");
    setObservacoes(draft.observacoes ?? "");
    setGeotag(draft.geotag ?? { enabled: false, defaults: emptyGeotag() });
    setCurrentDraftId(draft.id);
  };

  const handleSaveDraft = async () => {
    const draft = buildDraft(currentDraftId ?? draftIdRef.current ?? undefined);
    const existing = drafts.find((item) => item.id === draft.id);
    const saved = await saveReport(draft);
    if (!saved) {
      return;
    }

    setCurrentDraftId(saved.id);
    window.localStorage.setItem(CURRENT_DRAFT_KEY, saved.id);
    savedSignature.current = draftSignature(saved);
    toast.success(existing ? "Rascunho atualizado na nuvem" : "Relatório salvo na nuvem", {
      description: draft.name,
    });
  };

  /** Consulta o banco pela FV, OS ou protocolo SGZ e atualiza OS e endereço. */
  /** Preenche os campos com o que veio do banco. `forcar` sobrescreve o que já existe. */
  const preencherCom = (achado: ReportLookup, forcar: boolean) => {
    const next: ReportValues = { ...values };
    let preencheu = false;

    const aplicar = (campo: string, valorNovo: string, sempre = false) => {
      if (!valorNovo) {
        return;
      }
      const atual = (next[campo] ?? "").trim();
      if (atual === valorNovo.trim()) {
        return;
      }
      if (sempre || forcar || !atual) {
        next[campo] = valorNovo;
        preencheu = true;
      }
    };

    // O cadastro é a fonte da verdade: preenche/atualiza todo o cabeçalho.
    aplicar("fac", achado.fac);
    aplicar("os", achado.os);
    aplicar("endereco", achado.address);
    aplicar("servicoExda", achado.serviceType);
    // No modelo "Fiscalizar Pendências", o serviço do PDF é o reclamado.
    // O serviço executado é a informação nova do operador e fica manual.
    if (templateId !== "fiscalizar_pendencias") {
      aplicar("servicoExecutado", achado.serviceType);
    }
    aplicar("polo", achado.locality);
    aplicar("contratada", achado.contractor);
    aplicar("data", achado.date);
    aplicar("dataVistoria", achado.date);
    // Fiscalizar Pendências: a data da fiscalização vem da "data de avaliação" do cadastro.
    aplicar("dataFiscalizacao", achado.date);
    aplicar("protocoloSgz", achado.protocol);
    aplicar("protocolo", achado.protocol);
    aplicar("prazo", achado.prazo);
    aplicar("origemDemanda", achado.origem);

    // Situação usa lista fixa no modelo SGZ: só aplica se for uma opção válida.
    if (achado.situacao && SGZ_SITUACOES.includes(achado.situacao as (typeof SGZ_SITUACOES)[number])) {
      aplicar("situacao", achado.situacao);
    }

    if (preencheu) {
      setValues(next);
    }

    const resumo = [
      achado.fac && `FV ${achado.fac}`,
      achado.os && `OS ${achado.os}`,
      achado.address || "endereço não consta no cadastro",
      achado.date && `data ${achado.date}`,
    ]
      .filter(Boolean)
      .join(" · ");

    if (preencheu) {
      toast.success(forcar ? "Dados atualizados" : "Dados preenchidos automaticamente", {
        description: resumo,
      });
    } else {
      toast.info("Cadastro localizado, mas nada novo para preencher", { description: resumo });
    }

    if (templateId === "fiscalizar_pendencias" && achado.pdfPath) {
      void importarFotosPendencias(achado.pdfPath);
    }
  };

  const handleAtualizarDados = async () => {
    const termo = (values.protocoloSgz || values.protocolo || values.fac || values.os || "").trim();
    if (termo.length < 4) {
      toast.info("Informe o protocolo SGZ, o FAC ou a OS para atualizar.");
      return;
    }

    try {
      const achado = await lookupReportData(termo);
      if (!achado || (!achado.os && !achado.address)) {
        toast.warning("Nada encontrado no banco para este número", { description: termo });
        return;
      }

      preencherCom(achado, true);
    } catch (error) {
      toast.error("Não foi possível atualizar", {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  const buscarFotosDoPdf = async () => {
    if (templateId !== "fiscalizar_pendencias") {
      return;
    }
    const termo = (values.protocolo || values.os || values.fac || "").trim();
    if (termo.length < 4) {
      toast.info("Informe a FV, OS ou protocolo para buscar as fotos.");
      return;
    }

    setBuscandoFotos(true);
    try {
      const achado = await lookupReportData(termo);
      if (!achado) {
        toast.warning("Nenhum cadastro encontrado para este número", { description: termo });
        return;
      }
      if (!achado.pdfPath) {
        toast.warning("O PDF desta FV/OS não está disponível", {
          description: "As fotos precisam ser anexadas manualmente.",
        });
        return;
      }
      fotosImportadas.current = "";
      await importarFotosPendencias(achado.pdfPath, true);
    } finally {
      setBuscandoFotos(false);
    }
  };

  const confirmarMigracao = async () => {
    if (!migrarDados) {
      return;
    }
    setMigrando(true);
    try {
      await syncReportToAuditor({ templateId, ...migrarDados, cell: migrarCell });
      toast.success(migrarCell === "rpa" ? "Migrado para Defesa Técnica" : "Migrado para Executados", {
        description: [migrarDados.fac && `FV ${migrarDados.fac}`, migrarDados.os && `OS ${migrarDados.os}`]
          .filter(Boolean)
          .join(" · "),
      });
      setMigrarOpen(false);
      setMigrarDados(null);
    } catch (error) {
      toast.error("Não foi possível migrar", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setMigrando(false);
    }
  };

  const handleNewReport = () => {
    window.localStorage.removeItem(CURRENT_DRAFT_KEY);
    window.localStorage.removeItem(LOCAL_DRAFT_KEY);
    draftIdRef.current = null;
    savedSignature.current = "";
    setValues(getDefaultValues(template));
    setPhotos({});
    setObjeto(template.objeto ?? "");
    setObservacoes("");
    setGeotag({ enabled: false, defaults: emptyGeotag() });
    setCurrentDraftId(null);
    toast.success("Novo relatório em branco");
  };

  /** Zera o formulário (campos, fotos, legendas, observação e marca) sem apagar o rascunho salvo. */
  const handleClearReport = () => {
    setClearOpen(false);
    window.localStorage.removeItem(LOCAL_DRAFT_KEY);
    draftIdRef.current = null;
    setValues(Object.fromEntries(template.fields.map((field) => [field.id, ""])));
    setPhotos({});
    setObjeto(template.objeto ?? "");
    setObservacoes("");
    setGeotag({ enabled: false, defaults: emptyGeotag() });
    setCurrentDraftId(null);
    savedSignature.current = "";
    window.localStorage.removeItem(CURRENT_DRAFT_KEY);
    toast.success("Relatório limpo para novo preenchimento");
  };

  const handleOpenDraft = (draft: ReportDraft) => {
    hydrateDraft(draft);
    draftIdRef.current = draft.id;
    window.localStorage.setItem(CURRENT_DRAFT_KEY, draft.id);
    savedSignature.current = draftSignature(draft);
    toast.success("Relatório carregado", { description: draft.name });
  };

  const handleDuplicateDraft = async (draft: ReportDraft) => {
    const now = new Date().toISOString();
    const saved = await saveReport({ ...draft, id: createId(), createdAt: now, updatedAt: now });
    if (saved) {
      toast.success("Relatório duplicado");
    }
  };

  const handleDeleteDraft = async (draftId: string) => {
    const removed = await removeReport(draftId);
    if (!removed) {
      return;
    }
    if (currentDraftId === draftId) {
      setCurrentDraftId(null);
      draftIdRef.current = null;
      window.localStorage.removeItem(CURRENT_DRAFT_KEY);
      window.localStorage.removeItem(LOCAL_DRAFT_KEY);
    }
    toast.success("Relatório excluído da nuvem");
  };

  /**
   * Fluxo protegido: salva o relatório, gera o PDF, grava o arquivo e só então
   * aplica a retenção dos dois mais recentes. Qualquer falha preserva os antigos.
   */
  const esperarFolhas = async (limiteMs = 2500): Promise<boolean> => {
    const inicio = Date.now();
    while (Date.now() - inicio < limiteMs) {
      const portal = document.getElementById("print-portal");
      if (portal && portal.querySelector(".print-sheet")) {
        return true;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 50));
    }
    return false;
  };

  /**
   * Impressão direta na página (sem baixar e sem janela pop-up).
   * As fotos são embutidas como data URL antes de imprimir, o que garante que
   * apareçam mesmo quando o navegador não carrega imagens externas na impressão.
   */
  /** Espera as imagens das folhas carregarem. */
  const esperarImagens = async (limiteMs = 6000): Promise<boolean> => {
    const inicio = Date.now();
    while (Date.now() - inicio < limiteMs) {
      const imagens = Array.from(document.querySelectorAll<HTMLImageElement>("#print-portal img"));
      const pendentes = imagens.filter((img) => !img.complete || img.naturalWidth === 0);
      if (pendentes.length === 0) {
        return true;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 80));
    }
    return false;
  };

  /** Converte as fotos em data URL para a impressão não depender da rede. */
  const embutirFotosNaImpressao = async () => {
    const imagens = Array.from(
      document.querySelectorAll<HTMLImageElement>("#print-portal .sheet-photo-img"),
    );

    await Promise.all(
      imagens.map(async (img) => {
        if (!img.src || img.src.startsWith("data:")) {
          return;
        }
        try {
          if (!img.complete) {
            await img.decode();
          }
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const contexto = canvas.getContext("2d");
          if (!contexto) {
            return;
          }
          contexto.drawImage(img, 0, 0);
          img.src = canvas.toDataURL("image/jpeg", 0.92);
        } catch {
          /* mantém a imagem original se não for possível converter */
        }
      }),
    );
  };

  const handlePrint = async () => {
    setExporting(true);
    setPreparandoImpressao(true);
    try {
      if (!(await esperarFolhas())) {
        toast.error("Não foi possível preparar as folhas para impressão.");
        return;
      }

      await esperarImagens();
      await embutirFotosNaImpressao();

      toast.success("Pronto para imprimir", {
        description: "Confirme na janela de impressão do navegador.",
      });

      // Deixa o navegador pintar as folhas antes de abrir a impressão.
      await new Promise((resolve) => window.setTimeout(resolve, 120));
      printReport();
    } catch (problem) {
      toast.error("Não foi possível preparar a impressão", {
        description: problem instanceof Error ? problem.message : undefined,
      });
    } finally {
      window.setTimeout(() => {
        setExporting(false);
        setPreparandoImpressao(false);
      }, 800);
    }
  };

  const handleDownload = async () => {
    setExporting(true);
    try {
      const draft = buildDraft(currentDraftId ?? draftIdRef.current ?? undefined);
      const saved = await saveReport(draft);

      if (!saved) {
        toast.error("Relatório não foi salvo", {
          description: "O PDF não foi gerado e os relatórios anteriores foram mantidos.",
        });
        return;
      }

      setCurrentDraftId(saved.id);
      window.localStorage.setItem(CURRENT_DRAFT_KEY, saved.id);
      savedSignature.current = draftSignature(saved);

      const fileName = buildReportFileName(templateId, values);

      if (!(await esperarFolhas())) {
        throw new Error("Não foi possível preparar as folhas do relatório para o PDF.");
      }

      const { pdf } = await buildReportDocument();
      const blob = pdf.output("blob") as Blob;
      const url = URL.createObjectURL(blob);

      setPdfPronto((anterior) => {
        if (anterior) {
          URL.revokeObjectURL(anterior.url);
        }
        return { url, nome: fileName };
      });

      const result = await savePdfBlob(blob, fileName);

      if (result === "cancelled") {
        toast.info("Download cancelado", {
          description: "Os relatórios anteriores foram mantidos.",
        });
        return;
      }

      // Pós 60: pergunta se o operador quer levar a FV/OS para "Executados".
      if (templateId.startsWith("pos_60") && (values.fac?.trim() || values.os?.trim())) {
        setMigrarDados({
          fac: values.fac ?? "",
          os: values.os ?? "",
          address: values.endereco ?? "",
          serviceType: values.servicoExda ?? "",
        });
        setMigrarCell("respondidos");
        setMigrarOpen(true);
      }

      if (result === "unconfirmed") {
        const dentroDoPreview = !isFilePickerAvailable() && window.self !== window.top;
        toast.info("PDF gerado", {
          description: dentroDoPreview
            ? `${fileName} • a pré-visualização não permite escolher onde salvar. Se o arquivo não aparecer, abra o sistema em uma aba própria do navegador e gere novamente.`
            : `${fileName} • este navegador não confirma a gravação do arquivo, então os relatórios anteriores foram preservados.`,
        });
        return;
      }

      const pruned = await pruneExcess(1);
      toast.success("PDF salvo com sucesso", {
        description:
          pruned && pruned.deleted > 0
            ? `${fileName} • ${pruned.deleted} relatório(s) antigo(s) removido(s), mantendo apenas o mais recente.`
            : `${fileName} • mantido apenas o relatório mais recente.`,
      });
    } catch (error) {
      toast.error("Não foi possível gerar o PDF", {
        description:
          error instanceof Error
            ? `${error.message} Os relatórios anteriores foram mantidos.`
            : "Os relatórios anteriores foram mantidos.",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="space-y-5">
        <PageHeader
          icon={FileText}
          title="Emissor de Relatórios de Vistoria"
          description="Escolha o modelo, preencha o cabeçalho e insira as fotos colando com Ctrl+V. A pré-visualização mostra a folha A4 exatamente como ela será impressa."
          chips={[
            { icon: Layers, label: template.shortTitle },
            { icon: FileText, label: `${pages} página(s)` },
            { icon: Images, label: `${filledPhotos} foto(s) inseridas` },
            {
              icon: MessageSquareText,
              label: observacoes.trim() ? "Observação preenchida" : "Sem observação",
            },
            { icon: MapPin, label: geotag.enabled ? "Marca de local ativa" : "Sem marca de local" },
          ]}
          actions={
            <>
              <Button type="button" variant="glass" onClick={handleNewReport}>
                <Plus className="h-4 w-4" />
                Novo relatório
              </Button>
              {templateId === "fiscalizar_pendencias" && (
                <Button
                  type="button"
                  variant="glass"
                  onClick={() => void buscarFotosDoPdf()}
                  disabled={buscandoFotos}
                >
                  {buscandoFotos ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ImagePlus className="h-4 w-4" />
                  )}
                  Fotos do PDF
                </Button>
              )}
              <Button
                type="button"
                variant="glass"
                onClick={() => void handleAtualizarDados()}
              >
                <RefreshCw className="h-4 w-4" />
                Atualizar
              </Button>
              <Button type="button" variant="glass" onClick={() => setClearOpen(true)}>
                <Eraser className="h-4 w-4" />
                Limpar relatório
              </Button>
              <Button type="button" variant="secondary" onClick={() => void handleSaveDraft()}>
                <Save className="h-4 w-4" />
                {currentDraftId ? "Atualizar rascunho" : "Salvar rascunho"}
              </Button>
            </>
          }
        />

        {pdfPronto && (
          <Card className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">PDF pronto</h2>
                <p className="text-[11px] text-muted-foreground">
                  {pdfPronto.nome} — se o download não iniciar, use os botões ou salve pelo visualizador abaixo.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="glow" size="sm">
                  <a href={pdfPronto.url} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" />
                    Abrir PDF
                  </a>
                </Button>
                <Button asChild variant="glass" size="sm">
                  <a href={pdfPronto.url} download={pdfPronto.nome}>
                    <Download className="h-4 w-4" />
                    Baixar
                  </a>
                </Button>
              </div>
            </div>
            <iframe
              title="Prévia do PDF do relatório"
              src={pdfPronto.url}
              className="mt-3 h-[70vh] w-full rounded-lg border border-border"
            />
          </Card>
        )}

        <div className="panel-glass flex items-start gap-2 rounded-xl px-4 py-3 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <span>
            Os relatórios e as logos ficam salvos na nuvem e disponíveis para toda a equipe. Use "Baixar
            PDF" ou "Imprimir" para gerar o arquivo final.
          </span>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.02fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <TemplatePickerCard selectedId={templateId} onSelect={handleTemplateChange} />
            <ReportForm
              template={template}
              values={values}
              onValueChange={handleValueChange}
              objeto={objeto}
              onObjetoChange={setObjeto}
              observacoes={observacoes}
              onObservacoesChange={setObservacoes}
              onRefresh={() => void handleAtualizarDados()}
            />
            <InstitutionalHeaderForm settings={settings} onChange={updateSettings} />
            <PhotoSlotGrid
              slots={template.photoSlots}
              photos={photos}
              onChange={handlePhotoChange}
              geotag={geotag}
              onGeotagChange={setGeotag}
              enderecoPadrao={values.endereco}
            />
            <DraftsList
              drafts={drafts}
              currentId={currentDraftId}
              onOpen={handleOpenDraft}
              onDuplicate={(draft) => void handleDuplicateDraft(draft)}
              onDelete={(draftId) => void handleDeleteDraft(draftId)}
            />
          </div>

          <Card className="flex flex-col overflow-hidden lg:sticky lg:top-0">
            <span className="tech-strip absolute inset-x-0 top-0" />
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-glass-border/40 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-foreground">Pré-visualização A4</p>
                <p className="text-xs text-muted-foreground">
                  {pages} página(s) • {Math.round(scale * 100)}% de zoom
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="bg-accent/70 text-accent-foreground">
                  {template.shortTitle}
                </Badge>
                <Button
                  type="button"
                  variant="glass"
                  size="sm"
                  disabled={preparandoImpressao}
                  onClick={() => void handlePrint()}
                >
                  {preparandoImpressao ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Printer className="h-4 w-4" />
                  )}
                  {preparandoImpressao ? "Preparando..." : "Imprimir"}
                </Button>
                <Button
                  type="button"
                  variant="glow"
                  size="sm"
                  onClick={() => void handleDownload()}
                  disabled={exporting}
                >
                  {exporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Baixar PDF
                </Button>
              </div>
            </div>

            <div ref={outerRef} className="scroll-slim max-h-[74vh] overflow-auto bg-glass/30 p-4">
              <div style={{ height: height > 0 ? `${height}px` : undefined }}>
                <div
                  ref={innerRef}
                  className="preview-stack w-[210mm] origin-top-left"
                  style={{ transform: `scale(${scale})` }}
                >
                  {previewView}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Dialog
        open={migrarOpen}
        onOpenChange={(open) => {
          setMigrarOpen(open);
          if (!open) {
            setMigrarDados(null);
          }
        }}
      >
        <DialogContent className="panel-glass rounded-2xl sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="text-base">
              Migrar para {migrarCell === "rpa" ? "Defesa Técnica" : "Executados"}?
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              Relatório Pós 60 emitido
              {migrarDados?.fac || migrarDados?.os ? (
                <>
                  {" "}
                  (FV <strong>{migrarDados?.fac || "—"}</strong> · OS{" "}
                  <strong>{migrarDados?.os || "—"}</strong>)
                </>
              ) : null}
              . Escolha para qual célula do Qualy Auditor deseja mover esta FV/OS:
            </DialogDescription>
          </DialogHeader>
          <label className="block text-[11px] text-muted-foreground">
            Célula de destino
            <select
              value={migrarCell}
              onChange={(event) => setMigrarCell(event.target.value as "respondidos" | "rpa")}
              className="mt-0.5 h-9 w-full rounded-md border border-input bg-background/70 px-2 text-xs"
            >
              <option value="respondidos">Executados</option>
              <option value="rpa">Defesa Técnica</option>
            </select>
          </label>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setMigrarOpen(false);
                setMigrarDados(null);
              }}
              disabled={migrando}
            >
              Agora não
            </Button>
            <Button type="button" variant="glow" onClick={() => void confirmarMigracao()} disabled={migrando}>
              {migrando ? "Migrando..." : "Migrar agora"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={clearOpen} onOpenChange={setClearOpen}>
        <DialogContent className="panel-glass rounded-2xl sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="text-base">Limpar relatório</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              Deseja limpar os dados deste relatório e iniciar um novo? Verifique se suas alterações
              foram salvas antes de continuar. O relatório salvo anteriormente permanece na lista de
              relatórios salvos.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setClearOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="glow" onClick={handleClearReport}>
              <Eraser className="h-4 w-4" />
              Limpar e iniciar novo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {exporting && <PrintPortal>{documentView}</PrintPortal>}
    </>
  );
}
