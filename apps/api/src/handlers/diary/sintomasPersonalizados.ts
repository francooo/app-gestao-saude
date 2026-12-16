import type { VercelRequest, VercelResponse } from '@vercel/node';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import { API_ERROR, customSymptomKindInputSchema, symptomIdQuerySchema } from '../../contracts';
import { db } from '../../db/client';
import { symptomCustomKinds } from '../../db/schema';
import type { AuthContext } from '../../lib/auth';
import { fail, json, parseBody, parseQuery } from '../../lib/http';
import { tipoPersonalizadoDaConta } from '../../lib/ownership';

/**
 * Os sintomas criados pela familia ("Dor de barriga", "Tontura").
 *
 * GET lista os ativos da conta; POST cria (nome repetido devolve o que ja
 * existe, sem erro: quem digitou "tontura" de novo queria usar o mesmo);
 * DELETE ARQUIVA: some dos botoes, e os registros antigos guardam o nome.
 */
export default async function sintomasPersonalizados(
  req: VercelRequest,
  res: VercelResponse,
  auth: AuthContext,
): Promise<void> {
  if (req.method === 'GET') return listar(res, auth.userId);
  if (req.method === 'POST') return criar(req, res, auth.userId);
  if (req.method === 'DELETE') return arquivar(req, res, auth.userId);

  res.setHeader('Allow', 'GET, POST, DELETE');
  fail(res, 405, API_ERROR.METHOD_NOT_ALLOWED);
}

async function listar(res: VercelResponse, userId: string) {
  const tipos = await db
    .select({ id: symptomCustomKinds.id, label: symptomCustomKinds.label })
    .from(symptomCustomKinds)
    .where(and(eq(symptomCustomKinds.userId, userId), isNull(symptomCustomKinds.archivedAt)))
    .orderBy(asc(symptomCustomKinds.createdAt));

  json(res, 200, { kinds: tipos });
}

async function criar(req: VercelRequest, res: VercelResponse, userId: string) {
  const body = parseBody(res, customSymptomKindInputSchema, req.body);
  if (!body) return;

  const ativo = and(eq(symptomCustomKinds.userId, userId), isNull(symptomCustomKinds.archivedAt));
  const mesmoNome = sql`lower(${symptomCustomKinds.label}) = lower(${body.label})`;

  const [existente] = await db
    .select({ id: symptomCustomKinds.id, label: symptomCustomKinds.label })
    .from(symptomCustomKinds)
    .where(and(ativo, mesmoNome))
    .limit(1);
  if (existente) return json(res, 200, { kind: existente });

  /**
   * Dois toques seguidos em "Salvar" podem correr juntos: o indice unico
   * segura o segundo, e o `onConflictDoNothing` + nova leitura devolve o que
   * o primeiro criou em vez de um 500.
   */
  const [criado] = await db
    .insert(symptomCustomKinds)
    .values({ userId, label: body.label })
    .onConflictDoNothing()
    .returning({ id: symptomCustomKinds.id, label: symptomCustomKinds.label });
  if (criado) return json(res, 201, { kind: criado });

  const [corrida] = await db
    .select({ id: symptomCustomKinds.id, label: symptomCustomKinds.label })
    .from(symptomCustomKinds)
    .where(and(ativo, mesmoNome))
    .limit(1);
  json(res, 200, { kind: corrida });
}

async function arquivar(req: VercelRequest, res: VercelResponse, userId: string) {
  const q = parseQuery(res, symptomIdQuerySchema, req.query);
  if (!q) return;

  const atual = await tipoPersonalizadoDaConta(q.id, userId);
  if (!atual) return fail(res, 404, API_ERROR.INTERNAL_ERROR);

  if (!atual.archivedAt) {
    await db
      .update(symptomCustomKinds)
      .set({ archivedAt: new Date() })
      .where(eq(symptomCustomKinds.id, q.id));
  }
  res.status(204).end();
}
