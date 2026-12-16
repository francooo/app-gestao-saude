import type { VercelRequest, VercelResponse } from '@vercel/node';
import { and, desc, eq, gte, isNotNull, lte } from 'drizzle-orm';

import { API_ERROR, mealEntryInputSchema, mealIdQuerySchema, mealQuerySchema } from '../../contracts';
import { db } from '../../db/client';
import { mealEntries, profiles } from '../../db/schema';
import type { AuthContext } from '../../lib/auth';
import { fail, json, parseBody, parseQuery } from '../../lib/http';
import { perfilDaConta, refeicaoDaConta } from '../../lib/ownership';

/**
 * O diario de refeicoes: listar, registrar e apagar.
 *
 * A LISTAGEM NAO TRAZ A FOTO, so `hasPhoto`: tres refeicoes por dia com foto
 * fariam a lista de um mes pesar megabytes. A foto vem uma por vez, em
 * `GET ?id=...&foto=1`, quando a tela vai mostra-la.
 *
 * Sem PATCH, como nos outros diarios: corrigir e apagar e registrar de novo.
 */

const JANELA_MAXIMA_MS = 31 * 24 * 60 * 60 * 1000;

export default async function refeicoes(
  req: VercelRequest,
  res: VercelResponse,
  auth: AuthContext,
): Promise<void> {
  if (req.method === 'GET') {
    if (typeof req.query.id === 'string') return foto(req, res, auth.userId);
    return listar(req, res, auth.userId);
  }
  if (req.method === 'POST') return criar(req, res, auth.userId);
  if (req.method === 'DELETE') return apagar(req, res, auth.userId);

  res.setHeader('Allow', 'GET, POST, DELETE');
  fail(res, 405, API_ERROR.METHOD_NOT_ALLOWED);
}

/** As colunas da listagem: tudo menos a foto, trocada por `hasPhoto`. */
const COLUNAS_DA_LISTA = {
  id: mealEntries.id,
  profileId: mealEntries.profileId,
  kind: mealEntries.kind,
  description: mealEntries.description,
  occurredAt: mealEntries.occurredAt,
  note: mealEntries.note,
  createdAt: mealEntries.createdAt,
  hasPhoto: isNotNull(mealEntries.photo),
};

async function listar(req: VercelRequest, res: VercelResponse, userId: string) {
  const q = parseQuery(res, mealQuerySchema, req.query);
  if (!q) return;

  const de = new Date(q.from);
  const ate = new Date(q.to);
  if (ate <= de || ate.getTime() - de.getTime() > JANELA_MAXIMA_MS) {
    return fail(res, 400, API_ERROR.VALIDATION_ERROR, { to: 'Período inválido' });
  }

  // Escopo pelo join com profiles, e so pessoas ativas: mesma regra dos sintomas.
  const filtros = [
    eq(profiles.userId, userId),
    eq(profiles.isActive, true),
    gte(mealEntries.occurredAt, de),
    lte(mealEntries.occurredAt, ate),
  ];

  if (q.profileId) {
    const perfil = await perfilDaConta(q.profileId, userId);
    if (!perfil) return json(res, 200, { meals: [] });
    filtros.push(eq(mealEntries.profileId, perfil));
  }

  const linhas = await db
    .select({
      ...COLUNAS_DA_LISTA,
      profileName: profiles.fullName,
      profileColor: profiles.avatarColor,
    })
    .from(mealEntries)
    .innerJoin(profiles, eq(profiles.id, mealEntries.profileId))
    .where(and(...filtros))
    .orderBy(desc(mealEntries.occurredAt));

  json(res, 200, { meals: linhas });
}

async function foto(req: VercelRequest, res: VercelResponse, userId: string) {
  const q = parseQuery(res, mealIdQuerySchema, req.query);
  if (!q) return;

  const atual = await refeicaoDaConta(q.id, userId);
  if (!atual) return fail(res, 404, API_ERROR.INTERNAL_ERROR);

  const [linha] = await db
    .select({ photo: mealEntries.photo })
    .from(mealEntries)
    .where(eq(mealEntries.id, q.id))
    .limit(1);

  // A foto nao muda (nao ha PATCH): o aparelho pode guardar em cache.
  res.setHeader('Cache-Control', 'private, max-age=86400');
  json(res, 200, { photo: linha?.photo ?? null });
}

async function criar(req: VercelRequest, res: VercelResponse, userId: string) {
  const body = parseBody(res, mealEntryInputSchema, req.body);
  if (!body) return;

  const perfil = await perfilDaConta(body.profileId, userId);
  if (!perfil) return fail(res, 404, API_ERROR.INTERNAL_ERROR);

  const [criado] = await db
    .insert(mealEntries)
    .values({
      profileId: perfil,
      kind: body.kind,
      description: body.description,
      photo: body.photo ?? null,
      occurredAt: new Date(body.occurredAt),
      note: body.note || null,
    })
    .returning();

  const { photo, ...resto } = criado!;
  json(res, 201, { meal: { ...resto, hasPhoto: photo != null } });
}

async function apagar(req: VercelRequest, res: VercelResponse, userId: string) {
  const q = parseQuery(res, mealIdQuerySchema, req.query);
  if (!q) return;

  const atual = await refeicaoDaConta(q.id, userId);
  if (!atual) return fail(res, 404, API_ERROR.INTERNAL_ERROR);

  // Os sintomas ligados a ela ficam, so perdem o vinculo (on delete set null).
  await db.delete(mealEntries).where(eq(mealEntries.id, q.id));
  res.status(204).end();
}
