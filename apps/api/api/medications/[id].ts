import type { VercelRequest, VercelResponse } from '@vercel/node';
import { and, asc, desc, eq, sql } from 'drizzle-orm';

import {
  API_ERROR,
  compraDeEstoqueSchema,
  doseInputSchema,
  historicoQuerySchema,
  medicationPatchSchema,
} from '../../src/contracts';
import { db } from '../../src/db/client';
import {
  medicationAttachments,
  medicationDoses,
  medicationPhotoReads,
  medicationStockEntries,
  medicationTimes,
  medications,
  professionals,
  profiles,
} from '../../src/db/schema';
import { requireAuth } from '../../src/lib/auth';
import { avisarDoseTomada } from '../../src/lib/avisos-whatsapp';
import { fail, json, parseBody, parseQuery, withErrorHandling } from '../../src/lib/http';
import { estoquesDe } from '../../src/lib/estoque';
import { historicoDoRemedio } from '../../src/lib/historico';
import { doseDaConta, medicamentoDaConta } from '../../src/lib/ownership';
import { validarPosologia } from '../../src/lib/posologia';
import { horaCurta, serializarDose, serializarMedicamento } from '../../src/lib/serialize';

/** Quantas doses do historico a tela de detalhe mostra. */
const HISTORICO = 30;

/**
 * Um medicamento e suas doses.
 *
 * O POST aqui registra uma DOSE deste medicamento, e nao outro medicamento:
 * POST numa colecao cria um item, POST num item acrescenta algo a ele. Isso
 * existe por escolha, nao por preguica — o plano Hobby da Vercel aceita 12
 * funcoes e um deploy que estoura falha EM SILENCIO (o build passa, nada sobe).
 * Um arquivo api/doses.ts separado nao compraria nada: o medicationId viria no
 * corpo e o handler faria exatamente a mesma checagem de dono.
 */
export default withErrorHandling(async (req: VercelRequest, res: VercelResponse) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const id = typeof req.query.id === 'string' ? req.query.id : null;
  if (!id) return fail(res, 404, API_ERROR.INTERNAL_ERROR);

  // Passa pelo join com profiles: remedio de outra conta responde 404.
  const atual = await medicamentoDaConta(id, auth.userId);
  if (!atual) return fail(res, 404, API_ERROR.INTERNAL_ERROR);

  // `?recurso=estoque` e o sub-recurso das COMPRAS deste remedio. Mesmo
  // raciocinio da dose: e algo que se acrescenta ao item, e uma funcao nova
  // nao cabe nas 12 da Vercel.
  const estoque = req.query.recurso === 'estoque';

  // `?recurso=historico`: contagem e paginas do historico de doses, somando os
  // outros tratamentos da mesma pessoa com o mesmo remedio (lib/historico.ts).
  if (req.method === 'GET' && req.query.recurso === 'historico') {
    const q = parseQuery(res, historicoQuerySchema, req.query);
    if (!q) return;
    return json(res, 200, await historicoDoRemedio({ profileId: atual.profileId, nome: atual.name, ...q }));
  }
  if (req.method === 'GET') return detalhar(res, id);
  if (req.method === 'POST' && estoque) return registrarCompra(req, res, id);
  if (req.method === 'POST') return registrarDose(req, res, atual, auth.userId);
  if (req.method === 'PATCH') return atualizar(req, res, atual, auth.userId);

  if (req.method === 'DELETE') {
    // O mesmo verbo serve duas coisas: sem doseId apaga o remedio, com doseId
    // desfaz uma dose. E a unica sobrecarga do desenho, e cabe em tres linhas.
    if (estoque) {
      const entrada = typeof req.query.entrada === 'string' ? req.query.entrada : null;
      return entrada ? removerCompra(res, entrada, id) : fail(res, 404, API_ERROR.INTERNAL_ERROR);
    }
    const doseId = typeof req.query.doseId === 'string' ? req.query.doseId : null;
    return doseId ? desfazerDose(res, doseId, id, auth.userId) : remover(res, id);
  }

  res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
  return fail(res, 405, API_ERROR.METHOD_NOT_ALLOWED);
});

/**
 * Monta o medicamento com horarios e historico, no formato da listagem.
 *
 * OS JOINS NAO SAO ENFEITE. Sem eles esta funcao devolvia so as colunas de
 * `medications`, e a tela de detalhe quebrava em tres lugares de uma vez:
 * o circulo colorido da pessoa virava "?", a linha "Receitado por" nunca
 * aparecia, e — o pior — como `atualizar()` tambem devolve daqui, encerrar um
 * tratamento trocava o avatar correto por "?" na frente do usuario.
 *
 * O leftJoin em professionals e obrigatorio: com innerJoin, todo remedio sem
 * prescritor sumiria da resposta.
 */
async function montar(id: string) {
  const [linha] = await db
    .select({
      medicamento: medications,
      profileName: profiles.fullName,
      profileColor: profiles.avatarColor,
      prescriberName: professionals.name,
      /**
       * De que foto a IA leu este remedio ('caixa' | 'receita'), quando ele
       * nasceu de uma leitura. O site usa para a legenda "Foto identificada
       * pela IA". Campo novo e opcional: o aplicativo atual o ignora.
       */
      photoReadKind: medicationPhotoReads.kind,
    })
    .from(medications)
    .innerJoin(profiles, eq(profiles.id, medications.profileId))
    .leftJoin(professionals, eq(professionals.id, medications.prescriberId))
    .leftJoin(medicationPhotoReads, eq(medicationPhotoReads.id, medications.photoReadId))
    .where(eq(medications.id, id))
    .limit(1);

  if (!linha) return null;

  const [estoque, compras] = await Promise.all([
    estoquesDe([{ id, doseAmount: linha.medicamento.doseAmount }]),
    db
      .select()
      .from(medicationStockEntries)
      .where(eq(medicationStockEntries.medicationId, id))
      .orderBy(desc(medicationStockEntries.purchasedAt)),
  ]);

  const [horarios, doses, anexos] = await Promise.all([
    db
      .select()
      .from(medicationTimes)
      .where(eq(medicationTimes.medicationId, id))
      .orderBy(asc(medicationTimes.timeOfDay)),
    db
      .select()
      .from(medicationDoses)
      .where(eq(medicationDoses.medicationId, id))
      .orderBy(desc(medicationDoses.takenAt))
      .limit(HISTORICO),
    /**
     * A receita sai numa consulta PROPRIA, e e por isso que ela mora em outra
     * tabela: aqui, quem pede o detalhe quer ver a receita. Na listagem e no
     * ownership, que fazem select da linha inteira de medications, ela nao
     * pode vir junto — seriam centenas de KB por remedio a cada abertura da
     * tela inicial, sem ninguem pedir.
     *
     * Sao DUAS fotos possiveis por remedio, a receita e a caixa, separadas
     * pela coluna `kind`. Uma consulta so traz as duas.
     */
    /**
     * SEM `.limit(1)`, e isso e load-bearing: agora ha ate DUAS linhas por
     * remedio (receita e caixa). Com o limite, o detalhe traria uma das duas
     * ao acaso e a poria no campo errado — exatamente o defeito que o indice
     * unico existe para impedir, reintroduzido do lado da leitura.
     */
    db
      .select({ kind: medicationAttachments.kind, photo: medicationAttachments.photo })
      .from(medicationAttachments)
      .where(eq(medicationAttachments.medicationId, id)),
  ]);

  return {
    ...serializarMedicamento(linha.medicamento),
    profileName: linha.profileName,
    profileColor: linha.profileColor,
    prescriberName: linha.prescriberName,
    photoReadKind: linha.photoReadKind ?? null,
    prescriptionPhoto: anexos.find((a) => a.kind === 'receita')?.photo ?? null,
    packagePhoto: anexos.find((a) => a.kind === 'caixa')?.photo ?? null,
    times: horarios.map((h) => horaCurta(h.timeOfDay)),
    doses: doses.map(serializarDose),
    lastDoseAt: doses.find((d) => d.status === 'tomada')?.takenAt ?? null,
    stock: estoque.get(id) ?? null,
    stockEntries: compras.map((c) => ({
      id: c.id,
      units: c.units,
      expiresOn: c.expiresOn,
      place: c.place,
      purchasedAt: c.purchasedAt.toISOString(),
    })),
  };
}

/** Registra uma compra (entrada de estoque) e devolve o remedio atualizado. */
async function registrarCompra(req: VercelRequest, res: VercelResponse, id: string) {
  const body = parseBody(res, compraDeEstoqueSchema, req.body);
  if (!body) return;

  await db.insert(medicationStockEntries).values({
    medicationId: id,
    units: body.units,
    expiresOn: body.expiresOn ?? null,
    place: body.place?.trim() || null,
    ...(body.purchasedAt ? { purchasedAt: new Date(body.purchasedAt) } : {}),
  });

  const medication = await montar(id);
  return json(res, 201, { medication });
}

/** Desfaz uma compra lancada errada. Compra de outro remedio responde 404. */
async function removerCompra(res: VercelResponse, entradaId: string, id: string) {
  const apagadas = await db
    .delete(medicationStockEntries)
    .where(and(eq(medicationStockEntries.id, entradaId), eq(medicationStockEntries.medicationId, id)))
    .returning({ id: medicationStockEntries.id });
  if (apagadas.length === 0) return fail(res, 404, API_ERROR.INTERNAL_ERROR);

  const medication = await montar(id);
  return json(res, 200, { medication });
}

async function detalhar(res: VercelResponse, id: string) {
  const medication = await montar(id);
  if (!medication) return fail(res, 404, API_ERROR.INTERNAL_ERROR);
  return json(res, 200, { medication });
}

async function atualizar(
  req: VercelRequest,
  res: VercelResponse,
  atual: typeof medications.$inferSelect,
  userId: string,
) {
  const body = parseBody(res, medicationPatchSchema, req.body);
  if (!body) return;

  if (body.prescriberId) {
    const [prof] = await db
      .select({ id: professionals.id })
      .from(professionals)
      .where(and(eq(professionals.id, body.prescriberId), eq(professionals.userId, userId)))
      .limit(1);

    if (!prof) return fail(res, 404, API_ERROR.INTERNAL_ERROR);
  }

  // Trocar a pessoa: so para alguem ATIVO desta mesma conta. Uma pessoa
  // removida da familia nao recebe remedio, e um id de outra conta e 404,
  // como nos outros donos.
  const novaPessoa =
    body.profileId !== undefined && body.profileId !== atual.profileId ? body.profileId : null;
  if (novaPessoa) {
    const [perfil] = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(eq(profiles.id, novaPessoa), eq(profiles.userId, userId), eq(profiles.isActive, true)))
      .limit(1);
    if (!perfil) return fail(res, 404, API_ERROR.INTERNAL_ERROR);
  }

  // Os horarios atuais sao necessarios para validar um PATCH que muda o tipo
  // de agendamento sem reenviar os horarios.
  const horariosAtuais = await db
    .select()
    .from(medicationTimes)
    .where(eq(medicationTimes.medicationId, atual.id));

  // A regra so pode ser avaliada sobre o resultado da mesclagem: quem manda so
  // { name } nao deveria ser obrigado a reenviar o intervalo.
  const erros = validarPosologia({
    scheduleType: body.scheduleType ?? atual.scheduleType,
    intervalHours: body.intervalHours !== undefined ? body.intervalHours : atual.intervalHours,
    times: body.times ?? horariosAtuais.map((h) => horaCurta(h.timeOfDay)),
    startsAt: body.startsAt !== undefined ? body.startsAt : atual.startsAt,
    endsAt: body.endsAt !== undefined ? body.endsAt : atual.endsAt,
    dayInterval: body.dayInterval !== undefined ? body.dayInterval : atual.dayInterval,
    weekdays: body.weekdays !== undefined ? body.weekdays : atual.weekdays,
    totalDoses: body.totalDoses !== undefined ? body.totalDoses : atual.totalDoses,
  });
  if (erros) return fail(res, 400, API_ERROR.VALIDATION_ERROR, erros);

  // updatedAt e manual: nao ha trigger no banco.
  const mudancas: Partial<typeof medications.$inferInsert> = { updatedAt: new Date() };

  if (body.name !== undefined) mudancas.name = body.name;
  if (body.strength !== undefined) mudancas.strength = body.strength;
  if (body.form !== undefined) mudancas.form = body.form;
  if (body.doseAmount !== undefined) {
    mudancas.doseAmount = body.doseAmount == null ? null : String(body.doseAmount);
  }
  if (body.doseUnit !== undefined) mudancas.doseUnit = body.doseUnit;
  if (body.packageAmount !== undefined) mudancas.packageAmount = body.packageAmount;
  if (body.scheduleType !== undefined) mudancas.scheduleType = body.scheduleType;
  if (body.intervalHours !== undefined) mudancas.intervalHours = body.intervalHours;
  if (body.dayInterval !== undefined) mudancas.dayInterval = body.dayInterval;
  if (body.weekdays !== undefined) mudancas.weekdays = body.weekdays;
  if (body.totalDoses !== undefined) mudancas.totalDoses = body.totalDoses;
  if (body.startsAt !== undefined) mudancas.startsAt = body.startsAt ? new Date(body.startsAt) : null;
  if (body.endsAt !== undefined) mudancas.endsAt = body.endsAt ? new Date(body.endsAt) : null;
  if (body.instructions !== undefined) mudancas.instructions = body.instructions;
  if (body.prescriberId !== undefined) mudancas.prescriberId = body.prescriberId;
  if (body.isActive !== undefined) mudancas.isActive = body.isActive;

  if (novaPessoa) mudancas.profileId = novaPessoa;

  await db.transaction(async (tx) => {
    await tx.update(medications).set(mudancas).where(eq(medications.id, atual.id));

    /**
     * MOVER DE PESSOA leva as doses junto, na mesma transacao.
     *
     * medication_doses guarda a pessoa em copia (profile_id, com indice para o
     * historico por pessoa). Mudar so o remedio deixaria as doses ja marcadas
     * na pessoa antiga — o historico dela mostraria remedio que nao e dela, e o
     * da nova comecaria vazio. O caso de uso e corrigir um cadastro feito na
     * pessoa errada, entao o historico inteiro e de quem passa a ser o dono.
     *
     * Estoque, horarios e fotos sao do REMEDIO, nao da pessoa: vao junto sem
     * mexer. O rastro de leitura de foto (medication_photo_reads) NAO muda: e
     * auditoria de para quem a foto foi lida.
     */
    if (novaPessoa) {
      await tx
        .update(medicationDoses)
        .set({ profileId: novaPessoa })
        .where(eq(medicationDoses.medicationId, atual.id));
    }

    /**
     * Tres estados por foto, e a diferenca entre os dois primeiros e o ponto
     * todo: ausente nao mexe, null remove, string substitui. E o mesmo padrao
     * dos outros campos deste PATCH e da foto do medico.
     *
     * Um caminho UNICO de escrita para as duas especies, com o `kind`
     * obrigatorio por parametro. Duplicar o bloco seria duplicar tambem a
     * chance de esquecer o predicado do delete — ver `gravarAnexo`.
     */
    await gravarAnexo(tx, atual.id, 'receita', body.prescriptionPhoto);
    await gravarAnexo(tx, atual.id, 'caixa', body.packagePhoto);

    // `times` tem semantica de substituicao total.
    if (body.times !== undefined) {
      await tx.delete(medicationTimes).where(eq(medicationTimes.medicationId, atual.id));
      if (body.times.length > 0) {
        await tx
          .insert(medicationTimes)
          .values(body.times.map((t) => ({ medicationId: atual.id, timeOfDay: `${t}:00` })));
      }
    }
  });

  return json(res, 200, { medication: await montar(atual.id) });
}

/**
 * Grava, troca ou remove UMA das fotos de um medicamento.
 *
 * O `kind` e obrigatorio e nao tem valor padrao de proposito: este e o unico
 * caminho de escrita da tabela, e um default aqui deixaria um chamador
 * distraido gravar caixa por cima de receita.
 *
 * A LINHA QUE CARREGA O RECURSO INTEIRO e o `eq(kind)` do delete. Sem ele,
 * remover a foto da caixinha APAGA A RECEITA JUNTO — e nada no typecheck
 * pega, porque os tipos sao identicos. O sintoma chegaria ao usuario como
 * "sumiu minha receita", dias depois, sem ninguem ligar uma coisa a outra.
 *
 * O `onConflictDoUpdate` mira AS DUAS COLUNAS, que e o indice unico novo. O
 * indice nao e parcial, entao nao precisa de `targetWhere` — diferente do
 * caso das doses mais abaixo, que precisa repetir o predicado sob pena de
 * 42P10.
 */
async function gravarAnexo(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  medicationId: string,
  kind: 'receita' | 'caixa',
  foto: string | null | undefined,
) {
  if (foto === undefined) return;

  if (foto === null) {
    await tx
      .delete(medicationAttachments)
      .where(
        and(
          eq(medicationAttachments.medicationId, medicationId),
          eq(medicationAttachments.kind, kind),
        ),
      );
    return;
  }

  await tx
    .insert(medicationAttachments)
    .values({ medicationId, kind, photo: foto })
    .onConflictDoUpdate({
      target: [medicationAttachments.medicationId, medicationAttachments.kind],
      set: { photo: foto, createdAt: new Date() },
    });
}

async function remover(res: VercelResponse, id: string) {
  // A cascata leva horarios e TODO o historico de doses junto. Por isso a tela
  // oferece "Encerrar tratamento" (isActive: false) como acao primaria, e
  // deixa isto atras de uma segunda confirmacao que diz a consequencia.
  await db.delete(medications).where(eq(medications.id, id));
  res.status(204).end();
}

async function registrarDose(
  req: VercelRequest,
  res: VercelResponse,
  medicamento: typeof medications.$inferSelect,
  userId: string,
) {
  const body = parseBody(res, doseInputSchema, req.body);
  if (!body) return;

  const valores = {
    medicationId: medicamento.id,
    // O perfil sai do MEDICAMENTO, nunca do corpo: aceitar do cliente deixaria
    // registrar dose no perfil alheio.
    profileId: medicamento.profileId,
    scheduledFor: body.scheduledFor ? new Date(body.scheduledFor) : null,
    takenAt: body.takenAt ? new Date(body.takenAt) : new Date(),
    status: body.status,
    amount: body.amount == null ? medicamento.doseAmount : String(body.amount),
    notes: body.notes ?? null,
    recordedBy: userId,
  };

  // Sem horario agendado ('as_needed'), cada registro e uma dose real: duas
  // dipironas no mesmo dia sao duas doses, nao duplicata.
  if (!valores.scheduledFor) {
    const [criada] = await db.insert(medicationDoses).values(valores).returning();
    if (criada!.status === 'tomada') await avisarSemSegurar(medicamento.id, criada!.takenAt!);
    return json(res, 201, { dose: serializarDose(criada!) });
  }

  // Com horario, o indice unico parcial medication_doses_slot_unique_idx torna
  // isto idempotente de verdade — e nao por checar antes, que perderia a
  // corrida entre dois cuidadores marcando a mesma dose ao mesmo tempo.
  const [dose] = await db
    .insert(medicationDoses)
    .values(valores)
    .onConflictDoUpdate({
      target: [medicationDoses.medicationId, medicationDoses.scheduledFor],
      // O indice e PARCIAL, e o ON CONFLICT precisa repetir o mesmo predicado
      // — senao o Postgres nao casa o indice e devolve 42P10 ("no unique or
      // exclusion constraint matching the ON CONFLICT specification"), que
      // chega na tela como 500.
      targetWhere: sql`${medicationDoses.scheduledFor} IS NOT NULL`,
      set: {
        takenAt: valores.takenAt,
        status: valores.status,
        amount: valores.amount,
        notes: valores.notes,
        recordedBy: valores.recordedBy,
      },
    })
    .returning();

  if (dose!.status === 'tomada') await avisarSemSegurar(medicamento.id, dose!.takenAt!);
  return json(res, 200, { dose: serializarDose(dose!) });
}

/**
 * "Fulana tomou" para os acompanhantes, com prazo de 4 s e engolindo erro.
 *
 * Roda ANTES da resposta, e nao depois: numa funcao serverless, o que sobra
 * apos o res.end() pode ser congelado no meio. A dose ja esta gravada aqui —
 * nenhuma falha do WhatsApp pode virar erro na tela de quem marcou.
 */
async function avisarSemSegurar(medicationId: string, takenAt: Date) {
  try {
    await Promise.race([
      avisarDoseTomada(medicationId, takenAt),
      new Promise((resolver) => setTimeout(resolver, 4000)),
    ]);
  } catch (e) {
    console.error('aviso de dose tomada falhou', e instanceof Error ? e.message : e);
  }
}

async function desfazerDose(
  res: VercelResponse,
  doseId: string,
  medicationId: string,
  userId: string,
) {
  const dose = await doseDaConta(doseId, userId);
  // Conferir o vinculo evita apagar a dose de outro remedio da mesma conta por
  // um id trocado na URL.
  if (!dose || dose.medicationId !== medicationId) {
    return fail(res, 404, API_ERROR.INTERNAL_ERROR);
  }

  await db.delete(medicationDoses).where(eq(medicationDoses.id, doseId));
  res.status(204).end();
}
