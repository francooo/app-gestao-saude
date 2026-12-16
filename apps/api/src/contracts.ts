import { z } from 'zod';

/**
 * Contratos da API.
 *
 * DUPLICADO DE PROPOSITO a partir de packages/shared/src/auth.ts.
 *
 * O app mobile importa de @gestao/shared; esta copia existe para apps/api nao
 * depender do workspace pnpm. Funcoes da Vercel com dependencia "workspace:*"
 * exigem "Include files outside of the root directory" e um install que
 * atravessa o monorepo — um ponto de falha remoto e chato de depurar logo no
 * primeiro deploy.
 *
 * ATENCAO ao escopo dessa duplicacao: so o bloco de AUTENTICACAO tem copia em
 * packages/shared/src/auth.ts. Profissionais, consultas e medicamentos existem
 * so aqui — o espelho deles no aplicativo e apps/mobile/src/api/health.ts, que
 * valida RESPOSTA, nao entrada. Crescer a metade de baixo deste arquivo nao
 * aumenta duplicacao nenhuma.
 *
 * Por isso a regra antiga ("promova ao passar de 200 linhas") foi revista: a
 * promocao continua valendo a pena, mas como commit ISOLADO, cujo diff inteiro
 * seja o limite de modulo e cujo criterio de aceite seja "deploy verde, zero
 * mudanca de comportamento". Junto de outra coisa, um deploy quebrado nao diz
 * qual das duas causou.
 */

export const emailSchema = z
  .email({ message: 'Informe um e-mail valido' })
  .trim()
  .toLowerCase()
  .max(254, { message: 'E-mail muito longo' });

export const passwordSchema = z
  .string()
  .min(8, { message: 'A senha deve ter ao menos 8 caracteres' })
  .max(72, { message: 'A senha deve ter no maximo 72 caracteres' });

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { message: 'Informe sua senha' }).max(72),
});

export const refreshRequestSchema = z.object({
  refreshToken: z.string().min(1),
});

export const forgotPasswordRequestSchema = z.object({
  email: emailSchema,
});

export const resetPasswordRequestSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
});

export const API_ERROR = {
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  /**
   * A senha atual informada nao confere, numa acao de quem JA esta logado.
   *
   * 403 e nao 401, e isso e load-bearing: o cliente faz retry automatico com
   * rotacao de refresh em qualquer 401 de requisicao autenticada (ver
   * client.ts). Um 401 aqui faria o aplicativo REENVIAR a senha errada
   * sozinho, gastando dois scrypt, contando duas tentativas no limite e
   * queimando uma rotacao de token a toa.
   *
   * Tambem nao reusa INVALID_CREDENTIALS: a mensagem daquele fala em "e-mail
   * ou senha", e estas telas nao tem campo de e-mail.
   */
  WRONG_PASSWORD: 'WRONG_PASSWORD',
  EMAIL_ALREADY_REGISTERED: 'EMAIL_ALREADY_REGISTERED',
  INVALID_REFRESH_TOKEN: 'INVALID_REFRESH_TOKEN',
  INVALID_RESET_TOKEN: 'INVALID_RESET_TOKEN',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  TOO_MANY_ATTEMPTS: 'TOO_MANY_ATTEMPTS',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  /**
   * Teto diario de perguntas ao assistente.
   *
   * Nao reusa TOO_MANY_ATTEMPTS: a mensagem daquele fala em "aguarde alguns
   * minutos", o que mentiria sobre um limite que so vira no dia seguinte.
   */
  ASSISTANT_LIMIT_REACHED: 'ASSISTANT_LIMIT_REACHED',
  /**
   * O laco do assistente estourou o prazo antes de qualquer texto.
   *
   * Separado do INTERNAL_ERROR porque a acao do usuario e outra: aqui vale
   * perguntar de forma mais especifica, nao tentar de novo igual.
   */
  ASSISTANT_TIMEOUT: 'ASSISTANT_TIMEOUT',
  /**
   * O provedor de IA recusou por excesso de uso no minuto.
   *
   * Separado porque a espera e de SEGUNDOS, nao do dia: mandar a pessoa
   * "tentar amanha" seria mentira.
   */
  ASSISTANT_BUSY: 'ASSISTANT_BUSY',
  /**
   * A leitura de foto exige o aceite da versao corrente da politica.
   *
   * SO ESTA ROTA BLOQUEIA. Em todo o resto o servidor RELATA a versao velha e
   * deixa passar (ver handlers/me/perfil.ts), porque 403 nas outras rotas
   * derrubaria todo aplicativo instalado que nao conhece a tela de reaceite.
   * Aqui bloquear e seguro porque a rota E NOVA — nenhum bundle publicado a
   * chama, entao nenhum 403 pode quebrar um caminho que funcionava. E e
   * necessario porque esta e a unica rota cuja finalidade e mandar um
   * documento de saude para fora do pais: o consentimento e a base legal, nao
   * formalidade.
   */
  POLICY_REACCEPT_REQUIRED: 'POLICY_REACCEPT_REQUIRED',
  /**
   * Os quatro erros da leitura de foto NAO reusam os ASSISTANT_*.
   *
   * Pelo mesmo motivo que ASSISTANT_LIMIT_REACHED nao reusou
   * TOO_MANY_ATTEMPTS: aquelas mensagens dizem "o assistente", e quem
   * fotografou uma caixa de remedio sem nunca ter aberto o assistente leria
   * uma frase sobre um recurso que nao usou.
   */
  PHOTO_READ_LIMIT_REACHED: 'PHOTO_READ_LIMIT_REACHED',
  PHOTO_READ_BUSY: 'PHOTO_READ_BUSY',
  PHOTO_READ_TIMEOUT: 'PHOTO_READ_TIMEOUT',
  PHOTO_READ_FAILED: 'PHOTO_READ_FAILED',
  /** "Descreva como tomar": a IA interpreta o texto da posologia. */
  POSOLOGY_BUSY: 'POSOLOGY_BUSY',
  POSOLOGY_FAILED: 'POSOLOGY_FAILED',
  /** A IA nao leu numeros no visor do aparelho. Espelha packages/shared. */
  MEASUREMENT_READ_FAILED: 'MEASUREMENT_READ_FAILED',
  /** Resumo do relatorio para o medico, escrito pela IA. Espelha packages/shared. */
  REPORT_SUMMARY_BUSY: 'REPORT_SUMMARY_BUSY',
  REPORT_SUMMARY_FAILED: 'REPORT_SUMMARY_FAILED',
  /**
   * Recurso de IA sem assinatura (nem teste) vigente. 403 e nao 402: o
   * cliente nao trata 402, e 401 dispararia o refresh automatico (ver
   * WRONG_PASSWORD). Espelha packages/shared.
   */
  SUBSCRIPTION_REQUIRED: 'SUBSCRIPTION_REQUIRED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ApiErrorCode = (typeof API_ERROR)[keyof typeof API_ERROR];

// ---------------------------------------------------------------------------
// Cadastro — espelha packages/shared/src/auth.ts
// ---------------------------------------------------------------------------

/**
 * Versao da politica de privacidade aceita no cadastro. Gravada junto do
 * consentimento: a LGPD exige saber a QUAL texto a pessoa consentiu.
 * Ao mudar o texto da politica, suba esta versao nos TRES lugares: este
 * arquivo, packages/shared/src/auth.ts e a linha `Versao` do
 * public/privacidade.html. O comentario dizia DOIS e estava incompleto —
 * quem seguisse ao pe da letra deixaria o packages/shared para tras, e todo
 * cadastro novo ja nasceria pedindo reaceite.
 */
export const POLICY_VERSION = '2026-11-16.1';

export const fullNameSchema = z
  .string()
  .trim()
  .min(3, { message: 'Informe seu nome completo' })
  .max(120, { message: 'Nome muito longo' })
  .refine((v) => v.includes(' '), { message: 'Informe nome e sobrenome' });

export const registerRequestSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    password: passwordSchema,
    passwordConfirmation: z.string(),
    // literal(true) e nao boolean: um payload sem o campo, ou com false,
    // e recusado antes de chegar ao banco. O aceite tem que ser ativo.
    acceptedPolicy: z.literal(true, {
      message: 'E necessario aceitar a politica de privacidade',
    }),
  })
  .refine((data) => data.password === data.passwordConfirmation, {
    message: 'As senhas nao sao iguais',
    path: ['passwordConfirmation'],
  });

// ---------------------------------------------------------------------------
// Profissionais de saude ("meus medicos")
//
// Escopados por conta. A nota e SUA, privada: nao existe agregacao entre
// contas, entao nao ha como virar avaliacao publica por acidente.
// ---------------------------------------------------------------------------

export const modalityValues = ['presencial', 'teleconsulta'] as const;

export const professionalInputSchema = z.object({
  name: z.string().trim().min(2, { message: 'Informe o nome' }).max(120),
  specialty: z.string().trim().max(80).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().max(254).optional().nullable(),
  clinicName: z.string().trim().max(120).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  defaultModality: z.enum(modalityValues).optional().nullable(),
  myRating: z.number().int().min(1).max(5).optional().nullable(),
  ratingNote: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  /** O coracao da tela de Medicos. */
  isFavorite: z.boolean().optional(),
  /**
   * Foto como data URI JPEG. So JPEG porque o unico produtor e o
   * ImageManipulator do app, que sempre salva JPEG — aceitar PNG abriria um
   * caminho nunca exercitado e com armadilha propria (transparencia virando
   * fundo preto na conversao).
   *
   * O teto de 30 000 caracteres (~22 KB binarios) e o dobro do que uma foto
   * 200x200 costuma ocupar. Ele define o pior caso da listagem, que devolve a
   * foto de cada medico embutida. O app ja comprime em laco ate caber, entao
   * na pratica isto aqui e rede de seguranca.
   *
   * O .regex vem ANTES do .nullable: invertido, o null seria testado contra a
   * expressao e a remocao da foto quebraria.
   */
  photo: z
    .string()
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/, {
      message: 'Formato de imagem inválido',
    })
    .max(30_000, { message: 'A foto ficou grande demais' })
    .optional()
    .nullable(),
});

/** No PATCH todos os campos sao opcionais, inclusive o nome. */
export const professionalPatchSchema = professionalInputSchema.partial();

/**
 * Ajustes > Perfil: nome e telefone da CONTA. O telefone e opcional; vazio ou
 * null apaga. O formato e conferido no handler (normalizarTelefone), o mesmo
 * do acompanhante.
 */
export const perfilDaContaPatchSchema = z.object({
  fullName: z.string().trim().min(2, { message: 'Informe o nome' }).max(120).optional(),
  phone: z.string().trim().max(25).optional().nullable(),
});

// ---------------------------------------------------------------------------
// Consultas
//
// Uma consulta pertence a um PERFIL, nao a conta. Toda verificacao de dono
// passa por um join com profiles — filtrar so pelo id da consulta deixaria
// alguem ler ou criar consulta no perfil de outra conta.
// ---------------------------------------------------------------------------

export const appointmentStatusValues = [
  'agendada',
  'realizada',
  'cancelada',
  'faltou',
] as const;

/** Antecedencias oferecidas na tela. Nulo = sem lembrete. */
export const reminderOptions = [30, 60, 120, 24 * 60, 48 * 60] as const;

export const appointmentInputSchema = z.object({
  profileId: z.uuid({ message: 'Escolha para quem é a consulta' }),
  professionalId: z.uuid().optional().nullable(),
  title: z.string().trim().max(120).optional().nullable(),
  /** ISO 8601 com fuso. O app envia o instante absoluto. */
  scheduledAt: z.iso.datetime({ offset: true, message: 'Data ou hora inválida' }),
  durationMinutes: z.number().int().min(5).max(480).optional().nullable(),
  modality: z.enum(modalityValues).default('presencial'),
  location: z.string().trim().max(200).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  reminderMinutesBefore: z.number().int().min(0).max(10080).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  /**
   * Ausente nasce 'agendada' (default do banco) — o caso normal, uma consulta
   * futura. A receita manda 'realizada': a consulta ja aconteceu, entao fica
   * fora de "Proximas consultas" e nao gera lembrete.
   */
  status: z.enum(appointmentStatusValues).optional(),
});

export const appointmentPatchSchema = appointmentInputSchema.omit({ profileId: true }).partial();

// ---------------------------------------------------------------------------
// Medicamentos
//
// Como as consultas, um medicamento pertence a um PERFIL, nao a conta: a
// verificacao de dono passa por um join com profiles.
//
// O servidor NAO TEM OPINIAO SOBRE FUSO HORARIO, e isso e deliberado. Ele roda
// em UTC; um CURRENT_DATE aqui viraria o dia as 21h de Brasilia, e em silencio.
// Alem disso medication_times.time_of_day e hora de parede ("08:00"), sem fuso,
// entao o servidor nem teria como transformar aquilo num instante.
//
// Portanto: o aplicativo calcula "hoje", calcula os horarios e manda o
// scheduledFor de cada dose ja resolvido em ISO com offset. Aqui so se guarda e
// se filtra instante absoluto.
// ---------------------------------------------------------------------------

export const scheduleTypeValues = ['interval', 'fixed_times', 'as_needed'] as const;

/**
 * Formas oferecidas na tela.
 *
 * A coluna no banco e texto livre, e o seed gravou 'cápsula' e 'gotas' COM
 * acento — o aplicativo normaliza antes de escolher o icone.
 */
export const medicationFormValues = ['cápsula', 'comprimido', 'ml', 'gotas', 'jato', 'outro'] as const;

/** Horario de parede, HH:MM. O Postgres completa os segundos. */
export const horarioSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Horário inválido' });

/**
 * Objeto PLANO, sem refine, de proposito: em zod, .superRefine() devolve um
 * ZodEffects, que nao tem .partial() — e o PATCH precisa de .partial(). A
 * consistencia entre scheduleType, intervalHours e times fica em
 * validarPosologia(), no handler, que e onde da para mesclar o corpo do PATCH
 * com a linha que ja esta no banco.
 */
/**
 * Trocar a senha estando logado.
 *
 * A senha atual e obrigatoria: um access token esquecido num celular
 * destravado nao pode virar troca de credencial.
 */
export const trocaDeSenhaSchema = z.object({
  currentPassword: z.string().min(1, { message: 'Informe sua senha atual' }),
  newPassword: passwordSchema,
});

/**
 * Pedir a troca do e-mail da conta.
 *
 * A senha atual e obrigatoria: quem troca o e-mail toma a conta, porque o
 * e-mail e o canal de recuperacao.
 */
export const trocaDeEmailSchema = z.object({
  currentPassword: z.string().min(1, { message: 'Informe sua senha atual' }),
  newEmail: emailSchema,
});

/**
 * Apagar a conta. LGPD Art. 18 VI.
 *
 * Duas barreiras porque a acao e irreversivel e leva o historico de saude da
 * familia inteira: a senha prova quem e, e a confirmacao explicita impede que
 * um toque torto na tela dispare a exclusao.
 */
export const exclusaoDeContaSchema = z.object({
  currentPassword: z.string().min(1, { message: 'Informe sua senha' }),
  confirmacao: z.literal(true, { message: 'É preciso confirmar' }),
});

/**
 * Reaceite da politica, quando a versao sobe.
 *
 * `literal(true)` e nao `boolean`: o mesmo rigor do cadastro. Consentimento da
 * LGPD e manifestacao ATIVA — um `false` que passasse gravaria um aceite que
 * nao houve.
 */
export const reaceiteSchema = z.object({
  acceptedPolicy: z.literal(true, { message: 'É preciso aceitar a política' }),
});

/** O token do link enviado ao endereco novo. */
export const confirmacaoDeEmailSchema = z.object({
  token: z.string().min(1),
});

export const medicationBaseSchema = z.object({
  name: z.string().trim().min(2, { message: 'Informe o nome do remédio' }).max(120),
  /** "500mg" */
  strength: z.string().trim().max(40).optional().nullable(),
  form: z.enum(medicationFormValues).optional().nullable(),
  doseAmount: z.number().positive().max(9999).optional().nullable(),
  doseUnit: z.string().trim().max(20).optional().nullable(),
  /**
   * Quantas unidades vem na embalagem. A unidade e o `form` acima.
   *
   * Inteiro: "21 capsulas", "30 comprimidos", "frasco 100 ml". Meia unidade
   * pode ser DOSE, nunca embalagem. Espelha o check do banco (1 a 9999).
   */
  packageAmount: z.number().int().min(1).max(9999).optional().nullable(),
  scheduleType: z.enum(scheduleTypeValues),
  intervalHours: z.number().int().min(1).max(72).optional().nullable(),
  times: z.array(horarioSchema).max(8).default([]),
  /** A cada N dias (so fixed_times). Espelha o check do banco. */
  dayInterval: z.number().int().min(1).max(60).optional().nullable(),
  /** Bitmask dom..sab (so fixed_times). */
  weekdays: z.number().int().min(1).max(127).optional().nullable(),
  /** Para depois de N doses agendadas. */
  totalDoses: z.number().int().min(1).max(500).optional().nullable(),
  startsAt: z.iso.datetime({ offset: true }).optional().nullable(),
  endsAt: z.iso.datetime({ offset: true }).optional().nullable(),
  instructions: z.string().trim().max(1000).optional().nullable(),
  prescriberId: z.uuid().optional().nullable(),
});

export const medicationInputSchema = medicationBaseSchema.extend({
  profileId: z.uuid({ message: 'Escolha para quem é o remédio' }),
  /**
   * De qual leitura de foto, e de qual item dela, este cadastro veio.
   *
   * Opcionais: o cadastro manual nao manda nenhum dos dois. O servidor confere
   * que a leitura e DA CONTA antes de gravar (404 se nao for, nunca 403).
   *
   * Nao e seguranca, e investigacao: e o que permite comparar depois o que a
   * IA propos com o que a pessoa salvou.
   */
  photoReadId: z.uuid().optional().nullable(),
  photoReadItem: z.number().int().min(0).max(50).optional().nullable(),
});

/**
 * profileId esta ausente de proposito, e o motivo aqui e mais forte que nas
 * consultas: medication_doses.profile_id e desnormalizado. Mover o remedio de
 * perfil deixaria todo o historico de doses apontando para a pessoa errada, e
 * nada no banco detecta isso.
 */
/**
 * A foto da receita medica.
 *
 * FICA FORA DO medicationBaseSchema de proposito, e so aparece no PATCH. O
 * anexo e uma acao da tela de DETALHE, nao do formulario de cadastro; deixar o
 * POST de criacao de fora mantem aquele caminho intocado. Acrescentar depois e
 * mudanca aditiva.
 *
 * Isso continua valendo mesmo agora que o cadastro TAMBEM lida com fotos: a
 * leitura por foto manda a imagem para o /api/assistant/ler-foto, que nao
 * grava nada. O aplicativo cria o remedio e so entao chama este PATCH. Um
 * caminho le, o outro persiste.
 *
 * O que mudou: a foto da CAIXINHA vai nesse PATCH sem a pessoa pedir, e a da
 * receita continua indo so quando ela marca. O porque da assimetria esta no
 * cabecalho da tabela medication_attachments.
 *
 * O teto e de 500 000 caracteres (~375 KB binarios), contra os 30 000 da foto
 * de perfil. A diferenca nao e generosidade: aquela foto e um rosto em 200x200
 * e esta e um DOCUMENTO que precisa ser lido. Uma receita A5 fotografada a
 * 1280 px da cerca de 215 dpi, o suficiente para letra manuscrita com zoom; em
 * 200x200 daria 13 dpi, ou seja, nada. O app para em 400 000, para esta
 * validacao ser rede de seguranca de verdade e nao o mecanismo que a pessoa
 * encontra.
 *
 * O .regex vem ANTES do .nullable, pelo mesmo motivo ja documentado na foto do
 * medico: invertido, o null seria testado contra a expressao e REMOVER a
 * receita quebraria com "Formato de imagem invalido".
 */
/**
 * FABRICA, e nao duas copias.
 *
 * As duas fotos anexadas seguem exatamente a mesma regra; so a mensagem de
 * tamanho muda. Escrita uma vez, nao ha como a segunda sair com o `.regex`
 * depois do `.nullable` — armadilha ja documentada duas vezes neste arquivo,
 * e que faria REMOVER a foto quebrar com "Formato de imagem invalido".
 */
function fotoAnexadaSchema(mensagemDeTamanho: string) {
  return z
    .string()
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/, {
      message: 'Formato de imagem inválido',
    })
    .max(500_000, { message: mensagemDeTamanho })
    .optional()
    .nullable();
}

export const prescriptionPhotoSchema = fotoAnexadaSchema('A foto da receita ficou grande demais');

/**
 * A foto da EMBALAGEM.
 *
 * Mesmo teto e mesmo formato da receita, e de proposito: as duas vem da mesma
 * `escolherFotoDeDocumento` do aplicativo, calibrada para documento. O que
 * muda entre elas nao e o tamanho — e a sensibilidade, e isso esta no
 * cabecalho da tabela `medication_attachments`.
 */
export const packagePhotoSchema = fotoAnexadaSchema('A foto da caixinha ficou grande demais');

export const medicationPatchSchema = medicationBaseSchema.partial().extend({
  /**
   * Mover o remedio para outra pessoa da familia (cadastro feito na pessoa
   * errada). O servidor move as doses junto — ver atualizar() em
   * api/medications/[id].ts.
   */
  profileId: z.uuid().optional(),
  isActive: z.boolean().optional(),
  prescriptionPhoto: prescriptionPhotoSchema,
  packagePhoto: packagePhotoSchema,
});

/** Janela de busca das doses. O aplicativo manda o dia dele, com offset. */
export const medicationQuerySchema = z.object({
  profileId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
  includeInactive: z.enum(['true', 'false']).optional(),
});

/**
 * Historico completo das doses de um remedio (`?recurso=historico`).
 *
 * `antes` e um cursor opaco devolvido pela pagina anterior ("<ISO>~<id>"): so
 * o instante nao basta, porque duas doses podem ter o mesmo takenAt e uma
 * delas sumiria entre paginas.
 */
export const historicoQuerySchema = z.object({
  desde: z.iso.datetime({ offset: true }).optional(),
  antes: z.string().max(100).optional(),
  limite: z.coerce.number().int().min(1).max(50).default(30),
});

export const doseInputSchema = z.object({
  /** Nulo para 'as_needed'. E a chave da idempotencia: uma dose por horario. */
  scheduledFor: z.iso.datetime({ offset: true }).optional().nullable(),
  /** Ausente = agora. */
  takenAt: z.iso.datetime({ offset: true }).optional().nullable(),
  /**
   * 'atrasada' nao entra: e estado DERIVADO (horario vencido sem dose), nao
   * fato registrado. Quem deriva e a tela.
   */
  status: z.enum(['tomada', 'pulada']).default('tomada'),
  amount: z.number().positive().max(9999).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

// ---------------------------------------------------------------------------
// Perfis da familia
//
// Um perfil e uma PESSOA da familia, e e a raiz do dominio de saude: remedios,
// consultas e doses apontam para ele, TODOS em cascata. Apagar um perfil
// destroi todo o historico clinico daquela pessoa — por isso a tela oferece
// remover (isActive: false) como acao primaria, e o apagar de vez fica atras
// de segunda confirmacao com os numeros reais.
// ---------------------------------------------------------------------------

/**
 * Parentescos oferecidos na tela.
 *
 * 'titular' fica DE FORA de proposito: quem escreve essa string e o cadastro
 * da conta, que insere direto sem passar por schema. Aceita-la aqui deixaria
 * rotular um dependente como "titular" sem ele ser o isAccountHolder — duas
 * verdades divergentes sobre quem e o dono da conta.
 */
export const relationshipValues = [
  'cônjuge',
  'filho',
  'filha',
  'mãe',
  'pai',
  'avó',
  'avô',
  'outro',
] as const;

/** Teto de pessoas ativas por conta. Ver o comentario em profiles/index.ts. */
export const MAXIMO_DE_PERFIS = 20;

export const profileInputSchema = z.object({
  /**
   * NAO reusa o fullNameSchema do cadastro: aquele exige sobrenome, e um
   * filho chamado so "Lucas" e um perfil perfeitamente legitimo. Cobrar
   * sobrenome de uma crianca seria uma mensagem sem sentido.
   */
  fullName: z.string().trim().min(2, { message: 'Informe o nome' }).max(120),
  /**
   * O refine vai no CAMPO, e nao no objeto: refine de objeto devolve um
   * ZodEffects, que nao tem .partial() — e o PATCH precisa de .partial().
   * Mesma armadilha ja documentada em medicationBaseSchema.
   *
   * O servidor roda em UTC, a frente de Brasilia, entao "hoje" aqui nunca e
   * anterior ao "hoje" do usuario: uma data valida no Brasil jamais e
   * recusada por este limite.
   */
  birthDate: z.iso
    .date({ message: 'Data inválida' })
    .refine((v) => v <= new Date().toISOString().slice(0, 10), {
      message: 'A data de nascimento não pode estar no futuro',
    })
    .optional()
    .nullable(),
  relationship: z.enum(relationshipValues).optional().nullable(),
  /**
   * Regex e nao z.enum da paleta: copiar as cores de packages/shared para ca
   * criaria uma segunda fonte de verdade que ninguem lembraria de atualizar,
   * e o comentario do topo deste arquivo proibe depender do workspace. Cor e
   * dado de exibicao, nao fronteira de seguranca.
   */
  avatarColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, { message: 'Cor inválida' })
    .optional()
    .nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  /**
   * Peso em quilos e altura em CENTIMETROS inteiros.
   *
   * As faixas espelham os checks do banco, para o erro sair 400 com o campo
   * em vez de 500 vindo do Postgres. Altura em centimetro inteiro porque
   * ninguem mede com mais precisao, e inteiro evita ponto flutuante — a tela
   * converte para metros na borda.
   */
  weightKg: z.number().min(0.5, { message: 'Peso fora do esperado' }).max(500, {
    message: 'Peso fora do esperado',
  }).optional().nullable(),
  heightCm: z.number().int().min(20, { message: 'Altura fora do esperado' }).max(250, {
    message: 'Altura fora do esperado',
  }).optional().nullable(),
  /** Mesmos termos da foto do medico — ver professionalInputSchema. */
  photo: z
    .string()
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/, {
      message: 'Formato de imagem inválido',
    })
    .max(30_000, { message: 'A foto ficou grande demais' })
    .optional()
    .nullable(),
});

/**
 * isActive so no PATCH: e ele que remove e restaura.
 *
 * isAccountHolder nao entra em lugar nenhum. O indice unico parcial
 * profiles_one_holder_per_user_idx garante um titular por conta; um PATCH que
 * marcasse um segundo bateria em violacao de unicidade e sairia como 500.
 * Trocar de titular e outra funcionalidade, com transacao de dois passos.
 */
export const profilePatchSchema = profileInputSchema
  .partial()
  .extend({ isActive: z.boolean().optional() });

export const profileQuerySchema = z.object({
  includeInactive: z.enum(['true', 'false']).optional(),
});

// ---------------------------------------------------------------------------
// Assistente de saude
//
// O escopo e deliberado e estreito: o assistente responde sobre os dados que a
// PROPRIA familia cadastrou — quais remedios, que horas e a proxima dose,
// quando e a proxima consulta. Ele nao indica remedio, nao diz dose e nao
// interpreta sintoma. Ver src/lib/assistente-prompt.ts, onde a regra vive e
// esta comentada.
//
// O CONTEXTO vem pronto do aplicativo, e nao e montado aqui: o servidor roda
// em UTC e nao tem opiniao sobre fuso, enquanto "proxima dose" depende do
// relogio do aparelho. Calcular isso no servidor seria uma segunda
// implementacao do mesmo calculo, divergindo com o tempo.
// ---------------------------------------------------------------------------

/** Teto do bloco de contexto. Uma familia grande nao pode estourar a janela. */
export const CONTEXTO_MAXIMO = 8_000;

/** Perguntas por dia, por conta. */
export const PERGUNTAS_POR_DIA = 50;

/**
 * Buscas na internet por dia, por conta.
 *
 * Existe porque a conta MUDOU DE ESCALA quando a busca entrou: uma pergunta
 * sem busca custa ~US$ 0,0002; com busca, entre US$ 0,01 e 0,03. Cinquenta
 * perguntas com busca passariam de um dolar por dia.
 *
 * Ao estourar, o assistente NAO falha: ele perde a internet pelo resto do dia
 * e segue respondendo com a base e com o proprio conhecimento. Degradar em
 * silencio e melhor que uma tela de erro por um teto de custo.
 */
export const BUSCAS_POR_DIA = 10;

/**
 * Acompanhante que recebe avisos pelo WhatsApp.
 *
 * O telefone chega como a pessoa digitou ("(11) 99999-1234"); o servidor
 * normaliza e recusa o que nao for celular brasileiro. `fuso` e o fuso IANA do
 * aparelho — o servidor precisa dele para saber quando e "08:00" da familia.
 */
export const acompanhanteSchema = z.object({
  profileId: z.uuid({ message: 'Escolha para quem são os cuidados' }),
  fullName: z.string().trim().min(2, { message: 'Informe o nome' }).max(120),
  phone: z.string().trim().min(10, { message: 'Informe o WhatsApp com DDD' }).max(25),
  relationship: z.string().trim().max(60).optional().nullable(),
  notifyDose: z.boolean().optional(),
  notifyLate: z.boolean().optional(),
  notifyLowStock: z.boolean().optional(),
  notifyTaken: z.boolean().optional(),
  /** Lembrete das consultas da pessoa, na antecedencia de cada consulta. */
  notifyAppointment: z.boolean().optional(),
  /** Minutos antes da dose (0 = no horario). Mesmo check do banco. */
  doseLeadMinutes: z
    .union([z.literal(0), z.literal(15), z.literal(30), z.literal(60)], {
      message: 'Escolha 0, 15, 30 ou 60 minutos',
    })
    .optional(),
  active: z.boolean().optional(),
  fuso: z.string().trim().max(64).optional().nullable(),
});

/** Na edicao, a pessoa (profileId) nao muda: o acompanhante e de quem foi. */
export const acompanhantePatchSchema = acompanhanteSchema.omit({ profileId: true }).partial();

/**
 * Uma compra de remedio — entra no estoque.
 *
 * `units` e o total da compra ja multiplicado (2 caixas de 21 = 42): a tela
 * faz a conta com o packageAmount e manda o resultado, para o servidor nao
 * precisar saber de "caixa". Validade e AAAA-MM-DD (data de calendario).
 */
export const compraDeEstoqueSchema = z.object({
  units: z.number().int().min(1).max(99999),
  expiresOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Use a data no formato AAAA-MM-DD' })
    .optional()
    .nullable(),
  place: z.string().trim().max(120).optional().nullable(),
  purchasedAt: z.iso.datetime({ offset: true }).optional().nullable(),
});

/**
 * "Descreva como tomar": o texto livre que a IA converte em posologia.
 *
 * So a frase e, opcionalmente, a forma (para "4 jatos" virar dose 4 de
 * inalador). Nada e gravado: a resposta e uma PROPOSTA que a pessoa confere.
 */
/**
 * O resumo do relatorio para o medico: o texto que o aplicativo ja montou com
 * os numeros do periodo (lib/relatorio do shared, `dadosParaResumo`).
 * Nada e gravado; a resposta e so o paragrafo.
 */
export const resumoDoRelatorioSchema = z.object({
  dados: z.string().trim().min(10).max(8000),
});

export const posologiaTextoSchema = z.object({
  texto: z
    .string()
    .trim()
    .min(3, { message: 'Descreva como tomar' })
    .max(500, { message: 'Descrição muito longa' }),
  forma: z.enum(medicationFormValues).optional().nullable(),
});

export const assistantAskSchema = z.object({
  profileId: z.uuid().optional().nullable(),
  question: z
    .string()
    .trim()
    .min(2, { message: 'Escreva sua dúvida' })
    .max(1000, { message: 'Pergunta muito longa' }),
  /** Bloco de texto com os dados da pessoa, montado pelo aplicativo. */
  context: z.string().max(CONTEXTO_MAXIMO).optional().nullable(),
  /**
   * Horario local do aparelho e o fuso dele.
   *
   * OPCIONAIS de proposito, e isso nao e zelo: os aplicativos ja instalados
   * nao mandam esses campos, e `eas update` nao e instantaneo — alguem pode
   * estar dias sem abrir. Campo novo obrigatorio quebraria esses bundles.
   * Sem eles, o servidor degrada: fala em UTC e avisa o modelo disso.
   */
  agora: z.iso.datetime({ offset: true }).optional(),
  fusoHorario: z.string().max(60).optional(),
});

// ---------------------------------------------------------------------------
// Diario de sintomas
//
// Um sintoma pertence a um PERFIL, nao a conta — mesma regra das consultas, e
// mesma consequencia: toda verificacao de dono passa por um join com profiles.
//
// ESTREIA SAI DE GRACA. Nenhum aplicativo publicado conhece estas URLs, entao
// todos os campos que precisam ser obrigatorios ja nascem obrigatorios, sem
// default de compatibilidade. A partir do primeiro bundle no ar isso vira
// migracao — e o comentario do `agora` do assistente, logo acima, explica por
// que.
// ---------------------------------------------------------------------------

export const symptomKindValues = [
  'febre',
  'dor',
  'nausea',
  'tosse',
  'humor',
  'sono',
  // Tipo criado pela familia: o nome vem de customKindId (symptom_custom_kinds).
  'personalizado',
] as const;

/**
 * Um registro do diario.
 *
 * O `.superRefine` e seguro AQUI, ao contrario do medicationBaseSchema, que
 * precisou ficar plano porque o PATCH dele exige `.partial()` e um ZodEffects
 * nao tem esse metodo. Este dominio NAO TEM PATCH: cria e apaga.
 */
export const symptomEntryInputSchema = z
  .object({
    profileId: z.uuid({ message: 'Escolha de quem é o registro' }),
    kind: z.enum(symptomKindValues),
    /** A escala e a mesma para os seis tipos; o rotulo e que muda na tela. */
    intensity: z.number().int().min(1).max(5),
    /** ISO 8601 com fuso. O aplicativo manda o instante que ele mesmo montou. */
    occurredAt: z.iso.datetime({ offset: true, message: 'Data ou hora inválida' }),
    temperatureC: z.number().min(30).max(45).optional().nullable(),
    note: z.string().trim().max(500).optional().nullable(),
    /** Obrigatorio quando kind = 'personalizado', e so nele. */
    customKindId: z.uuid().optional().nullable(),
    /** A refeicao marcada como suspeita ("comeu algo antes?"). */
    mealEntryId: z.uuid().optional().nullable(),
  })
  .superRefine((valor, ctx) => {
    if (valor.kind === 'personalizado' && !valor.customKindId) {
      ctx.addIssue({ code: 'custom', path: ['customKindId'], message: 'Escolha o sintoma' });
    }
    if (valor.kind !== 'personalizado' && valor.customKindId) {
      ctx.addIssue({
        code: 'custom',
        path: ['customKindId'],
        message: 'Só um sintoma personalizado tem nome próprio',
      });
    }
    /**
     * Temperatura so existe em febre, e o servidor RECUSA em vez de ignorar.
     *
     * Ignorar em silencio faria a tela achar que salvou algo que nao salvou —
     * e um 37,8 pendurado numa tosse seria uma medicao sem coisa medida, que
     * daqui a um mes ninguem saberia se foi digitada no registro errado.
     */
    if (valor.temperatureC != null && valor.kind !== 'febre') {
      ctx.addIssue({
        code: 'custom',
        path: ['temperatureC'],
        message: 'A temperatura só se aplica à febre',
      });
    }
  });

/** Janela obrigatoria, como na listagem de doses: quem sabe o dia e o aparelho. */
export const symptomQuerySchema = z.object({
  profileId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
  /**
   * '2' = o cliente conhece o tipo 'personalizado' e os campos novos. O app
   * 0.4.0 valida `kind` com a lista fechada dos seis e quebraria a tela ao
   * receber um personalizado; sem este parametro, eles ficam de fora.
   */
  versao: z.string().optional(),
});

/**
 * O id vai na querystring porque o roteador ocupa o segmento do caminho.
 *
 * Validar o uuid ANTES da consulta de dono nao e zelo: `eq(uuid, 'abc')` faz o
 * Postgres levantar, e o withErrorHandling transforma isso em 500. E o que
 * acontece hoje em /api/appointments/abc.
 */
export const symptomIdQuerySchema = z.object({ id: z.uuid() });

/** Nome de um sintoma criado pela familia ("Dor de barriga"). */
export const customSymptomKindInputSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, { message: 'Dê um nome ao sintoma' })
    .max(40, { message: 'Use até 40 caracteres' }),
});

// ---------------------------------------------------------------------------
// Diario de refeicoes
//
// Existe para cruzar com os sintomas: a tela de sintoma sugere as refeicoes
// das horas anteriores, e o vinculo vai em symptom_entries.meal_entry_id.
// ---------------------------------------------------------------------------

export const mealKindValues = ['cafe', 'almoco', 'lanche', 'jantar', 'ceia', 'outro'] as const;

/** Foto da refeicao: JPEG reduzido (~640 px) pelo aparelho, como as outras fotos. */
export const mealPhotoSchema = z
  .string()
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, { message: 'Foto inválida' })
  .max(150_000, { message: 'Foto grande demais' });

export const mealEntryInputSchema = z.object({
  profileId: z.uuid({ message: 'Escolha de quem é a refeição' }),
  kind: z.enum(mealKindValues),
  description: z
    .string()
    .trim()
    .min(1, { message: 'Conte o que foi comido' })
    .max(300, { message: 'Use até 300 caracteres' }),
  photo: mealPhotoSchema.optional().nullable(),
  occurredAt: z.iso.datetime({ offset: true, message: 'Data ou hora inválida' }),
  note: z.string().trim().max(500).optional().nullable(),
});

export const mealQuerySchema = z.object({
  profileId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
});

/** `foto=1` devolve a foto de UMA refeicao; a listagem nunca traz as fotos. */
export const mealIdQuerySchema = z.object({ id: z.uuid(), foto: z.string().optional() });

// ---------------------------------------------------------------------------
// Diario de medicoes (pressao, glicemia, peso, oxigenacao)
// ---------------------------------------------------------------------------

export const MEASUREMENT_KINDS = ['pressao', 'glicemia', 'peso', 'oxigenacao'] as const;
export const GLUCOSE_CONTEXTS = ['jejum', 'antes', 'depois', 'outro'] as const;

const inteiroEntre = (min: number, max: number, nome: string) =>
  z
    .number()
    .int({ message: `${nome}: use um número inteiro` })
    .min(min, { message: `Confira o número: o esperado fica entre ${min} e ${max}` })
    .max(max, { message: `Confira o número: o esperado fica entre ${min} e ${max}` });

/**
 * Uma medicao. As faixas sao as mesmas de lib/medicoes do shared (que a tela
 * usa para dar o erro antes de enviar) e dos checks do banco: pegam erro de
 * digitacao, nao julgam a saude de ninguem.
 *
 * Cada tipo exige os SEUS campos e recusa os dos outros: um 120 de glicemia
 * pendurado numa pressao seria uma medicao sem coisa medida.
 */
export const measurementInputSchema = z
  .object({
    profileId: z.uuid({ message: 'Escolha de quem é a medição' }),
    kind: z.enum(MEASUREMENT_KINDS),
    measuredAt: z.iso.datetime({ offset: true, message: 'Data ou hora inválida' }),
    note: z.string().trim().max(500).optional().nullable(),
    source: z.enum(['manual', 'foto']).optional(),
    systolic: inteiroEntre(60, 260, 'Sistólica').optional().nullable(),
    diastolic: inteiroEntre(30, 160, 'Diastólica').optional().nullable(),
    pulse: inteiroEntre(30, 220, 'Pulso').optional().nullable(),
    glucose: inteiroEntre(20, 600, 'Glicemia').optional().nullable(),
    glucoseContext: z.enum(GLUCOSE_CONTEXTS).optional().nullable(),
    weightKg: z
      .number()
      .min(0.5, { message: 'Confira o número: o esperado fica entre 0,5 e 300' })
      .max(300, { message: 'Confira o número: o esperado fica entre 0,5 e 300' })
      .optional()
      .nullable(),
    spo2: inteiroEntre(50, 100, 'Saturação').optional().nullable(),
  })
  .superRefine((v, ctx) => {
    const exigidos: Record<(typeof MEASUREMENT_KINDS)[number], string[]> = {
      pressao: ['systolic', 'diastolic'],
      glicemia: ['glucose'],
      peso: ['weightKg'],
      oxigenacao: ['spo2'],
    };
    const permitidos: Record<(typeof MEASUREMENT_KINDS)[number], string[]> = {
      pressao: ['systolic', 'diastolic', 'pulse'],
      glicemia: ['glucose', 'glucoseContext'],
      peso: ['weightKg'],
      oxigenacao: ['spo2', 'pulse'],
    };
    const campos = ['systolic', 'diastolic', 'pulse', 'glucose', 'glucoseContext', 'weightKg', 'spo2'] as const;
    for (const c of exigidos[v.kind]) {
      if (v[c as (typeof campos)[number]] == null) {
        ctx.addIssue({ code: 'custom', path: [c], message: 'Informe o valor' });
      }
    }
    for (const c of campos) {
      if (v[c] != null && !permitidos[v.kind].includes(c)) {
        ctx.addIssue({ code: 'custom', path: [c], message: 'Este campo não pertence a este tipo de medição' });
      }
    }
    if (v.kind === 'pressao' && v.systolic != null && v.diastolic != null && v.systolic <= v.diastolic) {
      ctx.addIssue({ code: 'custom', path: ['diastolic'], message: 'A mínima precisa ser menor que a máxima' });
    }
  });

export const measurementQuerySchema = z.object({
  profileId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
});

export const measurementIdQuerySchema = z.object({ id: z.uuid() });

export const assistantHistorySchema = z.object({
  profileId: z.uuid().optional(),
});

// ---------------------------------------------------------------------------
// Leitura de receita e de caixa por foto
//
// Mora sob /api/assistant por DUAS razoes, e nenhuma e semantica: o projeto
// esta em 12/12 funcoes serverless, e aquela e a unica rota com maxDuration de
// 60 s. Isto NAO e o assistente, e os erros acima dizem isso.
// ---------------------------------------------------------------------------

/**
 * Leituras de foto por dia, por conta.
 *
 * Vinte, e nao cinquenta como as perguntas, porque as unidades nao se
 * comparam: uma pergunta custa 200-400 tokens e se refaz de graca; CADA
 * LEITURA E UM DOCUMENTO DE SAUDE SAINDO DO PAIS. Um dia pesado de uma familia
 * cadastrando uma receita da 6 a 8 (a receita, duas ou tres caixas, e algumas
 * refotografadas por falta de luz). Vinte e cerca de 3x o pior caso plausivel.
 *
 * Como os dois tetos do assistente, existe contra laco com defeito, nao contra
 * custo — e por isso conta tambem as leituras que falharam.
 */
export const LEITURAS_DE_FOTO_POR_DIA = 20;

/**
 * Leituras por minuto, por conta.
 *
 * TRES, e o numero foi MEDIDO contra a API, nao estimado. O plano gratuito do
 * Groq da 7 000 tokens de ENTRADA por minuto (ITPM) por modelo, e o limitador
 * cobra cerca de 2 300 por foto — mesmo quando o uso real medido e de ~850.
 * Quem manda no 429 e a cobranca, nao o consumo, entao cabem tres.
 *
 * Serve para dizer a verdade rapido, sem ida ao Groq, e para um cliente
 * travado parar de bater la fora. Bom saber: o balde e POR MODELO, entao isto
 * nao disputa tokens com o assistente.
 */
export const LEITURAS_POR_MINUTO = 3;

/**
 * A foto que vai para a IA ler.
 *
 * NAO REUSA prescriptionPhotoSchema de proposito. Aquele e optional+nullable
 * porque no PATCH a foto tem tres estados (ausente preserva, null remove,
 * string substitui). Aqui a foto E a requisicao: ausente nao significa nada.
 * Mesma expressao regular, mesmo teto, mesma ordem — cardinalidade diferente.
 */
export const fotoParaLeituraSchema = z
  .string()
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/, {
    message: 'Formato de imagem inválido',
  })
  .max(500_000, { message: 'A foto ficou grande demais' });

export const leituraDeFotoSchema = z.object({
  photo: fotoParaLeituraSchema,
  /**
   * OBRIGATORIO E SEM DEFAULT.
   *
   * Um default de 'receita' faria a foto de uma CAIXA produzir posologia
   * inventada — medido: sem a regra de que embalagem nao tem posologia, o
   * modelo devolveu "Uso oral - adulto" como se fosse prescricao.
   *
   * Campo novo obrigatorio normalmente quebraria bundles ja instalados (e o
   * argumento que deixou `agora` e `fusoHorario` opcionais acima). Aqui nao
   * quebra nada porque nenhum aplicativo publicado conhece esta URL: estreia e
   * o unico momento em que obrigatorio sai de graca.
   */
  kind: z.enum(['receita', 'caixa']),
  profileId: z.uuid().optional().nullable(),
});

/**
 * A foto do VISOR de um aparelho (pressao, glicemia, balanca, oximetro).
 * Mesma foto e mesmo teto de tamanho da leitura de receita; o `kind` diz que
 * numeros procurar.
 */
export const leituraDoVisorSchema = z.object({
  photo: fotoParaLeituraSchema,
  kind: z.enum(MEASUREMENT_KINDS),
  profileId: z.uuid().optional().nullable(),
});
