import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { signedPdfUrl } from "@/lib/auditor-save";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

interface Placement {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PageAnalysis {
  page: pdfjs.PDFPageProxy;
  viewport: pdfjs.PageViewport;
  placements: Placement[];
  score: number;
}

const IMAGE_OPS = new Set<number>([
  pdfjs.OPS.paintImageXObject,
  pdfjs.OPS.paintJpegXObject,
  pdfjs.OPS.paintImageXObjectRepeat,
  pdfjs.OPS.paintInlineImageXObject,
]);

/**
 * A página fotográfica do modelo tem 4 fotos em grade. O PDF pode conter
 * outros elementos gráficos (logos, carimbos); por isso consideramos apenas
 * imagens grandes e escolhemos as quatro maiores.
 */
function isPhotoPlacement(placement: Placement, viewport: pdfjs.PageViewport): boolean {
  const coversWholePage =
    placement.width >= viewport.width * 0.85 && placement.height >= viewport.height * 0.85;
  return (
    !coversWholePage &&
    placement.width >= viewport.width * 0.14 &&
    placement.height >= viewport.height * 0.09 &&
    placement.width * placement.height >= viewport.width * viewport.height * 0.02
  );
}

function samePlacement(a: Placement, b: Placement): boolean {
  return (
    Math.abs(a.x - b.x) < 2 &&
    Math.abs(a.y - b.y) < 2 &&
    Math.abs(a.width - b.width) < 2 &&
    Math.abs(a.height - b.height) < 2
  );
}

async function analyzePage(page: pdfjs.PDFPageProxy, scale: number): Promise<PageAnalysis> {
  const viewport = page.getViewport({ scale });
  const [content, operators] = await Promise.all([
    page.getTextContent(),
    page.getOperatorList(),
  ]);

  const texto = content.items
    .map((item) => ("str" in item ? item.str : ""))
    .join(" ");
  const etiquetas = (texto.match(/foto\s*n?[º°o]?\.?\s*[1-9]/gi) ?? []).length;

  const ctmStack: number[][] = [];
  let ctm: number[] = [1, 0, 0, 1, 0, 0];
  const placements: Placement[] = [];

  for (let index = 0; index < operators.fnArray.length; index += 1) {
    const fn = operators.fnArray[index];
    const args = operators.argsArray[index] as unknown[];

    if (fn === pdfjs.OPS.save) {
      ctmStack.push(ctm.slice());
      continue;
    }
    if (fn === pdfjs.OPS.restore) {
      ctm = ctmStack.pop() ?? ctm;
      continue;
    }
    if (fn === pdfjs.OPS.paintFormXObjectBegin) {
      // As fotos podem estar dentro de um Form XObject; a matriz do formulário
      // precisa entrar na posição de cada imagem.
      ctmStack.push(ctm.slice());
      const matrix = args[0] as number[] | null | undefined;
      if (matrix && matrix.length === 6) {
        ctm = pdfjs.Util.transform(ctm, matrix);
      }
      continue;
    }
    if (fn === pdfjs.OPS.paintFormXObjectEnd) {
      ctm = ctmStack.pop() ?? ctm;
      continue;
    }
    if (fn === pdfjs.OPS.transform) {
      ctm = pdfjs.Util.transform(ctm, args as number[]);
      continue;
    }
    if (fn === pdfjs.OPS.setTransform) {
      ctm = (args as number[]).slice(0, 6);
      continue;
    }
    if (!IMAGE_OPS.has(fn)) {
      continue;
    }

    const points = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ].map(([x, y]) => {
      const transformed = pdfjs.Util.applyTransform([x, y], ctm);
      return viewport.convertToViewportPoint(transformed[0], transformed[1]);
    });

    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    const placement: Placement = {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
    if (
      placement.width > 0 &&
      placement.height > 0 &&
      !placements.some((current) => samePlacement(current, placement))
    ) {
      placements.push(placement);
    }
  }

  const photos = placements.filter((placement) => isPhotoPlacement(placement, viewport));
  // A página certa tem as quatro fotos juntas; o texto "Foto nº" apenas ajuda.
  // Assim, uma página de rótulos sem fotos não vence a página fotográfica.
  const score =
    (photos.length >= 4 ? 1000 : 0) +
    etiquetas * 10 +
    photos.length * 10 +
    Math.min(photos.length, 4);

  console.info("[fotos-pdf] página analisada", {
    page: page.pageNumber,
    etiquetas,
    fotos: photos.length,
    score,
  });

  return { page, viewport, placements: photos, score };
}

/**
 * Extrai as quatro fotos da página fotográfica do PDF e devolve as imagens na
 * ordem 1, 2, 3, 4. A tela do Emissor usa a 1 e a 4 nos campos do serviço
 * reclamado; as fotos do serviço executado continuam manuais.
 */
export async function extractPendenciaPhotos(pdfPath: string): Promise<string[]> {
  const url = await signedPdfUrl(pdfPath);
  if (!url) {
    throw new Error("PDF do documento não disponível para leitura.");
  }

  const loadingTask = pdfjs.getDocument({ url });
  const pdf = await loadingTask.promise;
  try {
    let best: PageAnalysis | null = null;

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const analysis = await analyzePage(page, 3);
      if (!best || analysis.score > best.score) {
        best = analysis;
      }
      if (analysis.score < 100) {
        page.cleanup();
      }
    }

    if (!best || best.placements.length < 4) {
      console.warn("[fotos-pdf] nenhuma página com quatro fotos", {
        escolhida: best?.page.pageNumber,
        fotos: best?.placements.length ?? 0,
      });
      throw new Error("O PDF não tem as quatro fotos no formato esperado.");
    }
    console.info("[fotos-pdf] página escolhida", {
      page: best.page.pageNumber,
      fotos: best.placements.length,
    });

    // As quatro maiores imagens são as fotos; ordena em grade (linha/coluna).
    const photos = [...best.placements]
      .sort((a, b) => b.width * b.height - a.width * a.height)
      .slice(0, 4)
      .sort((a, b) => {
        const rowA = Math.floor(a.y / (best!.viewport.height * 0.25));
        const rowB = Math.floor(b.y / (best!.viewport.height * 0.25));
        return rowA - rowB || a.x - b.x;
      });

    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(best.viewport.width);
    canvas.height = Math.ceil(best.viewport.height);
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Não foi possível preparar a imagem do PDF.");
    }
    await best.page.render({ canvasContext: context, viewport: best.viewport, canvas }).promise;

    const images: string[] = [];
    for (const photo of photos) {
      const x = Math.max(0, Math.floor(photo.x));
      const y = Math.max(0, Math.floor(photo.y));
      const width = Math.min(canvas.width - x, Math.ceil(photo.width));
      const height = Math.min(canvas.height - y, Math.ceil(photo.height));
      if (width <= 0 || height <= 0) {
        continue;
      }
      const crop = document.createElement("canvas");
      crop.width = width;
      crop.height = height;
      const cropContext = crop.getContext("2d");
      if (!cropContext) {
        continue;
      }
      cropContext.drawImage(canvas, x, y, width, height, 0, 0, width, height);
      images.push(crop.toDataURL("image/jpeg", 0.92));
    }

    if (images.length < 4) {
      throw new Error("Não foi possível recortar as quatro fotos do PDF.");
    }
    return images;
  } finally {
    // PDFDocumentProxy não expõe destroy(); quem encerra documento e worker é
    // a tarefa de carregamento. A limpeza nunca pode descartar as fotos já
    // extraídas.
    try {
      await loadingTask.destroy();
    } catch {
      /* PDF já liberado */
    }
  }
}
