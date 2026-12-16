import { healthApi } from '@/api/health';

/**
 * As fotos das refeicoes, buscadas uma por vez e guardadas na memoria.
 *
 * A listagem de refeicoes NAO traz as fotos (so `hasPhoto`), para a lista de
 * um mes nao pesar megabytes. Cada miniatura pede a sua aqui; a mesma foto
 * aparece na lista de refeicoes, no "Comeu algo antes?" e no visualizador, e
 * o Map faz a rede ser chamada so uma vez por foto enquanto o app estiver
 * aberto. A foto nao muda (nao ha edicao de refeicao), entao nao ha o que
 * invalidar alem de apagar.
 */
const cache = new Map<string, Promise<string | null>>();

export function fotoDaRefeicao(id: string): Promise<string | null> {
  let pendente = cache.get(id);
  if (!pendente) {
    pendente = healthApi.getMealPhoto(id).catch(() => {
      // Falha de rede nao fica guardada: a proxima tentativa busca de novo.
      cache.delete(id);
      return null;
    });
    cache.set(id, pendente);
  }
  return pendente;
}

/** A foto que acabou de ser enviada ja esta no aparelho: entra no cache sem ida a rede. */
export function guardarFotoDaRefeicao(id: string, dataUri: string): void {
  cache.set(id, Promise.resolve(dataUri));
}

export function esquecerFotoDaRefeicao(id: string): void {
  cache.delete(id);
}
