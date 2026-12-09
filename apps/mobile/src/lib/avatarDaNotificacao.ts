import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import type { Profile } from '@/api/health';
import { initialsFor, pickAvatarColor } from '@/theme';

/**
 * O avatar do membro da familia nas notificacoes (Android).
 *
 * A notificacao e LOCAL e o alarme pode tocar dias depois, com o app fechado.
 * Por isso a foto vai para um arquivo no armazenamento do app, e a notificacao
 * leva so o CAMINHO no `data`. Quem le e desenha e o nativo do
 * expo-notifications, com o patch em patches/expo-notifications@*.patch
 * (avatarDaPessoa em ExpoNotificationBuilder.kt).
 *
 * Quem nao tem foto vai com as iniciais e a cor do avatar — o mesmo desenho do
 * componente Avatar do app.
 *
 * Fica em Paths.document, e nao no cache: o sistema pode limpar o cache antes
 * de o alarme tocar.
 */

export type DadosDoAvatar = {
  avatarArquivo?: string;
  avatarIniciais: string;
  avatarCor: string;
};

const PASTA = 'avatares';

function pasta(): Directory {
  return new Directory(Paths.document, PASTA);
}

/** Resumo barato do conteudo da foto, para so regravar quando ela mudar. */
function resumo(texto: string): string {
  let h = 5381;
  for (let i = 0; i < texto.length; i += 1) h = ((h << 5) + h + texto.charCodeAt(i)) | 0;
  return `${texto.length}-${(h >>> 0).toString(16)}`;
}

function base64DaFoto(photo: string | null | undefined): string | null {
  if (!photo) return null;
  const m = photo.match(/^data:image\/(?:jpeg|jpg|png);base64,(.+)$/);
  return m ? m[1]! : null;
}

/** Arquivos ja gravados nesta sessao, por pessoa. */
const gravados = new Map<string, string>();
/** Cor do avatar de cada pessoa, para as iniciais de quem nao tem foto. */
const cores = new Map<string, string>();

/**
 * Grava (ou atualiza) a foto de cada pessoa num arquivo e apaga as de quem
 * saiu da familia. Barato quando nada mudou: compara o resumo guardado ao lado.
 *
 * Nunca lanca: sem avatar a notificacao continua saindo, com as iniciais.
 */
export function prepararAvatares(perfis: Profile[]): void {
  if (Platform.OS !== 'android') return;
  try {
    const dir = pasta();
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });

    const comFoto = new Set<string>();
    for (const p of perfis) {
      cores.set(p.id, p.avatarColor || pickAvatarColor(p.fullName));
      const b64 = base64DaFoto(p.photo);
      if (!b64) continue;
      comFoto.add(p.id);
      const foto = new File(dir, `${p.id}.jpg`);
      const marca = new File(dir, `${p.id}.resumo`);
      const atual = resumo(b64);
      const anterior = marca.exists ? marca.textSync() : null;
      if (!foto.exists || anterior !== atual) {
        foto.write(b64, { encoding: 'base64' });
        marca.write(atual);
      }
      gravados.set(p.id, foto.uri);
    }

    // Quem saiu da familia (ou tirou a foto) nao deixa arquivo para tras.
    for (const item of dir.list()) {
      const id = item.name.replace(/\.(jpg|resumo)$/, '');
      if (!comFoto.has(id)) {
        item.delete();
        gravados.delete(id);
      }
    }
  } catch (e) {
    console.warn('[avatarDaNotificacao] nao consegui preparar as fotos', e);
  }
}

/**
 * O que vai no `data` da notificacao para o nativo desenhar o avatar.
 * Sem foto gravada, so as iniciais e a cor.
 */
export function dadosDoAvatar(p: {
  profileId?: string | null;
  nome?: string | null;
  cor?: string | null;
}): DadosDoAvatar | Record<string, never> {
  if (Platform.OS !== 'android' || !p.nome) return {};
  const arquivo = p.profileId ? gravados.get(p.profileId) : undefined;
  return {
    ...(arquivo ? { avatarArquivo: arquivo } : {}),
    avatarIniciais: initialsFor(p.nome),
    avatarCor: p.cor || (p.profileId ? cores.get(p.profileId) : undefined) || pickAvatarColor(p.nome),
  };
}
