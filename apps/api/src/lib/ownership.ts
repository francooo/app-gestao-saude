import { and, eq } from 'drizzle-orm';

import { db } from '../db/client';
import {
  appointments,
  healthMeasurements,
  mealEntries,
  medicationDoses,
  medications,
  profiles,
  symptomCustomKinds,
  symptomEntries,
} from '../db/schema';

/**
 * Verificacoes de dono para o dominio de saude.
 *
 * A sutileza que estas funcoes existem para resolver: `appointments` aponta
 * para `profiles`, e nao para `users`. Filtrar apenas pelo id da consulta
 * deixaria alguem ler, editar ou criar consulta no perfil de outra conta —
 * o vinculo com o dono so aparece depois do join.
 *
 * Todas retornam null quando nao pertence a conta, e o handler responde 404.
 * Nunca 403: um 403 ja confirmaria que o registro existe.
 */

/** Confirma que o perfil e da conta. */
export async function perfilDaConta(profileId: string, userId: string): Promise<string | null> {
  const [perfil] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(profiles.id, profileId), eq(profiles.userId, userId)))
    .limit(1);

  return perfil?.id ?? null;
}

/** Confirma que a consulta pertence a um perfil da conta. */
export async function consultaDaConta(appointmentId: string, userId: string) {
  const [linha] = await db
    .select({ consulta: appointments })
    .from(appointments)
    .innerJoin(profiles, eq(profiles.id, appointments.profileId))
    .where(and(eq(appointments.id, appointmentId), eq(profiles.userId, userId)))
    .limit(1);

  return linha?.consulta ?? null;
}

/** Confirma que a medicao pertence a um perfil da conta. Devolve kind e pessoa. */
export async function medicaoDaConta(measurementId: string, userId: string) {
  const [linha] = await db
    .select({ id: healthMeasurements.id, kind: healthMeasurements.kind, profileId: healthMeasurements.profileId })
    .from(healthMeasurements)
    .innerJoin(profiles, eq(profiles.id, healthMeasurements.profileId))
    .where(and(eq(healthMeasurements.id, measurementId), eq(profiles.userId, userId)))
    .limit(1);

  return linha ?? null;
}

/** Confirma que o registro de sintoma pertence a um perfil da conta. */
export async function sintomaDaConta(symptomId: string, userId: string) {
  const [linha] = await db
    .select({ id: symptomEntries.id })
    .from(symptomEntries)
    .innerJoin(profiles, eq(profiles.id, symptomEntries.profileId))
    .where(and(eq(symptomEntries.id, symptomId), eq(profiles.userId, userId)))
    .limit(1);

  return linha?.id ?? null;
}

/** Confirma que a refeicao pertence a um perfil da conta. Devolve pessoa e instante. */
export async function refeicaoDaConta(mealId: string, userId: string) {
  const [linha] = await db
    .select({
      id: mealEntries.id,
      profileId: mealEntries.profileId,
      occurredAt: mealEntries.occurredAt,
    })
    .from(mealEntries)
    .innerJoin(profiles, eq(profiles.id, mealEntries.profileId))
    .where(and(eq(mealEntries.id, mealId), eq(profiles.userId, userId)))
    .limit(1);

  return linha ?? null;
}

/**
 * Confirma que o sintoma personalizado e da conta. Devolve tambem os
 * arquivados: um registro antigo continua apontando para eles.
 */
export async function tipoPersonalizadoDaConta(kindId: string, userId: string) {
  const [linha] = await db
    .select()
    .from(symptomCustomKinds)
    .where(and(eq(symptomCustomKinds.id, kindId), eq(symptomCustomKinds.userId, userId)))
    .limit(1);

  return linha ?? null;
}

/** Confirma que o medicamento pertence a um perfil da conta. */
export async function medicamentoDaConta(medicationId: string, userId: string) {
  const [linha] = await db
    .select({ medicamento: medications })
    .from(medications)
    .innerJoin(profiles, eq(profiles.id, medications.profileId))
    .where(and(eq(medications.id, medicationId), eq(profiles.userId, userId)))
    .limit(1);

  return linha?.medicamento ?? null;
}

/**
 * Confirma que a dose pertence a um perfil da conta.
 *
 * O join e direto com profiles, sem passar por medications: a coluna
 * profile_id de medication_doses e desnormalizada justamente para isso.
 */
export async function doseDaConta(doseId: string, userId: string) {
  const [linha] = await db
    .select({ dose: medicationDoses })
    .from(medicationDoses)
    .innerJoin(profiles, eq(profiles.id, medicationDoses.profileId))
    .where(and(eq(medicationDoses.id, doseId), eq(profiles.userId, userId)))
    .limit(1);

  return linha?.dose ?? null;
}
