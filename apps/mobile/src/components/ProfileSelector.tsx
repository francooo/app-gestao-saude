import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { colors, fonts, radii, spacing } from '@/theme';

export type SelectableProfile = {
  id: string;
  fullName: string;
  avatarColor?: string | null;
  relationship?: string | null;
  /** Foto (data URI). Sem ela, o Avatar mostra as iniciais na cor da pessoa. */
  photo?: string | null;
};

type Props = {
  profiles: SelectableProfile[];
  /** null = todos da família. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /**
   * Titulo do painel de escolha: "Ver médicos de", "Ver remédios de".
   *
   * Obrigatorio de proposito. Com um valor padrao, uma tela nova herdaria a
   * frase de outra e ninguem perceberia; assim o TypeScript cobra.
   */
  tituloDoPainel: string;
  /**
   * Oferece a opcao "Todos da familia". Padrao `true`, para as telas que ja
   * usam este componente nao mudarem em nada.
   *
   * O diario de sintomas passa `false`: um sintoma pertence a UMA pessoa, e
   * "todos da familia" nao e um registro possivel.
   */
  permitirTodos?: boolean;
};

const TODOS = 'Todos da família';
const ESCOLHER = 'Escolha a pessoa';

export function ProfileSelector({
  profiles,
  selectedId,
  onSelect,
  tituloDoPainel,
  permitirTodos = true,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const selecionado = profiles.find((p) => p.id === selectedId) ?? null;
  // Sem a opcao de todos e sem ninguem escolhido, a barra convida a escolher
  // em vez de mentir que ha uma selecao.
  const rotulo = selecionado?.fullName ?? (permitirTodos ? TODOS : ESCOLHER);

  function escolher(id: string | null) {
    onSelect(id);
    setAberto(false);
  }

  return (
    <>
      <Pressable
        onPress={() => setAberto(true)}
        accessibilityRole="button"
        accessibilityLabel={`Filtrar por pessoa. Atual: ${rotulo}`}
        style={styles.barra}
      >
        {selecionado ? (
          <Avatar
            nome={selecionado.fullName}
            color={selecionado.avatarColor ?? undefined}
            photo={selecionado.photo}
            recyclingKey={selecionado.id}
            size={46}
            selected
          />
        ) : (
          <View style={styles.todosIcone}>
            <Feather name="users" size={20} color={colors.accentGreen} />
          </View>
        )}

        {/* Nome completo, como no mockup ("Ana Clara"): o primeiro nome so
            confundia irmaos de mesmo prenome. Nome longo encolhe ate um ponto
            e, dali em diante, corta com reticencias numa linha so. */}
        <Text style={styles.nome} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {rotulo}
        </Text>

        <Feather name="chevron-down" size={22} color={colors.sectionTitle} />
      </Pressable>

      <Modal
        visible={aberto}
        transparent
        animationType="fade"
        onRequestClose={() => setAberto(false)}
      >
        {/* Toque fora fecha: no Android o botao fisico ja faz isso, mas no
            iOS sem esta area nao haveria saida. */}
        <Pressable style={styles.fundo} onPress={() => setAberto(false)}>
          <Pressable style={styles.painel} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.painelTitulo}>{tituloDoPainel}</Text>

            <ScrollView bounces={false}>
              {permitirTodos ? (
                <Opcao
                  rotulo={TODOS}
                  ativo={selectedId === null}
                  onPress={() => escolher(null)}
                />
              ) : null}
              {profiles.map((p) => (
                <Opcao
                  key={p.id}
                  rotulo={p.fullName}
                  detalhe={p.relationship ?? undefined}
                  cor={p.avatarColor ?? undefined}
                  foto={p.photo}
                  chave={p.id}
                  ativo={p.id === selectedId}
                  onPress={() => escolher(p.id)}
                />
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function Opcao({
  rotulo,
  detalhe,
  cor,
  foto,
  chave,
  ativo,
  onPress,
}: {
  rotulo: string;
  detalhe?: string;
  cor?: string;
  foto?: string | null;
  chave?: string;
  ativo: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: ativo }}
      style={[styles.opcao, ativo && styles.opcaoAtiva]}
    >
      {rotulo === TODOS || rotulo === ESCOLHER ? (
        <View style={styles.todosIcone}>
          <Feather name="users" size={18} color={colors.accentGreen} />
        </View>
      ) : (
        <Avatar nome={rotulo} color={cor} photo={foto} recyclingKey={chave} size={40} />
      )}

      <View style={styles.opcaoTextos}>
        <Text style={styles.opcaoNome} numberOfLines={1}>
          {rotulo}
        </Text>
        {detalhe ? <Text style={styles.opcaoDetalhe}>{detalhe}</Text> : null}
      </View>

      {ativo ? <Feather name="check" size={20} color={colors.accentGreen} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    // Translucido como o SurfaceCard (o painel do modal segue solido).
    backgroundColor: colors.surfaceCard,
    borderRadius: radii.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingRight: spacing.lg,
  },
  todosIcone: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surfaceWarm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nome: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.sectionTitle,
    marginLeft: spacing.lg,
  },
  fundo: {
    flex: 1,
    backgroundColor: 'rgba(30, 38, 22, 0.45)',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  painel: {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    padding: spacing.lg,
    maxHeight: '70%',
  },
  painelTitulo: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.textSecondary,
    marginBottom: spacing.md,
    marginLeft: spacing.sm,
  },
  opcao: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radii.card - 8,
  },
  opcaoAtiva: {
    backgroundColor: colors.surfaceWarm,
  },
  opcaoTextos: {
    flex: 1,
    marginLeft: spacing.lg,
  },
  opcaoNome: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.sectionTitle,
  },
  opcaoDetalhe: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
});
