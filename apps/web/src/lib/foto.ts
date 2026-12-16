/**
 * Fotos na versao web: escolher um arquivo (ou a camera, no celular) e
 * reduzi-lo antes de enviar.
 *
 * Os tamanhos e tetos sao os MESMOS de apps/mobile/src/lib/foto.ts — a API
 * recusa o que passar deles, e uma foto guardada pela web precisa caber onde
 * a do aplicativo cabe. La o trabalho e do expo-image-manipulator; aqui, de um
 * <canvas>.
 *
 * Nao ha a pergunta "camera ou galeria" do aplicativo: o seletor de arquivo do
 * navegador ja oferece as duas coisas no celular, e no computador so existe
 * arquivo.
 */

// Retrato (medico, membro da familia): quadrado pequeno.
const LADO = 200;
const LADO_REDUZIDO = 150;
const TETO = 24_000;
const QUALIDADES = [0.6, 0.45, 0.3];

// Documento (receita, caixa): legivel, com o lado maior limitado.
const LADO_DOCUMENTO = 1280;
const LADO_DOCUMENTO_REDUZIDO = 1024;
const TETO_DOCUMENTO = 400_000;
const QUALIDADES_DOCUMENTO = [0.7, 0.55, 0.4];

export type ResultadoFoto =
  | { ok: true; dataUri: string }
  | { ok: false; motivo: 'cancelado' | 'falha' };

/**
 * Abre o seletor de arquivos do navegador.
 *
 * PRECISA ser chamada direto do clique: o navegador so abre o seletor em
 * resposta a um gesto, e um `await` antes desta chamada ja perde o gesto.
 */
function abrirSeletor(camera: boolean, aceitar = 'image/*'): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = aceitar;
    // No celular, sugere a camera traseira; no computador o atributo e ignorado.
    if (camera) input.capture = 'environment';
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

async function carregar(arquivo: File): Promise<ImageBitmap | HTMLImageElement> {
  // createImageBitmap respeita a orientacao EXIF (foto de celular deitada).
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    } catch {
      // Formato que o navegador nao decodifica por aqui: tenta pelo <img>.
    }
  }
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** O que da para desenhar num canvas: foto decodificada ou a pagina de um PDF. */
type Fonte = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

type Recorte = { sx: number; sy: number; sw: number; sh: number; w: number; h: number };

function desenhar(imagem: Fonte, r: Recorte): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = r.w;
  canvas.height = r.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // JPEG nao tem transparencia: PNG transparente viraria preto sem este fundo.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, r.w, r.h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imagem, r.sx, r.sy, r.sw, r.sh, 0, 0, r.w, r.h);
  return canvas;
}

function comprimirAte(canvas: HTMLCanvasElement, teto: number, qualidades: number[]): string | null {
  for (const qualidade of qualidades) {
    const dataUri = canvas.toDataURL('image/jpeg', qualidade);
    if (dataUri.length <= teto) return dataUri;
  }
  return null;
}

function prepararQuadrado(imagem: ImageBitmap | HTMLImageElement): string | null {
  const lado = Math.min(imagem.width, imagem.height);
  if (lado <= 0) return null;
  const centro = { sx: (imagem.width - lado) / 2, sy: (imagem.height - lado) / 2, sw: lado, sh: lado };
  for (const alvo of [LADO, LADO_REDUZIDO]) {
    const canvas = desenhar(imagem, { ...centro, w: alvo, h: alvo });
    const cabe = canvas && comprimirAte(canvas, TETO, QUALIDADES);
    if (cabe) return cabe;
  }
  return null;
}

function prepararDocumento(imagem: Fonte): string | null {
  return prepararPeloMaiorLado(
    imagem,
    [LADO_DOCUMENTO, LADO_DOCUMENTO_REDUZIDO],
    TETO_DOCUMENTO,
    QUALIDADES_DOCUMENTO,
  );
}

/**
 * Refeicao: o prato so precisa ser reconhecivel. 640 px e ~90 KB, porque sao
 * ate tres por dia por pessoa guardadas no banco (o servidor aceita 150 000).
 */
function prepararRefeicao(imagem: Fonte): string | null {
  return prepararPeloMaiorLado(imagem, [640, 480], 120_000, [0.6, 0.45, 0.35]);
}

function prepararPeloMaiorLado(
  imagem: Fonte,
  lados: number[],
  teto: number,
  qualidades: number[],
): string | null {
  const maior = Math.max(imagem.width, imagem.height);
  if (maior <= 0) return null;
  for (const alvo of lados) {
    const escala = Math.min(1, alvo / maior);
    const canvas = desenhar(imagem, {
      sx: 0,
      sy: 0,
      sw: imagem.width,
      sh: imagem.height,
      w: Math.round(imagem.width * escala),
      h: Math.round(imagem.height * escala),
    });
    const cabe = canvas && comprimirAte(canvas, teto, qualidades);
    if (cabe) return cabe;
  }
  return null;
}

async function escolher(
  camera: boolean,
  preparar: (imagem: ImageBitmap | HTMLImageElement) => string | null,
): Promise<ResultadoFoto> {
  const arquivo = await abrirSeletor(camera);
  if (!arquivo) return { ok: false, motivo: 'cancelado' };
  try {
    const dataUri = preparar(await carregar(arquivo));
    return dataUri ? { ok: true, dataUri } : { ok: false, motivo: 'falha' };
  } catch {
    return { ok: false, motivo: 'falha' };
  }
}

/** Retrato quadrado de 200 px (medico, membro da familia). Chame direto do clique. */
export function escolherFoto(opcoes?: { camera?: boolean }): Promise<ResultadoFoto> {
  return escolher(opcoes?.camera ?? false, prepararQuadrado);
}

/** Receita ou caixa: ate 1280 px no lado maior. Chame direto do clique. */
export function escolherFotoDeDocumento(opcoes?: { camera?: boolean }): Promise<ResultadoFoto> {
  return escolher(opcoes?.camera ?? false, prepararDocumento);
}

/** Foto da refeicao: ate 640 px no lado maior. Chame direto do clique. */
export function escolherFotoDeRefeicao(opcoes?: { camera?: boolean }): Promise<ResultadoFoto> {
  return escolher(opcoes?.camera ?? false, prepararRefeicao);
}

/**
 * A primeira pagina de um PDF como imagem, no proprio navegador.
 *
 * A API so le IMAGEM; o PDF vira um <canvas> aqui e segue o mesmo caminho da
 * foto (prepararDocumento). O pdfjs e carregado so quando alguem escolhe um
 * PDF — e pesado, e a maioria das leituras e foto.
 */
async function primeiraPaginaDoPdf(arquivo: File): Promise<HTMLCanvasElement | null> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await arquivo.arrayBuffer() }).promise;
  try {
    const pagina = await doc.getPage(1);
    const base = pagina.getViewport({ scale: 1 });
    // O lado maior perto do teto do documento: legivel sem pesar.
    const escala = Math.min(3, LADO_DOCUMENTO / Math.max(base.width, base.height));
    const viewport = pagina.getViewport({ scale: escala });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await pagina.render({ canvasContext: ctx, viewport }).promise;
    return canvas;
  } finally {
    void doc.destroy();
  }
}

/**
 * Receita por ARQUIVO: imagem ou PDF (so a primeira pagina). Chame direto do
 * clique. O resultado e o mesmo JPEG de escolherFotoDeDocumento.
 */
export async function escolherArquivoDeDocumento(): Promise<ResultadoFoto> {
  const arquivo = await abrirSeletor(false, 'image/*,application/pdf');
  if (!arquivo) return { ok: false, motivo: 'cancelado' };
  try {
    if (arquivo.type === 'application/pdf' || arquivo.name.toLowerCase().endsWith('.pdf')) {
      const canvas = await primeiraPaginaDoPdf(arquivo);
      const dataUri = canvas ? prepararDocumento(canvas) : null;
      return dataUri ? { ok: true, dataUri } : { ok: false, motivo: 'falha' };
    }
    const dataUri = prepararDocumento(await carregar(arquivo));
    return dataUri ? { ok: true, dataUri } : { ok: false, motivo: 'falha' };
  } catch {
    return { ok: false, motivo: 'falha' };
  }
}
