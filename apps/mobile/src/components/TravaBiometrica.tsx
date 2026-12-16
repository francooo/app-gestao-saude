import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { Icone } from '@/components/Icone';
import { PrimaryButton } from '@/components/PrimaryButton';
import { pedirDigital } from '@/lib/biometria';
import { entrarComDigitalLigado } from '@/lib/prefs';
import { colors, fonts, spacing } from '@/theme';

/** Fora do app por mais que isto, a digital e pedida de novo. */
const MINUTOS_FORA = 5;

type Estado = 'verificando' | 'travado' | 'livre';

/**
 * "Entrar com a digital": cobre o app com uma tela de trava ate a biometria
 * ser aceita. Fica dentro da area autenticada, depois do guard de login.
 *
 * O conteudo continua MONTADO por baixo da trava (ela e uma camada por cima):
 * travar ao voltar do fundo nao pode jogar fora a tela em que a pessoa estava
 * nem o que ela tinha digitado.
 *
 * Quando trava:
 *  - ao abrir o app, se a opcao estiver ligada em Ajustes;
 *  - ao voltar depois de MINUTOS_FORA ou mais em segundo plano.
 * So o 'background' conta como sair: o proprio pedido de digital deixa o app
 * 'inactive' por um instante, e contar isso travaria de novo em seguida.
 */
export function TravaBiometrica({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  const [estado, setEstado] = useState<Estado>('verificando');
  const [pedindo, setPedindo] = useState(false);
  const saiuEm = useRef<number | null>(null);

  const pedir = useCallback(async () => {
    setPedindo(true);
    const ok = await pedirDigital('Entrar no Gestão Saúde');
    setPedindo(false);
    if (ok) setEstado('livre');
  }, []);

  // Ao abrir: trava so se a opcao estiver ligada.
  useEffect(() => {
    let vivo = true;
    void entrarComDigitalLigado().then((ligado) => {
      if (!vivo) return;
      if (ligado) {
        setEstado('travado');
        void pedir();
      } else {
        setEstado('livre');
      }
    });
    return () => {
      vivo = false;
    };
  }, [pedir]);

  useEffect(() => {
    const assinatura = AppState.addEventListener('change', (proximo) => {
      if (proximo === 'background') {
        saiuEm.current = Date.now();
        return;
      }
      if (proximo !== 'active' || saiuEm.current == null) return;
      const fora = Date.now() - saiuEm.current;
      saiuEm.current = null;
      if (fora < MINUTOS_FORA * 60 * 1000) return;
      // A opcao pode ter mudado em Ajustes desde a abertura: le de novo.
      void entrarComDigitalLigado().then((ligado) => {
        if (!ligado) return;
        setEstado('travado');
        void pedir();
      });
    });
    return () => assinatura.remove();
  }, [pedir]);

  return (
    <View style={styles.tela}>
      {children}
      {estado !== 'livre' ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.trava,
            { paddingTop: insets.top + spacing.xxl, paddingBottom: insets.bottom + spacing.xl },
          ]}
          accessibilityViewIsModal
        >
          {estado === 'travado' ? (
            <>
              <Image
                source={require('../../assets/images/icon.png')}
                style={styles.logo}
                contentFit="cover"
                accessibilityIgnoresInvertColors
              />
              <Text style={styles.titulo} accessibilityRole="header">
                Gestão Saúde
              </Text>
              <Text style={styles.texto}>Use a digital para entrar.</Text>

              <View style={styles.acoes}>
                <PrimaryButton
                  title="Entrar com a digital"
                  onPress={() => void pedir()}
                  loading={pedindo}
                  disabled={pedindo}
                />
                <View style={styles.dica}>
                  <Icone nome="mci:fingerprint" size={18} color={colors.textSecondary} />
                  <Text style={styles.dicaTexto}>
                    Se a digital falhar, o celular oferece o PIN ou o padrão.
                  </Text>
                </View>
                <Pressable
                  onPress={() => void signOut()}
                  accessibilityRole="button"
                  hitSlop={12}
                  style={styles.senha}
                >
                  <Text style={styles.senhaTexto}>Entrar com a senha</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1 },
  trava: {
    backgroundColor: colors.homeBackgroundTop,
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    zIndex: 100,
    elevation: 100,
  },
  logo: { width: 120, height: 120, borderRadius: 60, marginTop: spacing.xxl },
  titulo: {
    fontFamily: fonts.extrabold,
    fontSize: 26,
    color: colors.sectionTitle,
    marginTop: spacing.lg,
  },
  texto: {
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.textSecondary,
    marginTop: spacing.sm,
  },
  acoes: { alignSelf: 'stretch', marginTop: 'auto', gap: spacing.md },
  dica: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  dicaTexto: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
  senha: { alignItems: 'center', paddingVertical: spacing.sm },
  senhaTexto: { fontFamily: fonts.semibold, fontSize: 15, color: colors.accentGreen },
});
