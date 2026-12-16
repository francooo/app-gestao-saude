import { healthApi, type SymptomEntry } from '@gestao/shared/api/health';
import {
  blocosDoPeriodo,
  diarioDeSintomasEmHtml,
  PERIODOS_DO_DIARIO,
  periodoDosUltimos,
} from '@gestao/shared/lib/relatorio';
import { useState } from 'react';

import { mensagemDoErro } from '@/api/doses';
import { Chip, Chips } from '@/ui/Chip';
import { Icone } from '@/ui/Icone';
import botoes from '@/ui/botoes.module.css';

import estilos from './BaixarDiarioDeSintomas.module.css';

/**
 * "Baixar PDF" do diario de sintomas.
 *
 * Mesmo caminho do relatorio de saude: o HTML vai para um iframe escondido e
 * a impressao do navegador vira o PDF ("Salvar como PDF"). Sem biblioteca
 * nova e com o texto selecionavel no arquivo.
 */
export function BaixarDiarioDeSintomas({ perfilId, nome }: { perfilId: string; nome: string }) {
  const [dias, setDias] = useState<number>(30);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function baixar() {
    setGerando(true);
    setErro(null);
    try {
      const agora = new Date();
      const { inicio, fim } = periodoDosUltimos(dias, agora);
      // A API aceita no maximo 31 dias por busca.
      const blocos = await Promise.all(
        blocosDoPeriodo(inicio, fim).map((b) =>
          healthApi.listSymptoms({ profileId: perfilId, from: b.de, to: b.ate }),
        ),
      );
      const vistos = new Set<string>();
      const registros = blocos
        .flat()
        .filter((r: SymptomEntry) => !vistos.has(r.id) && vistos.add(r.id));
      imprimir(diarioDeSintomasEmHtml({ nome, inicio, fim, agora, registros }));
    } catch (e) {
      setErro(mensagemDoErro(e));
    } finally {
      setGerando(false);
    }
  }

  return (
    <div className={estilos.caixa}>
      <Chips rotulo="Período do PDF">
        {PERIODOS_DO_DIARIO.map((d) => (
          <Chip key={d} rotulo={`${d} dias`} ativo={dias === d} onClick={() => setDias(d)} />
        ))}
      </Chips>
      <button
        type="button"
        className={`${botoes.contorno} ${estilos.botao}`}
        onClick={() => void baixar()}
        disabled={gerando}
      >
        <Icone nome="download" size={18} />
        {gerando ? 'Preparando…' : `Baixar PDF dos últimos ${dias} dias`}
      </button>
      <p className={estilos.dica}>
        Na janela que abrir, escolha <strong>Salvar como PDF</strong>.
      </p>
      {erro ? (
        <p className={estilos.erro} role="alert">
          Não consegui gerar o PDF: {erro}
        </p>
      ) : null}
    </div>
  );
}

/** Imprime o documento num iframe escondido e o remove depois. */
function imprimir(html: string) {
  const quadro = document.createElement('iframe');
  quadro.setAttribute('aria-hidden', 'true');
  quadro.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  quadro.onload = () => {
    const janela = quadro.contentWindow;
    if (!janela) return;
    janela.addEventListener('afterprint', () => quadro.remove(), { once: true });
    // Garantia: se o "afterprint" nao vier, some em 1 minuto.
    window.setTimeout(() => quadro.remove(), 60_000);
    janela.focus();
    janela.print();
  };
  quadro.srcdoc = html;
  document.body.appendChild(quadro);
}
