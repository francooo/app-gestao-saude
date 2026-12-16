import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icone } from '@/components/Icone';
import { TIPOS_DE_REFEICAO } from '@/lib/diarioDeSintomas';
import { fotoDaRefeicao } from '@/lib/fotosDeRefeicao';
import { colors } from '@/theme';

type Props = {
  id: string;
  kind: string;
  hasPhoto: boolean;
  size?: number;
};

/**
 * A foto da refeicao em miniatura, ou o icone do tipo quando nao ha foto (ou
 * enquanto ela carrega). A foto vem sob demanda: ver lib/fotosDeRefeicao.
 */
export function MiniaturaDeRefeicao({ id, kind, hasPhoto, size = 52 }: Props) {
  const [uri, setUri] = useState<string | null>(null);

  useEffect(() => {
    setUri(null);
    if (!hasPhoto) return;
    let vivo = true;
    void fotoDaRefeicao(id).then((foto) => {
      if (vivo) setUri(foto);
    });
    return () => {
      vivo = false;
    };
  }, [id, hasPhoto]);

  const caixa = { width: size, height: size, borderRadius: size / 4 };
  const icone = TIPOS_DE_REFEICAO.find((t) => t.chave === kind)?.icone ?? 'mci:silverware-fork-knife';

  if (uri) {
    return (
      <Image
        source={{ uri }}
        recyclingKey={id}
        contentFit="cover"
        style={[styles.base, caixa]}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View style={[styles.base, styles.semFoto, caixa]}>
      <Icone nome={icone} size={Math.round(size * 0.45)} color={colors.pillTabletIcon} />
    </View>
  );
}

const styles = StyleSheet.create({
  base: { overflow: 'hidden' },
  semFoto: {
    backgroundColor: colors.pillTablet,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
