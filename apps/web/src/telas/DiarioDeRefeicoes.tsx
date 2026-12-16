import { useQuery, useQueryClient } from '@tanstack/react-query';
import { healthApi, type MealEntry, type MealKind } from '@gestao/shared/api/health';
import {
  horaValida,
  momentoEscolhido,
  refeicaoPelaHora,
  rotuloDaRefeicao,
  rotuloDoDia,
  TIPOS_DE_REFEICAO,
} from '@gestao/shared/lib/diarioDeSintomas';
import { hora } from '@gestao/shared/lib/posologia';
import { isSameDay } from 'date-fns';
import { useState, type FormEvent } from 'react';

import { CHAVES } from '@/api/consultas';
import { mensagemDoErro } from '@/api/doses';
import { escolherFotoDeRefeicao } from '@/lib/foto';
import { Carregando } from '@/ui/Carregando';
import { Chip, Chips } from '@/ui/Chip';
import { useDialogos } from '@/ui/Dialogo';
import { FormField } from '@/ui/FormField';
import { Icone } from '@/ui/Icone';
import { ImageViewer } from '@/ui/ImageViewer';
import { Aviso } from '@/ui/Pagina';
import { PrimaryButton } from '@/ui/PrimaryButton';
import { SectionHeader } from '@/ui/SectionHeader';
import { SurfaceCard } from '@/ui/SurfaceCard';

import estilos from './DiarioDeRefeicoes.module.css';

/**
 * A foto de uma refeicao em miniatura, buscada sob demanda (a listagem nao traz
 * as fotos). Sem foto, ou enquanto carrega, o icone do tipo.
 */
export function MiniaturaDeRefeicao({
  meal,
  size = 52,
  onAbrir,
}: {
  meal: Pick<MealEntry, 'id' | 'kind' | 'hasPhoto'>;
  size?: number;
  onAbrir?: (uri: string) => void;
}) {
  const foto = useQuery({
    queryKey: CHAVES.fotoDaRefeicao(meal.id),
    queryFn: () => healthApi.getMealPhoto(meal.id),
    enabled: meal.hasPhoto,
    staleTime: Infinity,
  });
  const icone = TIPOS_DE_REFEICAO.find((t) => t.chave === meal.kind)?.icone ?? 'mci:silverware-fork-knife';
  const estilo = { width: size, height: size };

  if (foto.data) {
    const img = <img src={foto.data} alt="" className={estilos.miniatura} style={estilo} />;
    return onAbrir ? (
      <button
        type="button"
        className={estilos.miniaturaBotao}
        onClick={() => onAbrir(foto.data!)}
        aria-label="Ver a foto da refeição"
      >
        {img}
      </button>
    ) : (
      img
    );
  }
  return (
    <span className={estilos.semFoto} style={estilo} aria-hidden="true">
      <Icone nome={icone} size={Math.round(size * 0.45)} />
    </span>
  );
}

/**
 * O diario de refeicoes na web: formulario e lista da pessoa do cabecalho.
 * Mesmo desenho do aplicativo (components/DiarioDeRefeicoes).
 */
export function DiarioDeRefeicoes({ perfilId }: { perfilId: string }) {
  const queryClient = useQueryClient();
  const { confirmar, avisar } = useDialogos();
  const chave = CHAVES.refeicoes(perfilId);
  const refeicoes = useQuery({
    queryKey: chave,
    queryFn: () =>
      healthApi.listMeals({
        profileId: perfilId,
        from: new Date(Date.now() - 29 * 24 * 60 * 60 * 1000),
        to: new Date(),
      }),
  });
  const lista = refeicoes.data ?? [];

  const [tipo, setTipo] = useState<MealKind>(() => refeicaoPelaHora(new Date()));
  const [tipoEscolhido, setTipoEscolhido] = useState(false);
  const [descricao, setDescricao] = useState('');
  const [foto, setFoto] = useState<string | null>(null);
  const [dia, setDia] = useState<'hoje' | 'ontem'>('hoje');
  const [horario, setHorario] = useState(() => hora(new Date()));
  const [nota, setNota] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [salvoAs, setSalvoAs] = useState<string | null>(null);
  const [fotoAberta, setFotoAberta] = useState<string | null>(null);

  const agora = new Date();
  const quando = horaValida(horario) ? momentoEscolhido(dia, horario, agora) : null;
  const erroDoHorario = !horaValida(horario)
    ? 'Informe a hora, como 12:30.'
    : quando && quando > agora
      ? `Ainda não são ${horario}. Confira o horário.`
      : undefined;
  const podeSalvar = descricao.trim().length > 0 && !erroDoHorario && !salvando;

  function mudarHorario(v: string) {
    setHorario(v);
    setSalvoAs(null);
    if (!tipoEscolhido && horaValida(v)) {
      setTipo(refeicaoPelaHora(momentoEscolhido(dia, v, new Date())));
    }
  }

  async function pegarFoto(camera: boolean) {
    // Direto do clique, sem await antes: o navegador so abre o seletor assim.
    const r = await escolherFotoDeRefeicao({ camera });
    if (r.ok) {
      setFoto(r.dataUri);
      setSalvoAs(null);
    } else if (r.motivo === 'falha') {
      void avisar('Não consegui usar a foto', 'Tente de novo, ou escolha outra imagem.');
    }
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!podeSalvar || !quando) return;
    setSalvando(true);
    try {
      const criada = await healthApi.createMeal({
        profileId: perfilId,
        kind: tipo,
        description: descricao.trim(),
        photo: foto,
        occurredAt: quando.toISOString(),
        note: nota.trim() || null,
      });
      if (foto) queryClient.setQueryData(CHAVES.fotoDaRefeicao(criada.id), foto);
      queryClient.setQueryData<MealEntry[]>(chave, (atual) =>
        [criada, ...(atual ?? [])].sort(
          (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
        ),
      );
      setDescricao('');
      setFoto(null);
      setNota('');
      setDia('hoje');
      const depois = new Date();
      setHorario(hora(depois));
      setTipo(refeicaoPelaHora(depois));
      setTipoEscolhido(false);
      setSalvoAs(hora(quando));
    } catch (erro) {
      void avisar('Não consegui salvar', mensagemDoErro(erro));
    } finally {
      setSalvando(false);
    }
  }

  async function apagar(m: MealEntry) {
    const ok = await confirmar(
      'Apagar esta refeição?',
      'Os sintomas ligados a ela continuam, só perdem o vínculo.',
      'Apagar',
    );
    if (!ok) return;
    try {
      await healthApi.deleteMeal(m.id);
      queryClient.setQueryData<MealEntry[]>(chave, (atual) =>
        (atual ?? []).filter((x) => x.id !== m.id),
      );
      // O servidor desfez o vinculo nos sintomas: a lista deles busca de novo.
      void queryClient.invalidateQueries({ queryKey: CHAVES.sintomas(perfilId) });
    } catch (erro) {
      void avisar('Não consegui apagar', mensagemDoErro(erro));
    }
  }

  const grupos: { dia: string; itens: MealEntry[] }[] = [];
  for (const m of lista) {
    const d = new Date(m.occurredAt);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && isSameDay(new Date(ultimo.itens[0]!.occurredAt), d)) ultimo.itens.push(m);
    else grupos.push({ dia: rotuloDoDia(d, agora), itens: [m] });
  }

  return (
    <div className={estilos.colunas}>
      <div>
        <form onSubmit={(e) => void salvar(e)} noValidate>
          <SurfaceCard className={estilos.bloco}>
            <h2 className={estilos.blocoTitulo} id="refeicao-tipo">
              O que foi comido?
            </h2>

            <div className={estilos.grade} role="radiogroup" aria-labelledby="refeicao-tipo">
              {TIPOS_DE_REFEICAO.map((t) => (
                <button
                  key={t.chave}
                  type="button"
                  role="radio"
                  aria-checked={t.chave === tipo}
                  className={estilos.item}
                  onClick={() => {
                    setTipo(t.chave);
                    setTipoEscolhido(true);
                    setSalvoAs(null);
                  }}
                >
                  <span className={estilos.circulo}>
                    <Icone nome={t.icone} size={22} />
                  </span>
                  {t.rotulo}
                </button>
              ))}
            </div>

            <FormField
              label="O que comeu"
              value={descricao}
              onChangeText={(v) => {
                setDescricao(v);
                setSalvoAs(null);
              }}
              placeholder="Ex.: arroz, feijão, frango e salada"
              maxLength={300}
              multiline
              readOnly={salvando}
            />

            <p className={estilos.rotulo}>Foto (opcional)</p>
            {foto ? (
              <div className={estilos.fotoLinha}>
                <img src={foto} alt="Foto da refeição escolhida" className={estilos.fotoPrevia} />
                <button type="button" className={estilos.tirar} onClick={() => setFoto(null)}>
                  <Icone nome="x" size={16} />
                  Tirar a foto
                </button>
              </div>
            ) : (
              <div className={estilos.botoesDeFoto}>
                <button type="button" className={estilos.botaoFoto} onClick={() => void pegarFoto(true)}>
                  <Icone nome="camera" size={16} />
                  Câmera
                </button>
                <button type="button" className={estilos.botaoFoto} onClick={() => void pegarFoto(false)}>
                  <Icone nome="image" size={16} />
                  Escolher arquivo
                </button>
              </div>
            )}

            <div className={estilos.quando}>
              <div>
                <p className={estilos.rotulo}>Quando</p>
                <Chips rotulo="Dia">
                  {(['hoje', 'ontem'] as const).map((d) => (
                    <Chip
                      key={d}
                      rotulo={d === 'hoje' ? 'Hoje' : 'Ontem'}
                      ativo={dia === d}
                      disabled={salvando}
                      onClick={() => {
                        setDia(d);
                        setSalvoAs(null);
                      }}
                    />
                  ))}
                </Chips>
              </div>
              <FormField
                label="Horário"
                type="time"
                value={horario}
                onChangeText={mudarHorario}
                error={erroDoHorario}
                readOnly={salvando}
              />
            </div>

            <FormField
              label="Observações"
              value={nota}
              onChangeText={(v) => {
                setNota(v);
                setSalvoAs(null);
              }}
              placeholder="Ex.: comi fora, porção grande..."
              maxLength={500}
              multiline
              readOnly={salvando}
            />

            <PrimaryButton
              title="Salvar refeição"
              tom="terracota"
              type="submit"
              loading={salvando}
              disabled={!podeSalvar}
            />
            {descricao.trim() === '' ? (
              <p className={estilos.apoio}>Conte o que foi comido para salvar.</p>
            ) : null}
            {salvoAs ? (
              <p className={estilos.salvo} role="status">
                Refeição salva às {salvoAs}.
              </p>
            ) : null}
          </SurfaceCard>
        </form>
      </div>

      <div>
        <div className={estilos.secao}>
          <SectionHeader title="Refeições recentes" />
        </div>

        {refeicoes.isPending ? (
          <Carregando />
        ) : refeicoes.isError && lista.length === 0 ? (
          <Aviso
            icone="alert-circle"
            erro
            acao={{ rotulo: 'Tentar de novo', onClick: () => void refeicoes.refetch() }}
          >
            Não consegui carregar as refeições agora.
          </Aviso>
        ) : lista.length === 0 ? (
          <p className={estilos.vazio}>As refeições anotadas aparecem aqui.</p>
        ) : (
          grupos.map((g) => (
            <SurfaceCard key={g.dia} className={estilos.bloco}>
              <p className={estilos.dia}>{g.dia}</p>
              <ul className={estilos.lista}>
                {g.itens.map((m) => (
                  <li key={m.id} className={estilos.refeicao}>
                    <MiniaturaDeRefeicao meal={m} onAbrir={setFotoAberta} />
                    <div className={estilos.textos}>
                      <p className={estilos.titulo}>
                        {rotuloDaRefeicao(m.kind)} · {hora(new Date(m.occurredAt))}
                      </p>
                      <p className={estilos.descricao}>{m.description}</p>
                      {m.note ? <p className={estilos.nota}>{m.note}</p> : null}
                    </div>
                    <button
                      type="button"
                      className={estilos.apagar}
                      onClick={() => void apagar(m)}
                      aria-label={`Apagar a refeição: ${rotuloDaRefeicao(m.kind)} às ${hora(new Date(m.occurredAt))}`}
                    >
                      <Icone nome="trash-2" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            </SurfaceCard>
          ))
        )}
      </div>

      {fotoAberta ? (
        <ImageViewer
          uri={fotoAberta}
          visivel
          descricao="Foto da refeição"
          onClose={() => setFotoAberta(null)}
        />
      ) : null}
    </div>
  );
}
