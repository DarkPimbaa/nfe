import { z } from 'zod/v4';

/**
 * Contrato de entrada do gerador: dados JA resolvidos pelo ERP.
 *
 * Convencoes:
 *  - datas em "AAAA-MM-DD"; o gerador nao le relogio;
 *  - dinheiro em centavos inteiros;
 *  - quantidade, aliquota e fator como TEXTO decimal com ponto ("12.5");
 *  - CNPJ e alfanumerico no leiaute 021: nenhum campo exige "so digitos".
 *
 * O que e obrigatorio para gerar mas pode faltar no cadastro (contabilista,
 * declaracao do Bloco D, respostas do 1010, conta contabil do inventario) e
 * OPCIONAL aqui de proposito: a falta volta como pendencia bloqueante, com
 * mensagem propria, em vez de erro de esquema.
 */

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data no formato AAAA-MM-DD');
const decimal = z.string().regex(/^\d+(\.\d+)?$/, 'decimal com ponto, sem sinal');
const centavos = z.number().int().nonnegative();
const texto = z.string().trim().min(1);
const simNao = z.enum(['S', 'N']);

export const enderecoSchema = z.object({
  cep: texto,
  logradouro: texto,
  numero: z.string().optional(),
  complemento: z.string().optional(),
  bairro: texto
});

export const emitenteSchema = z.object({
  razaoSocial: texto,
  nomeFantasia: z.string().optional(),
  /** CNPJ com ou sem mascara; alfanumerico aceito. */
  cnpj: texto,
  uf: z.string().length(2),
  inscricaoEstadual: texto,
  /** Codigo do municipio no IBGE, 7 digitos. */
  codigoMunicipio: z.string().regex(/^\d{7}$/),
  inscricaoMunicipal: z.string().optional(),
  /**
   * Codigo de Regime Tributario (CRT) da NF-e: 3 = regime normal; 1 = Simples
   * Nacional (saida com CSOSN, sem credito nas entradas, apuracao zerada).
   */
  crt: z.string().regex(/^\d$/),
  endereco: enderecoSchema,
  telefone: z.string().optional(),
  email: z.string().optional(),
  /**
   * A empresa entrega a EFD-Contribuicoes deste periodo? Quando sim, os
   * campos de PIS/COFINS do C100 de saida ficam vazios (Guia, C100 campos 26 a 29).
   */
  entregaEfdContribuicoes: z.boolean()
});

export const contabilistaSchema = z.object({
  nome: texto,
  cpf: texto,
  crc: texto,
  cnpj: z.string().optional(),
  cep: z.string().optional(),
  logradouro: z.string().optional(),
  numero: z.string().optional(),
  complemento: z.string().optional(),
  bairro: z.string().optional(),
  telefone: z.string().optional(),
  email: texto,
  codigoMunicipio: z.string().regex(/^\d{7}$/)
});

export const saidaSchema = z.object({
  /**
   * XML autorizado (nfeProc) da NF-e 55 ou NFC-e 65 de emissao propria. Inclui
   * a NF-e 55 de devolucao de venda emitida pela loja (tpNF 0, CFOP 1.202 ou
   * 2.202), que e escriturada como entrada de emissao propria.
   */
  xml: texto,
  situacao: z.enum(['autorizada', 'cancelada'])
});

/** Tipo do item (campo TIPO_ITEM do registro 0200). */
export const tipoItemSchema = z.enum([
  '00',
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '99'
]);

export const itemDaEntradaSchema = z.object({
  /** `nItem` do XML a que esta linha se refere. */
  numeroItem: z.number().int().positive(),
  /** Codigo PROPRIO da loja (id da ficha), nunca o do fornecedor. */
  codigoItem: texto,
  /** CFOP de entrada escolhido pela loja (4 digitos, comecando por 1, 2 ou 3). */
  cfopEntrada: z.string().regex(/^\d{4}$/),
  tipoItem: tipoItemSchema
});

export const entradaDeTerceirosSchema = z.object({
  /** XML original (nfeProc) da NF-e 55 do fornecedor. */
  xml: texto,
  /** Data de entrada (DT_E_S), decidida pelo ERP. */
  dataEntrada: dataIso,
  itens: z.array(itemDaEntradaSchema).min(1)
});

export const fichaDoItemSchema = z.object({
  codigo: texto,
  descricao: texto,
  ncm: z.string().optional(),
  /** Unidade de controle de estoque (UNID_INV). */
  unidadeEstoque: texto,
  tipoItem: tipoItemSchema,
  /** Genero (2 digitos), tabela 4.2.1. */
  genero: z.string().optional(),
  /** Aliquota interna, JA com o adicional do fundo de combate a pobreza (Guia, 0200 campo 12). */
  aliquotaInterna: decimal.optional(),
  cest: z.string().optional(),
  codigoBarras: z.string().optional(),
  /** Descricoes anteriores a informar no 0205 deste periodo (escolha do ERP). */
  historicoDescricao: z
    .array(
      z.object({
        descricaoAnterior: texto,
        dataInicial: dataIso,
        dataFinal: dataIso
      })
    )
    .optional(),
  /** Fatores para converter a unidade do documento na unidade de estoque (0220). */
  fatoresConversao: z
    .array(
      z.object({
        unidade: texto,
        fator: decimal,
        codigoBarras: z.string().optional()
      })
    )
    .optional()
});

export const unidadeSchema = z.object({
  codigo: texto,
  descricao: texto
});

/** As 13 respostas do registro 1010 (campos 02 a 14). Nenhuma tem padrao. */
export const respostas1010Schema = z.object({
  /** IND_EXP - Reg. 1100: averbacao de exportacao no periodo. */
  exportacao: simNao.optional(),
  /** IND_CCRF - Reg. 1200: creditos de ICMS a controlar, definidos pela Sefaz. */
  creditosFiscaisControlados: simNao.optional(),
  /** IND_COMB - Reg. 1300: comercio varejista de combustiveis. */
  combustiveis: simNao.optional(),
  /** IND_USINA - Reg. 1390: usina de acucar e/ou alcool. */
  usinaAcucarAlcool: simNao.optional(),
  /** IND_VA - Reg. 1400: informacoes de valores agregados. */
  valoresAgregados: simNao.optional(),
  /** IND_EE - Reg. 1500: distribuidora de energia para outra UF. */
  energiaEletrica: simNao.optional(),
  /** IND_CART - Reg. 1601: vendas com instrumentos eletronicos de pagamento. */
  pagamentosEletronicos: simNao.optional(),
  /** IND_FORM - Reg. 1700: documentos fiscais em papel. */
  documentosEmPapel: simNao.optional(),
  /** IND_AER - Reg. 1800: transporte aereo. */
  transporteAereo: simNao.optional(),
  /** IND_GIAF1 - Reg. 1960. */
  giaf1: simNao.optional(),
  /** IND_GIAF3 - Reg. 1970. */
  giaf3: simNao.optional(),
  /** IND_GIAF4 - Reg. 1980. */
  giaf4: simNao.optional(),
  /** IND_REST_RESSARC_COMPL_ICMS - Reg. 1250. */
  restituicaoRessarcimentoComplementacao: simNao.optional()
});

/** Dados cadastrais da instituicao que vao ao 0150 (e cuja mudanca gera 0175). */
const cadastroDaInstituicaoSchema = z.object({
  nome: texto,
  codigoMunicipio: z.string().regex(/^\d{7}$/),
  /** Obrigatorio para gerar (END do 0150): a falta volta como pendencia bloqueante. */
  logradouro: z.string().optional(),
  numero: z.string().optional(),
  complemento: z.string().optional(),
  bairro: z.string().optional()
});

export const instituicaoSchema = cadastroDaInstituicaoSchema.extend({
  cnpj: texto,
  /**
   * Alteracoes do cadastro DENTRO do periodo (registro 0175), em ordem. Os
   * campos da instituicao sao o cadastro como estava no fim do periodo; cada
   * alteracao traz o dia (DT_ALT) e o cadastro como estava ANTES dela.
   * Alteracao fora do periodo bloqueia. Ignorada quando o CNPJ ja e
   * participante por documento fiscal (vale o 0150 do documento).
   */
  alteracoes: z.array(z.object({ data: dataIso, anterior: cadastroDaInstituicaoSchema })).optional()
});

export const recebimentoEletronicoSchema = z.object({
  /** Instituicao que efetuou o pagamento (COD_PART_IP). */
  instituicao: instituicaoSchema,
  /** Intermediador da transacao (COD_PART_IT), se houver. */
  intermediador: instituicaoSchema.optional(),
  /** TOT_VS: total bruto de vendas no campo de incidencia do ICMS. */
  totalVendasCentavos: centavos,
  /** TOT_ISS: total bruto de servicos no campo de incidencia do ISS. */
  totalServicosCentavos: centavos,
  /** TOT_OUTROS: demais operacoes. */
  totalOutrosCentavos: centavos
});

export const inventarioSchema = z.object({
  /** Data do inventario (DT_INV). */
  data: dataIso,
  itens: z.array(
    z.object({
      codigoItem: texto,
      unidade: texto,
      quantidade: decimal,
      valorUnitario: decimal,
      valorItemCentavos: centavos,
      /** Conta contabil (COD_CTA): obrigatoria nos perfis A e B. */
      contaContabil: z.string().optional()
    })
  )
});

export const entradaEfdSchema = z.object({
  periodo: z.object({
    dataInicial: dataIso,
    dataFinal: dataIso
  }),
  finalidade: z.enum(['original', 'substituto']),
  /** Perfil de apresentacao (IND_PERFIL). So "A" e suportado. */
  perfil: z.string(),
  /** Tipo de atividade (IND_ATIV). So "outros" e suportado. */
  atividade: z.enum(['industrial', 'outros']),
  emitente: emitenteSchema,
  contabilista: contabilistaSchema.optional(),
  saidas: z.array(saidaSchema),
  entradas: z.array(entradaDeTerceirosSchema),
  /** Fichas dos itens referenciados nas entradas e no inventario. */
  itens: z.array(fichaDoItemSchema),
  /**
   * Descricao das unidades de medida (0190). Opcional: prevalece sobre a
   * descricao padrao da lib; unidade sem descricao em nenhuma das duas bloqueia.
   */
  unidades: z.array(unidadeSchema).optional(),
  /** Saldo credor do periodo anterior (E110 campo 10). */
  saldoCredorAnteriorCentavos: centavos,
  respostas1010: respostas1010Schema.optional(),
  /**
   * Bloco D sem dados. Duas formas:
   * - declaracao do periodo: nao houve servico de transporte ou de
   *   comunicacao tomado/prestado a escriturar;
   * - decisao registrada de que o gerador nao escritura o Bloco D (o
   *   contador lanca CT-e e comunicacao no sistema dele). Gera com D001 sem
   *   dados e o aviso BLOCO_D_NAO_ESCRITURADO, com a fonte da decisao.
   */
  declaracaoBlocoD: z
    .union([
      z.object({ semDocumentosNoPeriodo: z.literal(true) }),
      z.object({ naoEscrituradoPeloGerador: z.literal(true), fonte: z.string().min(1) })
    ])
    .optional(),
  /** Recebimentos por instrumento eletronico, agrupados por instituicao (1601). */
  recebimentosEletronicos: z.array(recebimentoEletronicoSchema),
  inventario: inventarioSchema.optional()
});

export type EnderecoProps = z.infer<typeof enderecoSchema>;
export type EmitenteProps = z.infer<typeof emitenteSchema>;
export type ContabilistaProps = z.infer<typeof contabilistaSchema>;
export type SaidaProps = z.infer<typeof saidaSchema>;
export type ItemDaEntradaProps = z.infer<typeof itemDaEntradaSchema>;
export type EntradaDeTerceirosProps = z.infer<typeof entradaDeTerceirosSchema>;
export type FichaDoItemProps = z.infer<typeof fichaDoItemSchema>;
export type UnidadeProps = z.infer<typeof unidadeSchema>;
export type Respostas1010Props = z.infer<typeof respostas1010Schema>;
export type InstituicaoProps = z.infer<typeof instituicaoSchema>;
export type RecebimentoEletronicoProps = z.infer<typeof recebimentoEletronicoSchema>;
export type InventarioProps = z.infer<typeof inventarioSchema>;
export type TipoItem = z.infer<typeof tipoItemSchema>;
export type EntradaEfdProps = z.infer<typeof entradaEfdSchema>;
