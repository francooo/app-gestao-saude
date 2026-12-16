import {
  blocosDoPeriodo,
  diarioDeSintomasEmHtml,
  PERIODOS_DO_DIARIO,
  periodoDosUltimos,
} from '@gestao/shared/lib/relatorio';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';

import { healthApi } from '@/api/health';
import { FilterChips } from '@/components/FilterChips';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { colors, fonts, spacing } from '@/theme';

const CHIPS = PERIODOS_DO_DIARIO.map((d) => ({ value: String(d), label: `${d} dias` }));

/**
 * "Baixar PDF" do diario de sintomas.
 *
 * O mesmo HTML da web (`diarioDeSintomasEmHtml`) vira PDF pelo expo-print e
 * sai pelo compartilhamento do sistema: salvar nos arquivos, mandar no
 * WhatsApp ou por e-mail para o medico.
 */
export function BaixarDiarioDeSintomas({ perfilId, nome }: { perfilId: string; nome: string }) {
  const [dias, setDias] = useState(30);
  const [gerando, setGerando] = useState(false);

  async function baixar() {
    setGerando(true);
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
      const registros = blocos.flat().filter((r) => !vistos.has(r.id) && vistos.add(r.id));
      const { uri } = await Print.printToFileAsync({
        html: diarioDeSintomasEmHtml({ nome, inicio, fim, agora, registros }),
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          UTI: 'com.adobe.pdf',
          dialogTitle: `Diário de sintomas de ${nome.split(' ')[0]}`,
        });
      } else {
        Alert.alert('Não dá para compartilhar', 'Este aparelho não oferece o compartilhamento de arquivos.');
      }
    } catch {
      Alert.alert('Não consegui gerar o PDF', 'Confira a internet e tente de novo.');
    } finally {
      setGerando(false);
    }
  }

  return (
    <SurfaceCard style={styles.cartao}>
      <Text style={styles.titulo}>Baixar o diário em PDF</Text>
      <FilterChips chips={CHIPS} selected={String(dias)} onSelect={(v) => setDias(Number(v ?? 30))} />
      <PrimaryButton
        title={gerando ? 'Preparando…' : `Baixar PDF dos últimos ${dias} dias`}
        onPress={() => void baixar()}
        loading={gerando}
        disabled={gerando}
        style={styles.botao}
      />
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  cartao: { padding: spacing.lg, marginTop: spacing.md },
  titulo: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.sectionTitle,
    marginBottom: spacing.sm,
  },
  botao: { marginTop: spacing.md },
});
