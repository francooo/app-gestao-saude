import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';

/**
 * A digital (ou o rosto) do aparelho, para "Entrar com a digital".
 *
 * A biometria e do SISTEMA: o app nunca ve a digital, so recebe "aceitou" ou
 * "nao aceitou". Se a digital falhar, o proprio sistema oferece o PIN, o padrao
 * ou a senha do celular (disableDeviceFallback: false).
 */

export type Disponibilidade = { ok: true } | { ok: false; motivo: string };

export async function biometriaDisponivel(): Promise<Disponibilidade> {
  if (Platform.OS === 'web') return { ok: false, motivo: 'Disponível só no celular' };
  try {
    if (!(await LocalAuthentication.hasHardwareAsync())) {
      return { ok: false, motivo: 'Este aparelho não tem leitor de digital' };
    }
    if (!(await LocalAuthentication.isEnrolledAsync())) {
      return { ok: false, motivo: 'Cadastre uma digital nos ajustes do celular' };
    }
    return { ok: true };
  } catch {
    return { ok: false, motivo: 'Não consegui verificar a digital deste aparelho' };
  }
}

/** Pede a digital. true = aceitou; false = cancelou ou falhou. Nunca lanca. */
export async function pedirDigital(mensagem: string): Promise<boolean> {
  try {
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: mensagem,
      cancelLabel: 'Cancelar',
      disableDeviceFallback: false,
    });
    return r.success;
  } catch {
    return false;
  }
}
