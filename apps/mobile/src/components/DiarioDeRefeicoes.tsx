import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { isSameDay } from 'date-fns';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ApiRequestError } from '@/api/client';
import { healthApi, type MealEntry, type MealKind } from '@/api/health';
import { FormField } from '@/components/FormField';
import { Icone } from '@/components/Icone';
import { ImageViewerModal } from '@/components/ImageViewerModal';
import { MiniaturaDeRefeicao } from '@/components/MiniaturaDeRefeicao';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SectionHeader } from '@/components/SectionHeader';
import { SurfaceCard } from '@/components/SurfaceCard';
import {
  formatarHora,
  horaValida,
  momentoEscolhido,
  refeicaoPelaHora,
  rotuloDaRefeicao,
  rotuloDoDia,
  TIPOS_DE_REFEICAO,
} from '@/lib/diarioDeSintomas';
import { pedirFotoDeRefeicao } from '@/lib/foto';
import {
  esquecerFotoDaRefeicao,
  fotoDaRefeicao,
  guardarFotoDaRefeicao,
} from '@/lib/fotosDeRefeicao';
import { hora } from '@/lib/posologia';
import { messageForError } from '@gestao/shared';
import { colors, fonts, radii, spacing } from '@/theme';

type Props = {
  perfilId: string;
  refeicoes: MealEntry[];
  erro: string | null;
  onRecarregar: () => void;
  onCriada: (m: MealEntry) => void;
  onApagada: (id: string) => void;
};

/**
 * O diario de refeicoes: o que a pessoa comeu, quando, com foto opcional.
 *
 * Existe para cruzar com os sintomas — a aba de sintomas sugere as refeicoes
 * das horas anteriores ("Comeu algo antes?"). A lista e o formulario vivem
 * aqui; quem guarda o estado das refeicoes e a tela, que tambem precisa dele.
 */
export function DiarioDeRefeicoes({
  perfilId,
  refeicoes,
  erro,
  onRecarregar,
  onCriada,
  onApagada,
}: Props) {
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
    const novo = formatarHora(v);
    setHorario(novo);
    setSalvoAs(null);
    // Enquanto a pessoa nao escolheu o tipo, ele acompanha a hora digitada.
    if (!tipoEscolhido && horaValida(novo)) {
      setTipo(refeicaoPelaHora(momentoEscolhido(dia, novo, new Date())));
    }
  }

  async function pegarFoto(origem: 'camera' | 'galeria') {
    const dataUri = await pedirFotoDeRefeicao(origem);
    if (dataUri) {
      setFoto(dataUri);
      setSalvoAs(null);
    }
  }

  async function salvar() {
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
      if (foto) guardarFotoDaRefeicao(criada.id, foto);
      onCriada(criada);
      setDescricao('');
      setFoto(null);
      setNota('');
      setDia('hoje');
      const agoraDepois = new Date();
      setHorario(hora(agoraDepois));
      setTipo(refeicaoPelaHora(agoraDepois));
      setTipoEscolhido(false);
      setSalvoAs(hora(quando));
    } catch (e) {
      Alert.alert(
        'Não consegui salvar',
        messageForError(e instanceof ApiRequestError ? e.code : undefined),
      );
    } finally {
      setSalvando(false);
    }
  }

  async function abrirFoto(m: MealEntry) {
    const uri = await fotoDaRefeicao(m.id);
    if (uri) setFotoAberta(uri);
    else Alert.alert('Não consegui abrir a foto', 'Confira a conexão e tente de novo.');
  }

  function opcoes(m: MealEntry) {
    const titulo = `${rotuloDaRefeicao(m.kind)} · ${hora(new Date(m.occurredAt))}`;
    Alert.alert(titulo, m.description, [
      ...(m.hasPhoto ? [{ text: 'Ver foto', onPress: () => void abrirFoto(m) }] : []),
      {
        text: 'Apagar',
        style: 'destructive' as const,
        onPress: () => confirmarApagar(m),
      },
      { text: 'Fechar', style: 'cancel' as const },
    ]);
  }

  function confirmarApagar(m: MealEntry) {
    Alert.alert(
      'Apagar esta refeição?',
      'Os sintomas ligados a ela continuam, só perdem o vínculo.',
      [
        { text: 'Fechar', style: 'cancel' },
        {
          text: 'Apagar',
          style: 'destructive',
          onPress: async () => {
            try {
              await healthApi.deleteMeal(m.id);
              esquecerFotoDaRefeicao(m.id);
              onApagada(m.id);
            } catch (e) {
              Alert.alert(
                'Não consegui apagar',
                messageForError(e instanceof ApiRequestError ? e.code : undefined),
              );
            }
          },
        },
      ],
    );
  }

  // Agrupadas por dia, mais recente primeiro (a lista ja vem em ordem).
  const grupos: { dia: string; itens: MealEntry[] }[] = [];
  for (const m of refeicoes) {
    const d = new Date(m.occurredAt);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && isSameDay(new Date(ultimo.itens[0]!.occurredAt), d)) ultimo.itens.push(m);
    else grupos.push({ dia: rotuloDoDia(d, agora), itens: [m] });
  }

  return (
    <>
      <SurfaceCard style={styles.bloco}>
        <Text style={styles.blocoTitulo} accessibilityRole="header">
          O que foi comido?
        </Text>

        <View style={styles.grade} accessibilityRole="radiogroup" accessibilityLabel="Refeição">
          {TIPOS_DE_REFEICAO.map((t) => {
            const ativo = t.chave === tipo;
            return (
              <Pressable
                key={t.chave}
                onPress={() => {
                  setTipo(t.chave);
                  setTipoEscolhido(true);
                  setSalvoAs(null);
                }}
                accessibilityRole="radio"
                accessibilityLabel={t.rotulo}
                accessibilityState={{ checked: ativo }}
                style={styles.item}
              >
                <View style={[styles.circulo, ativo && styles.circuloAtivo]}>
                  <Icone
                    nome={t.icone}
                    size={22}
                    color={ativo ? colors.onAccent : colors.pillTabletIcon}
                  />
                </View>
                <Text
                  style={[styles.itemRotulo, ativo && styles.itemRotuloAtivo]}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  {t.rotulo}
                </Text>
              </Pressable>
            );
          })}
        </View>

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
          editable={!salvando}
        />

        <Text style={styles.rotulo}>Foto (opcional)</Text>
        {foto ? (
          <View style={styles.fotoLinha}>
            <Image source={{ uri: foto }} style={styles.fotoPrevia} contentFit="cover" />
            <Pressable
              onPress={() => setFoto(null)}
              accessibilityRole="button"
              accessibilityLabel="Tirar a foto"
              hitSlop={12}
              style={styles.tirarFoto}
            >
              <Feather name="x" size={16} color={colors.sectionTitle} />
              <Text style={styles.tirarFotoTexto}>Tirar a foto</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.pilulas}>
            <Pressable
              onPress={() => void pegarFoto('camera')}
              accessibilityRole="button"
              style={styles.pilula}
            >
              <View style={styles.pilulaComIcone}>
                <Feather name="camera" size={16} color={colors.textPrimary} />
                <Text style={styles.pilulaTexto}>Câmera</Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => void pegarFoto('galeria')}
              accessibilityRole="button"
              style={styles.pilula}
            >
              <View style={styles.pilulaComIcone}>
                <Feather name="image" size={16} color={colors.textPrimary} />
                <Text style={styles.pilulaTexto}>Galeria</Text>
              </View>
            </Pressable>
          </View>
        )}

        <Text style={styles.rotulo}>Quando</Text>
        <View style={styles.quandoLinha}>
          <View style={styles.pilulas} accessibilityRole="radiogroup" accessibilityLabel="Dia">
            {(['hoje', 'ontem'] as const).map((d) => (
              <Pressable
                key={d}
                onPress={() => {
                  setDia(d);
                  setSalvoAs(null);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: dia === d }}
                style={[styles.pilula, dia === d && styles.pilulaAtiva]}
              >
                <Text style={[styles.pilulaTexto, dia === d && styles.pilulaTextoAtivo]}>
                  {d === 'hoje' ? 'Hoje' : 'Ontem'}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={[styles.pilulaHorario, !!erroDoHorario && styles.pilulaErro]}>
            <Feather name="clock" size={18} color={colors.sectionTitle} />
            <TextInput
              value={horario}
              onChangeText={mudarHorario}
              placeholder="12:30"
              placeholderTextColor={colors.textPlaceholder}
              keyboardType="number-pad"
              maxLength={5}
              editable={!salvando}
              accessibilityLabel="Horário da refeição"
              style={styles.inputHorario}
            />
          </View>
        </View>
        {erroDoHorario ? (
          <Text style={styles.erroHorario} accessibilityLiveRegion="polite">
            {erroDoHorario}
          </Text>
        ) : null}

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
          editable={!salvando}
        />

        <PrimaryButton
          title="Salvar refeição"
          tom="terracota"
          onPress={() => void salvar()}
          loading={salvando}
          disabled={!podeSalvar}
        />
        {descricao.trim() === '' ? (
          <Text style={styles.apoio}>Conte o que foi comido para salvar.</Text>
        ) : null}
        {salvoAs ? (
          <Text style={styles.salvo} accessibilityLiveRegion="polite">
            Refeição salva às {salvoAs}.
          </Text>
        ) : null}
      </SurfaceCard>

      <View style={styles.secao}>
        <SectionHeader title="Refeições recentes" />
      </View>

      {erro ? (
        <SurfaceCard style={styles.cartaoCentral}>
          <Text style={styles.ajuda}>Não consegui carregar as refeições agora.</Text>
          <Pressable onPress={onRecarregar} accessibilityRole="button" hitSlop={12}>
            <Text style={styles.link}>Tentar de novo</Text>
          </Pressable>
        </SurfaceCard>
      ) : refeicoes.length === 0 ? (
        <Text style={styles.vazio}>As refeições anotadas aparecem aqui.</Text>
      ) : (
        grupos.map((g) => (
          <SurfaceCard key={g.dia} style={styles.bloco}>
            <Text style={styles.diaTitulo}>{g.dia}</Text>
            {g.itens.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => opcoes(m)}
                accessibilityRole="button"
                accessibilityLabel={`${rotuloDaRefeicao(m.kind)} às ${hora(new Date(m.occurredAt))}: ${m.description}`}
                accessibilityHint="Toque para ver a foto ou apagar."
                style={({ pressed }) => [styles.refeicao, pressed && styles.pressionado]}
              >
                <MiniaturaDeRefeicao id={m.id} kind={m.kind} hasPhoto={m.hasPhoto} />
                <View style={styles.refeicaoTextos}>
                  <Text style={styles.refeicaoTitulo}>
                    {rotuloDaRefeicao(m.kind)} · {hora(new Date(m.occurredAt))}
                  </Text>
                  <Text style={styles.refeicaoDescricao} numberOfLines={2}>
                    {m.description}
                  </Text>
                  {m.note ? (
                    <Text style={styles.refeicaoNota} numberOfLines={1}>
                      {m.note}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </SurfaceCard>
        ))
      )}

      <ImageViewerModal
        uri={fotoAberta}
        visivel={!!fotoAberta}
        descricao="Foto da refeição"
        onClose={() => setFotoAberta(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  secao: { marginTop: spacing.xxl },
  bloco: { padding: spacing.lg, marginTop: spacing.lg },
  blocoTitulo: {
    fontFamily: fonts.bold,
    fontSize: 19,
    color: colors.sectionTitle,
    marginBottom: spacing.lg,
  },
  grade: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md, marginBottom: spacing.lg },
  item: { width: '33.33%', alignItems: 'center', paddingVertical: spacing.sm },
  circulo: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.pillTablet,
  },
  circuloAtivo: { backgroundColor: colors.chipActive },
  itemRotulo: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  itemRotuloAtivo: { fontFamily: fonts.extrabold, color: colors.sectionTitle },
  rotulo: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.sectionTitle,
    marginBottom: spacing.sm,
  },
  pilulas: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  pilula: {
    backgroundColor: colors.onAccent,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(57, 67, 44, 0.12)',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  pilulaComIcone: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pilulaAtiva: { backgroundColor: colors.accentGreen, borderColor: colors.accentGreen },
  pilulaTexto: { fontFamily: fonts.semibold, fontSize: 15, color: colors.textPrimary },
  pilulaTextoAtivo: { color: colors.onAccent },
  quandoLinha: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing.sm },
  pilulaHorario: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.onAccent,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(57, 67, 44, 0.12)',
    paddingHorizontal: spacing.md,
    minHeight: 48,
    minWidth: 120,
  },
  pilulaErro: { borderColor: colors.textError },
  inputHorario: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.textPrimary,
    paddingVertical: spacing.sm,
  },
  erroHorario: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textError,
    marginBottom: spacing.md,
  },
  fotoLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    marginBottom: spacing.lg,
  },
  fotoPrevia: { width: 96, height: 96, borderRadius: radii.card - 8 },
  tirarFoto: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  tirarFotoTexto: { fontFamily: fonts.semibold, fontSize: 14, color: colors.sectionTitle },
  apoio: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  salvo: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.accentGreen,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  diaTitulo: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.sectionTitle,
    marginBottom: spacing.sm,
  },
  refeicao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  refeicaoTextos: { flex: 1 },
  refeicaoTitulo: { fontFamily: fonts.bold, fontSize: 15, color: colors.sectionTitle },
  refeicaoDescricao: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 1,
  },
  refeicaoNota: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textPlaceholder,
    marginTop: 2,
  },
  pressionado: { opacity: 0.85 },
  cartaoCentral: { alignItems: 'center', padding: spacing.xl, marginTop: spacing.lg },
  ajuda: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  link: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.accentGreen,
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
  },
  vazio: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
    paddingVertical: spacing.md,
  },
});
