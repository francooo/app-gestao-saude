import * as Notifications from 'expo-notifications';

import { definirEntrarComDigital, esquecerAvisosLidos } from '@/lib/prefs';
import { descartarTodosOsRascunhos } from '@/lib/rascunhoDeMedicamento';
import { cancelarTodosOsLembretes } from '@/lib/reminders';

/**
 * Apaga do APARELHO o que e da conta que esta saindo.
 *
 * Os dados de saude nao ficam no celular (vivem no estado das telas, que some
 * com a sessao). O que fica sao as notificacoes ja agendadas — "Ana: tomar
 * Amoxicilina as 08:00" — que o sistema dispara sozinho, com ou sem app aberto.
 * Sem esta limpeza, elas seguiam tocando depois do logout, inclusive com OUTRA
 * conta entrando no mesmo aparelho.
 *
 * Nunca lanca: falhar aqui nao pode impedir ninguem de sair.
 */
export async function limparDadosLocaisDaConta(): Promise<void> {
  // Rascunhos de receita/remedio em memoria: sincrono e antes de tudo, para
  // nao depender de nenhuma das limpezas abaixo terminar.
  descartarTodosOsRascunhos();

  await Promise.allSettled([
    cancelarTodosOsLembretes(),
    Notifications.dismissAllNotificationsAsync(),
    esquecerAvisosLidos(),
    // A trava pela digital e de quem usa a conta: a proxima pessoa escolhe.
    definirEntrarComDigital(false),
  ]);
}
