import { aliquotaAnalitica } from '@sped/application/aliquota-analitica';
import { Pendencias } from '@sped/application/Pendencias';
import { CadastroDeParticipantes } from '@sped/application/participantes';
import { EmitenteProps, EntradaDeTerceirosProps, FichaDoItemProps } from '@sped/domain/entrada';
import { decidirCreditoDeIcms, decidirEntradaDoSimples } from '@sped/domain/matriz-credito';
import { ItemDaNota, NotaFiscalLida } from '@sped/domain/nota-fiscal';
import { formatarDecimal } from '@sped/shared/decimal';
import { formatarTexto, semMascara } from '@sped/shared/formato';
import { Analitico } from './analitico';
import {
  FRETES_VALIDOS,
  identificacao,
  indicadorDePagamento,
  participanteDaNota,
  validarNotaEmProducao
} from './comum';
import { conferirReducaoDasLinhas, reducaoDoItem } from './reducao';
import { DocumentoEscriturado, ItemEscriturado } from './tipos';

const ALIQUOTA_ZERO = '0,00';

export type ContextoDaEntrada = {
  readonly emitente: EmitenteProps;
  readonly dataInicial: string;
  readonly dataFinal: string;
  readonly fichas: ReadonlyMap<string, FichaDoItemProps>;
  readonly participantes: CadastroDeParticipantes;
  readonly pendencias: Pendencias;
};

function bloquear(
  ctx: ContextoDaEntrada,
  nota: NotaFiscalLida,
  codigo: string,
  mensagem: string,
  registro = 'C100',
  fonte?: string,
  numeroItem?: number
): void {
  ctx.pendencias.bloquear({
    codigo,
    mensagem: `${mensagem} (entrada ${identificacao(nota)})`,
    registro,
    referencia: nota.chave,
    fonte,
    ...(numeroItem === undefined ? {} : { numeroItem })
  });
}

function validarNota(
  ctx: ContextoDaEntrada,
  nota: NotaFiscalLida,
  entrada: EntradaDeTerceirosProps
): void {
  if (nota.modelo !== '55') {
    bloquear(
      ctx,
      nota,
      'MODELO_FORA_DO_ESCOPO',
      `Entrada de modelo ${nota.modelo} esta fora do escopo`
    );
  }
  validarNotaEmProducao(nota, ctx.pendencias, true);
  const declarante = semMascara(ctx.emitente.cnpj);
  if (semMascara(nota.destinatario?.cnpj ?? '') !== declarante) {
    bloquear(
      ctx,
      nota,
      'DESTINATARIO_DIFERENTE_DO_DECLARANTE',
      'O destinatario do XML nao e o declarante'
    );
  }
  if (semMascara(nota.emitente.cnpj ?? '') === declarante) {
    bloquear(
      ctx,
      nota,
      'NOTA_PROPRIA_DE_ENTRADA',
      'Nota de emissao propria enviada em "entradas": mande em "saidas", que recebe toda ' +
        'nota emitida pela loja (a devolucao de venda com tpNF 0 e escriturada por la)'
    );
  } else if (nota.tipoOperacao !== '1') {
    bloquear(
      ctx,
      nota,
      'NOTA_PROPRIA_DE_ENTRADA',
      'Nota de terceiros com tpNF de entrada (entrada do proprio emitente) esta fora do escopo'
    );
  }
  if (!['1', '4'].includes(nota.finalidade)) {
    bloquear(
      ctx,
      nota,
      'FINALIDADE_FORA_DO_ESCOPO',
      `Nota com finNFe ${nota.finalidade} (complementar, ajuste ou outra) esta fora do escopo`
    );
  }
  if (entrada.dataEntrada < ctx.dataInicial || entrada.dataEntrada > ctx.dataFinal) {
    bloquear(
      ctx,
      nota,
      'DOCUMENTO_FORA_DO_PERIODO',
      `Data de entrada ${entrada.dataEntrada} fora do periodo da escrituracao`
    );
  }
  if (entrada.dataEntrada < nota.dataEmissao) {
    bloquear(
      ctx,
      nota,
      'DATA_DE_ENTRADA_ANTERIOR_A_EMISSAO',
      `Data de entrada ${entrada.dataEntrada} anterior a emissao ${nota.dataEmissao}`,
      'C100',
      'Guia Pratico 3.2.4, C100 campo 11 (p. 67)'
    );
  }
  if (nota.destinoOperacao === '3' || nota.totais.vIICentavos > 0) {
    bloquear(ctx, nota, 'IMPORTACAO_OU_EXPORTACAO', 'Importacao esta fora do escopo');
  }
  if (
    nota.totais.vICMSDesonCentavos > 0 ||
    nota.itens.some((i) => i.impostos.icms.vICMSDesonCentavos > 0)
  ) {
    bloquear(
      ctx,
      nota,
      'ICMS_DESONERADO_SEM_REGRA',
      'Nota com ICMS desonerado: o tratamento do abatimento (VL_ABAT_NT) nao tem regra decidida',
      'C100',
      'Guia Pratico 3.2.4, C100 campo 15 e C170 campo 38 (lidos); regra de AL nao lida'
    );
  }
  if (nota.modalidadeFrete === null || !FRETES_VALIDOS.includes(nota.modalidadeFrete)) {
    bloquear(
      ctx,
      nota,
      'FRETE_INVALIDO',
      `modFrete ${nota.modalidadeFrete ?? 'ausente'} nao serve ao IND_FRT do C100`,
      'C100',
      'Guia Pratico 3.2.4, C100 campo 17 (p. 68)'
    );
  }
}

function escriturarItem(
  ctx: ContextoDaEntrada,
  nota: NotaFiscalLida,
  item: ItemDaNota,
  entrada: EntradaDeTerceirosProps
): ItemEscriturado | null {
  const vinculos = entrada.itens.filter((i) => i.numeroItem === item.numero);
  if (vinculos.length !== 1) {
    bloquear(
      ctx,
      nota,
      'ITEM_SEM_VINCULO',
      `Item ${item.numero} do XML tem ${vinculos.length} vinculos com item da loja (esperado 1)`,
      'C170',
      undefined,
      vinculos.length === 0 ? item.numero : undefined
    );
    return null;
  }
  const vinculo = vinculos[0];
  const ficha = ctx.fichas.get(vinculo.codigoItem);
  if (!ficha) {
    bloquear(
      ctx,
      nota,
      'ITEM_SEM_FICHA',
      `Item ${item.numero}: codigo ${vinculo.codigoItem} sem ficha em "itens" (0200)`,
      'C170'
    );
    return null;
  }
  if (ficha.tipoItem !== vinculo.tipoItem) {
    bloquear(
      ctx,
      nota,
      'TIPO_DO_ITEM_DIVERGENTE',
      `Item ${item.numero}: tipo ${vinculo.tipoItem} na entrada e ${ficha.tipoItem} na ficha ` +
        `do item ${vinculo.codigoItem}`,
      'C170'
    );
    return null;
  }

  const icms = item.impostos.icms;
  const vST = icms.vICMSSTCentavos + icms.vFCPSTCentavos;
  const vIPI = item.impostos.ipi.vIPICentavos;
  const doSimples = ctx.emitente.crt === '1';
  const decidir = doSimples ? decidirEntradaDoSimples : decidirCreditoDeIcms;
  const decisao = decidir({
    cfopEntrada: vinculo.cfopEntrada,
    tipoItem: vinculo.tipoItem,
    cst: icms.cst,
    csosn: icms.csosn,
    vICMSCentavos: icms.vICMSCentavos,
    vSTCentavos: vST
  });
  if (decisao.resultado === 'fora_da_matriz' || decisao.tributacaoDoDeclarante === null) {
    ctx.pendencias.bloquear({
      codigo: 'ITEM_FORA_DA_MATRIZ_DE_CREDITO',
      mensagem:
        `Item ${item.numero} (${vinculo.codigoItem}): ${decisao.motivo} ` +
        `(entrada ${identificacao(nota)})`,
      registro: 'C170',
      referencia: nota.chave,
      fonte: `Matriz de credito versao ${decisao.versao}`
    });
    return null;
  }
  // VL_RED_BC pela tributacao do declarante e com os valores do XML, com ou sem
  // credito (entrada sem credito: NAO CONFIRMADO em fonte). Nota do Simples traz
  // CSOSN, que a regra nao cobre: o campo vai zerado. Loja do Simples nao
  // informa base nem reducao (sem credito, sem debito).
  const reducao =
    icms.csosn === null && !doSimples
      ? reducaoDoItem(nota, item, decisao.tributacaoDoDeclarante, ctx.pendencias)
      : 0;
  if (reducao === null) return null;
  if (decisao.avisar) {
    ctx.pendencias.avisar({
      codigo: 'CREDITO_NAO_APROVEITADO',
      mensagem:
        `Item ${item.numero} (${vinculo.codigoItem}): ${decisao.motivo} ` +
        `(entrada ${identificacao(nota)})`,
      registro: 'C170',
      referencia: nota.chave,
      fonte: `Matriz de credito versao ${decisao.versao}`
    });
  }

  const quantidade = formatarDecimal(item.quantidade, 5);
  if (quantidade === null) {
    bloquear(
      ctx,
      nota,
      'QUANTIDADE_NAO_CABE_NO_CAMPO',
      `Item ${item.numero}: quantidade ${item.quantidade} nao cabe em 5 casas decimais`,
      'C170',
      'NT 2026.001 v1.0, C170 campo 05 (p. 62)'
    );
    return null;
  }
  const unidade = formatarTexto(item.unidade).toUpperCase();
  if (unidade === '' || unidade.length > 6) {
    bloquear(
      ctx,
      nota,
      'UNIDADE_INVALIDA',
      `Item ${item.numero}: unidade "${item.unidade}" nao cabe no campo UNID (6 caracteres)`,
      'C170'
    );
    return null;
  }

  const credita = decisao.resultado === 'credita';
  let aliquota = ALIQUOTA_ZERO;
  if (credita) {
    const soma = aliquotaAnalitica(icms.pICMS, icms.pFCP);
    if (soma === null) {
      bloquear(
        ctx,
        nota,
        'ALIQUOTA_NAO_CABE_NO_CAMPO',
        `Item ${item.numero}: pICMS ${icms.pICMS ?? '0'} + pFCP ${icms.pFCP ?? '0'} nao cabe ` +
          'em 2 casas decimais (ALIQ_ICMS)',
        'C170'
      );
      return null;
    }
    aliquota = soma;
  }

  return {
    numero: item.numero,
    codigoItem: vinculo.codigoItem,
    quantidade,
    unidade,
    // ST (com FCP-ST) e IPI sem credito integram o valor do item:
    // Guia Pratico 3.2.4, C100, resposta 3 (p. 69).
    valorItemCentavos: item.vProdCentavos + vST + vIPI,
    descontoCentavos: item.vDescCentavos,
    cst: `${icms.origem}${decisao.tributacaoDoDeclarante}`,
    cfop: vinculo.cfopEntrada,
    baseCentavos: credita ? icms.vBCCentavos : 0,
    aliquota,
    icmsCentavos: credita ? icms.vICMSCentavos + icms.vFCPCentavos : 0,
    reducaoCentavos: reducao,
    decisao
  };
}

/**
 * CFOP de entrada 1.xxx (operacao interna) com fornecedor de outra UF, ou 2.xxx
 * (interestadual) com fornecedor da UF do declarante: so avisa; o CFOP e
 * escolha da loja e vai para o arquivo como veio.
 */
function avisarCfopIncoerenteComAUf(
  ctx: ContextoDaEntrada,
  nota: NotaFiscalLida,
  entrada: EntradaDeTerceirosProps
): void {
  const ufDoFornecedor = (nota.emitente.uf ?? '').toUpperCase();
  const ufDoDeclarante = ctx.emitente.uf.toUpperCase();
  if (ufDoFornecedor === '') return;
  const esperado = ufDoFornecedor === ufDoDeclarante ? '1' : '2';
  const incoerentes = entrada.itens.filter(
    (v) => /^[12]/.test(v.cfopEntrada) && !v.cfopEntrada.startsWith(esperado)
  );
  if (incoerentes.length === 0) return;
  ctx.pendencias.avisar({
    codigo: 'CFOP_INCOERENTE_COM_A_UF',
    mensagem:
      `Fornecedor de ${ufDoFornecedor} e declarante de ${ufDoDeclarante}: esperado CFOP ` +
      `${esperado}.xxx (${esperado === '1' ? 'operacao interna' : 'interestadual'}), mas ` +
      incoerentes.map((v) => `o item ${v.numeroItem} esta com ${v.cfopEntrada}`).join(', ') +
      ` (entrada ${identificacao(nota)})`,
    registro: 'C170',
    referencia: nota.chave,
    fonte:
      'Tabela de CFOP do Convenio s/n de 1970 (Ajuste SINIEF 07/01): grupos 1.000 (entradas ' +
      'do Estado) e 2.000 (de outros Estados). Tabela citada pelo Guia Pratico 3.2.4, C170 ' +
      'campo 11 (p. 82); o texto da tabela nao foi lido pela lib'
  });
}

/**
 * Escritura uma NF-e 55 de terceiros: C100 + C170 + C190, sob o enfoque do
 * declarante (Guia 3.2.4, C100, p. 62 e 69; C170, p. 80-86). Base, aliquota e
 * imposto so aparecem quando ha credito; o credito e o destacado no XML.
 */
export function escriturarEntrada(
  nota: NotaFiscalLida,
  entrada: EntradaDeTerceirosProps,
  ctx: ContextoDaEntrada
): DocumentoEscriturado | null {
  const antes = ctx.pendencias.bloqueantes.length;
  validarNota(ctx, nota, entrada);

  const sobrando = entrada.itens.filter((v) => !nota.itens.some((i) => i.numero === v.numeroItem));
  if (sobrando.length > 0) {
    bloquear(
      ctx,
      nota,
      'ITEM_SEM_VINCULO',
      `Vinculo para item que nao existe no XML: ${sobrando.map((v) => v.numeroItem).join(', ')}`,
      'C170'
    );
  }

  const itens: ItemEscriturado[] = [];
  const analitico = new Analitico();
  let fcpCreditado = 0;
  for (const item of nota.itens) {
    const escriturado = escriturarItem(ctx, nota, item, entrada);
    if (escriturado === null) continue;
    itens.push(escriturado);
    const credita = escriturado.decisao.resultado === 'credita';
    const linha = analitico.linha(escriturado.cst, escriturado.cfop, escriturado.aliquota);
    linha.valorOperacaoCentavos +=
      escriturado.valorItemCentavos +
      item.vFreteCentavos +
      item.vSegCentavos +
      item.vOutroCentavos -
      item.vDescCentavos;
    linha.baseCentavos += escriturado.baseCentavos;
    linha.icmsCentavos += escriturado.icmsCentavos;
    linha.reducaoCentavos += escriturado.reducaoCentavos;
    if (credita) {
      linha.fcpCentavos += item.impostos.icms.vFCPCentavos;
      fcpCreditado += item.impostos.icms.vFCPCentavos;
    }
  }

  const t = nota.totais;
  const mercadoria = t.vProdCentavos + t.vSTCentavos + t.vFCPSTCentavos + t.vIPICentavos;
  const somaDosItens = itens.reduce((soma, i) => soma + i.valorItemCentavos, 0);
  if (itens.length === nota.itens.length && somaDosItens !== mercadoria) {
    bloquear(
      ctx,
      nota,
      'TOTAL_DO_XML_DIFERENTE_DOS_ITENS',
      `Soma do valor dos itens (${somaDosItens} centavos) diferente do total do XML ` +
        `(vProd + vST + vFCPST + vIPI = ${mercadoria} centavos)`,
      'C100',
      'Guia Pratico 3.2.4, C100 campo 16 (p. 68)'
    );
  }

  if (itens.length === nota.itens.length) {
    conferirReducaoDasLinhas(nota, analitico.ordenadas(), ctx.pendencias);
  }

  avisarCfopIncoerenteComAUf(ctx, nota, entrada);

  let codigoParticipante: string | null = null;
  const fornecedor = participanteDaNota(nota.emitente, 'Emitente', nota, ctx.pendencias);
  if (ctx.pendencias.bloqueantes.length > antes || fornecedor === null) return null;
  codigoParticipante = ctx.participantes.registrar(fornecedor, entrada.dataEntrada);

  return {
    operacao: 'entrada',
    emissaoPropria: false,
    cancelado: false,
    nota,
    codigoParticipante,
    dataDocumento: nota.dataEmissao,
    dataEntradaSaida: entrada.dataEntrada,
    indicadorPagamento: indicadorDePagamento(nota),
    indicadorFrete: nota.modalidadeFrete ?? '9',
    valorDocumentoCentavos: t.vNFCentavos,
    descontoCentavos: t.vDescCentavos,
    abatimentoCentavos: 0,
    mercadoriaCentavos: mercadoria,
    freteCentavos: t.vFreteCentavos,
    seguroCentavos: t.vSegCentavos,
    outrasDespesasCentavos: t.vOutroCentavos,
    baseCentavos: itens.reduce((soma, i) => soma + i.baseCentavos, 0),
    icmsCentavos: itens.reduce((soma, i) => soma + i.icmsCentavos, 0),
    baseSTCentavos: 0,
    icmsSTCentavos: 0,
    ipiCentavos: 0,
    pisCentavos: null,
    cofinsCentavos: null,
    pisSTCentavos: null,
    cofinsSTCentavos: null,
    itens,
    analiticos: analitico.ordenadas(),
    fcpParaOFundoCentavos: fcpCreditado
  };
}
