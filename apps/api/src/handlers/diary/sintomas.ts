import type { VercelRequest, VercelResponse } from '@vercel/node';
import { and, desc, eq, gte, isNotNull, lte, ne } from 'drizzle-orm';

import {
  API_ERROR,
  symptomEntryInputSchema,
  symptomIdQuerySchema,
  symptomQuerySchema,
} from '../../contracts';
import { db } from '../../db/client';
import { mealEntries, profiles, symptomCustomKinds, symptomEntries } from '../../db/schema';
import type { AuthContext } from '../../lib/auth';
import { fail, json, parseBody, parseQuery } from '../../lib/http';
import {
  perfilDaConta,
  refeicaoDaConta,
  sintomaDaConta,
  tipoPersonalizadoDaConta,
} from '../../lib/ownership';
import { serializarSintoma } from '../../lib/serialize';

/**
 * O diario de sintomas: listar, registrar e apagar.
 *
 * Nao ha PATCH de proposito — corrigir um registro e apaga-lo e anotar de
 * novo. Ver o comentario da tabela sobre a ausencia de `updatedAt`.
 */

/** Teto da janela, o mesmo numero da listagem de doses. */
const JANELA_MAXIMA_MS = 31 * 24 * 60 * 60 * 1000;

export default async function sintomas(
  req: VercelRequest,
  res: VercelResponse,
  auth: AuthContext,
): Promise<void> {
  if (req.method === 'GET') return listar(req, res, auth.userId);
  if (req.method === 'POST') return criar(req, res, auth.userId);
  if (req.method === 'DELETE') return apagar(req, res, auth.userId);

  res.setHeader('Allow', 'GET, POST, DELETE');
  fail(res, 405, API_ERROR.METHOD_NOT_ALLOWED);
}

async function listar(req: VercelRequest, res: VercelResponse, userId: string) {
  const q = parseQuery(res, symptomQuerySchema, req.query);
  if (!q) return;

  const de = new Date(q.from);
  const ate = new Date(q.to);
  if (ate <= de || ate.getTime() - de.getTime() > JANELA_MAXIMA_MS) {
    return fail(res, 400, API_ERROR.VALIDATION_ERROR, { to: 'Período inválido' });
  }

  /**
   * O escopo e o JOIN, nunca uma coluna `userId` nesta tabela — o vinculo com
   * a conta so aparece depois de passar por profiles.
   *
   * O `isActive` entra pelo motivo ja escrito na listagem de consultas e de
   * remedios: sem ele, remover alguem da familia deixaria o diario dessa
   * pessoa continuar aparecendo, com nome e cor vindos deste mesmo join — e a
   * tela provaria que a remocao nao aconteceu.
   */
  const filtros = [
    eq(profiles.userId, userId),
    eq(profiles.isActive, true),
    gte(symptomEntries.occurredAt, de),
    lte(symptomEntries.occurredAt, ate),
  ];

  if (q.profileId) {
    const perfil = await perfilDaConta(q.profileId, userId);
    // Perfil de outra conta devolve LISTA VAZIA, e nao erro: um erro
    // distinguiria "id inexistente" de "id de outra pessoa".
    if (!perfil) return json(res, 200, { symptoms: [] });
    filtros.push(eq(symptomEntries.profileId, perfil));
  }

  // O app 0.4.0 so conhece os seis tipos fixos: um 'personalizado' quebraria
  // a validacao da tela inteira. So quem manda versao=2 recebe esses.
  if (q.versao !== '2') filtros.push(ne(symptomEntries.kind, 'personalizado'));

  const linhas = await db
    .select({
      registro: symptomEntries,
      profileName: profiles.fullName,
      profileColor: profiles.avatarColor,
      customKindLabel: symptomCustomKinds.label,
      mealId: mealEntries.id,
      mealKind: mealEntries.kind,
      mealDescription: mealEntries.description,
      mealOccurredAt: mealEntries.occurredAt,
      mealHasPhoto: isNotNull(mealEntries.photo),
    })
    .from(symptomEntries)
    .innerJoin(profiles, eq(profiles.id, symptomEntries.profileId))
    .leftJoin(symptomCustomKinds, eq(symptomCustomKinds.id, symptomEntries.customKindId))
    .leftJoin(mealEntries, eq(mealEntries.id, symptomEntries.mealEntryId))
    .where(and(...filtros))
    .orderBy(desc(symptomEntries.occurredAt));

  json(res, 200, {
    symptoms: linhas.map((l) => ({
      ...serializarSintoma(l.registro),
      profileName: l.profileName,
      profileColor: l.profileColor,
      customKindLabel: l.customKindLabel,
      meal: l.mealId
        ? {
            id: l.mealId,
            kind: l.mealKind,
            description: l.mealDescription,
            occurredAt: l.mealOccurredAt,
            hasPhoto: l.mealHasPhoto,
          }
        : null,
    })),
  });
}

async function criar(req: VercelRequest, res: VercelResponse, userId: string) {
  const body = parseBody(res, symptomEntryInputSchema, req.body);
  if (!body) return;

  // Sem isto, bastaria mandar o profileId de outra conta para escrever no
  // diario alheio. 404 e nunca 403: um 403 ja confirmaria que o perfil existe.
  const perfil = await perfilDaConta(body.profileId, userId);
  if (!perfil) return fail(res, 404, API_ERROR.INTERNAL_ERROR);

  const ocorreu = new Date(body.occurredAt);

  let tipo: { id: string; label: string } | null = null;
  if (body.customKindId) {
    const encontrado = await tipoPersonalizadoDaConta(body.customKindId, userId);
    if (!encontrado) return fail(res, 404, API_ERROR.INTERNAL_ERROR);
    if (encontrado.archivedAt) {
      return fail(res, 400, API_ERROR.VALIDATION_ERROR, {
        customKindId: 'Este sintoma foi removido da lista',
      });
    }
    tipo = { id: encontrado.id, label: encontrado.label };
  }

  /**
   * A refeicao suspeita precisa ser da MESMA pessoa e ANTERIOR ao sintoma:
   * o almoco do filho nao explica a dor de barriga da mae, e o que foi comido
   * depois nao causou o que veio antes.
   */
  let refeicao: Awaited<ReturnType<typeof refeicaoDaConta>> = null;
  if (body.mealEntryId) {
    refeicao = await refeicaoDaConta(body.mealEntryId, userId);
    if (!refeicao) return fail(res, 404, API_ERROR.INTERNAL_ERROR);
    if (refeicao.profileId !== perfil) {
      return fail(res, 400, API_ERROR.VALIDATION_ERROR, {
        mealEntryId: 'A refeição é de outra pessoa',
      });
    }
    if (refeicao.occurredAt > ocorreu) {
      return fail(res, 400, API_ERROR.VALIDATION_ERROR, {
        mealEntryId: 'A refeição é depois do sintoma',
      });
    }
  }

  const [criado] = await db
    .insert(symptomEntries)
    .values({
      profileId: perfil,
      kind: body.kind,
      intensity: body.intensity,
      // numeric exige string na escrita, como o peso em profiles.
      temperatureC: body.temperatureC == null ? null : String(body.temperatureC),
      occurredAt: ocorreu,
      note: body.note ?? null,
      customKindId: tipo?.id ?? null,
      mealEntryId: refeicao?.id ?? null,
    })
    .returning();

  let meal = null;
  if (refeicao) {
    const [r] = await db
      .select({
        id: mealEntries.id,
        kind: mealEntries.kind,
        description: mealEntries.description,
        occurredAt: mealEntries.occurredAt,
        hasPhoto: isNotNull(mealEntries.photo),
      })
      .from(mealEntries)
      .where(eq(mealEntries.id, refeicao.id))
      .limit(1);
    meal = r ?? null;
  }

  json(res, 201, {
    symptom: { ...serializarSintoma(criado!), customKindLabel: tipo?.label ?? null, meal },
  });
}

async function apagar(req: VercelRequest, res: VercelResponse, userId: string) {
  const q = parseQuery(res, symptomIdQuerySchema, req.query);
  if (!q) return;

  const atual = await sintomaDaConta(q.id, userId);
  if (!atual) return fail(res, 404, API_ERROR.INTERNAL_ERROR);

  await db.delete(symptomEntries).where(eq(symptomEntries.id, q.id));
  res.status(204).end();
}
