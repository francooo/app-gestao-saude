import { Feather } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { AberturaPorNotificacao } from '@/components/AberturaPorNotificacao';
import { Icone, ICONES } from '@/components/Icone';
import { TravaBiometrica } from '@/components/TravaBiometrica';
import { AvisosProvider } from '@/lib/avisosContext';
import { colors, fonts, radii } from '@/theme';

/**
 * Area autenticada. O guard tambem cobre a expiracao da sessao: quando o
 * refresh token e rejeitado, o AuthContext zera o usuario e o redirect dispara.
 */
export default function AppLayout() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  if (!user) return <Redirect href="/login" />;

  /**
   * O provider fica DEPOIS do guard de sessao: ele busca dados da conta, e
   * montar isso antes de haver sessao dispararia quatro requisicoes com 401.
   */
  return (
    // A trava pela digital cobre tudo da area logada (ver TravaBiometrica).
    <TravaBiometrica>
    <AvisosProvider>
    <AberturaPorNotificacao />
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accentGreen,
        tabBarInactiveTintColor: colors.textSecondary,
        /**
         * A margem inferior precisa somar a area do sistema.
         *
         * Antes eu usava um valor fixo (12 no Android), e a barra flutuante
         * ficava POR CIMA dos botoes de voltar/home/recentes — atrapalhando
         * tanto a navegacao do app quanto a do celular. insets.bottom e a
         * altura real reservada pelo sistema, que varia entre aparelhos com
         * botoes e aparelhos com gestos.
         */
        tabBarStyle: [styles.barra, { bottom: insets.bottom + 12 }],
        // A aba ativa ganha peso, alem da cor: no pacote final o rotulo ativo
        // e verde E mais pesado.
        tabBarLabel: ({ focused, color, children }) => (
          <Text style={[styles.rotulo, focused && styles.rotuloAtivo, { color }]}>{children}</Text>
        ),
        tabBarItemStyle: styles.item,
        // Retangulo claro atras do icone da aba ativa, como na referencia.
        tabBarActiveBackgroundColor: colors.tabActive,
        sceneStyle: { backgroundColor: colors.homeBackgroundTop },
      }}
    >
      <Tabs.Screen
        name="inicio"
        options={{
          title: 'Início',
          tabBarIcon: ({ color, size }) => <Feather name="home" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="remedios"
        options={{
          title: 'Remédios',
          // A pilula vem do MaterialCommunityIcons (ver Icone.tsx): o Feather
          // nao tem capsula, e o pacote final de telas desenha a pilula.
          tabBarIcon: ({ color, size }) => <Icone nome={ICONES.pilula} size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="medicos"
        options={{
          title: 'Médicos',
          tabBarIcon: ({ color, size }) => <Feather name="map-pin" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="assistente"
        options={{
          title: 'Assistente',
          tabBarIcon: ({ color, size }) => (
            <Feather name="message-square" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="ajustes"
        options={{
          title: 'Ajustes',
          // Sliders HORIZONTAIS, como no pacote final. O "sliders" do Feather e
          // vertical.
          tabBarIcon: ({ color, size }) => <Icone nome={ICONES.ajustes} size={size} color={color} />,
        }}
      />

      {/*
        Formularios: ficam dentro de (app) para herdar o guard de sessao, mas
        href: null os tira da barra. A barra tambem some na tela, porque abas
        embaixo de um formulario longo dividem a atencao e convidam a sair no
        meio do preenchimento.

        O DETALHE DO MEDICAMENTO SAIU DESTA LISTA. Ele virou uma pilha dentro
        da propria aba Remedios (ver remedios/_layout.tsx), que e a unica forma
        de a barra aparecer com "Remedios" aceso, como o mockup pede. Aqui,
        como rota irma, nenhuma aba acenderia.
      */}
      <Tabs.Screen
        name="medico/[id]"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="consulta/nova"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="mapa"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="medicamento/form/[id]"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      {/* Revisao do cadastro em lote da receita: tambem e formulario, mesma
          regra dos de cima — esconde a barra e o voltar devolve a origem. */}
      <Tabs.Screen
        name="medicamento/receita"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="membro/[id]"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      {/*
        Notificacoes ESCONDE a barra, e isso diverge do mockup, que a desenha
        com "Inicio" aceso. E impossivel: uma rota irma com href: null em foco
        nao acende aba nenhuma, e a barra apareceria apagada parecendo defeito.
        Virar pilha dentro de uma aba tambem nao serve — a tela e alcancavel de
        SEIS telas, em quatro abas: "Inicio aceso" seria mentira para quem
        chegou de Remedios. Escondida, o voltar devolve sempre a origem.
      */}
      <Tabs.Screen
        name="notificacoes"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      {/*
        Sintomas ESCONDE a barra pelo mesmo motivo dos formularios acima: e um
        formulario, e a regra ja esta escrita ali. O mockup acende "Assistente",
        o que e arbitrario — a tela nao tem relacao com ele, e uma aba acesa
        com a seta indo para o Inicio seria a mentira que o layout de Remedios
        descreve.
      */}
      <Tabs.Screen
        name="sintomas"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      {/* Medicoes: formulario com grafico, mesma regra do diario (sem barra). */}
      <Tabs.Screen
        name="medicoes"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      {/* Relatorio para o medico: formulario curto, mesma regra (sem barra). */}
      <Tabs.Screen
        name="relatorio"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="conta/acesso"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="conta/familia"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="conta/privacidade"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="conta/whatsapp"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="conta/acompanhante"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="conta/assinatura"
        options={{ href: null, tabBarStyle: { display: 'none' } }}
      />
    </Tabs>
    </AvisosProvider>
    </TravaBiometrica>
  );
}

const styles = StyleSheet.create({
  barra: {
    backgroundColor: colors.surface,
    borderTopWidth: 0,
    // Barra flutuante, como no mockup, em vez de colada na borda da tela.
    position: 'absolute',
    left: 12,
    right: 12,
    height: 68,
    borderRadius: radii.card,
    paddingTop: 8,
    paddingBottom: 8,
    shadowColor: '#2C3520',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 8,
  },
  rotulo: {
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  rotuloAtivo: { fontFamily: fonts.extrabold },
  item: {
    paddingVertical: 4,
    marginHorizontal: 4,
    marginVertical: 6,
    borderRadius: 18,
  },
});
