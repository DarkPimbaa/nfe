import { aliquotaAnalitica } from '@sped/application/aliquota-analitica';
import { Pendencias } from '@sped/application/Pendencias';
import { CadastroDeParticipantes } from '@sped/application/participantes';
import { EmitenteProps } from '@sped/domain/entrada';
import {
  CST_MONOFASICO_COBRADO_ANTES,
  VERSAO_MATRIZ_CREDITO,
  decidirCreditoDeIcms,
  decidirEntradaDoSimples,
  ehCfopDeDevolucaoDeVenda
} from '@sped/domain/matriz-credito';
import { ItemDaNota, NotaFiscalLida } from '@sped/domain/nota-fiscal';
import { semMascara } from '@sped/shared/formato';
import { formatarCentavos } from '@sped/shared/decimal';
import { Analitico } from './analitico';
import {
  FRETES_VALIDOS,
  identificacao,
  indicadorDePagamento,
  participanteDaNota,
  validarNotaEmProducao
} from './comum';
import { conferirReducaoDasLinhas, reducaoDoItem } from './reducao';
import { DocumentoEscriturado } from './tipos';

/** Tributacoes (2 digitos) que o gerador sabe escriturar na saida. */
const CST_DE_SAIDA_ACEITOS = [
  '00',
  '20',
  '40',
  '41',
  '50',
  '51',
  '60',
  CST_MONOFASICO_COBRADO_ANTES,
  '90'
];
const CST_COM_ST = ['10', '30', '70'];

/** C191 (Guia 3.2.4, p. 108-109): CST que admitem cada campo. */
const CST_COM_FCP_PROPRIO = ['00', '10', '20', '51', '70', '90'];
const CST_COM_FCP_RETIDO = ['60', '500'];

/**
 * CSOSN que o gerador escritura na saida da loja do Simples: nenhum deles tem
 * base nem imposto no documento. O 900 pode ter e fica fora; 201, 202 e 203
 * sao ST retida pela loja (ST_RETIDA_NA_SAIDA).
 */
const CSOSN_DE_SAIDA_ACEITOS = ['101', '102', '103', '300', '400', '500'];
const CSOSN_COM_ST = ['201', '202', '203'];

/** Devolucao de venda na loja do Simples: sem credito, com ou sem ST. */
const CFOP_DEVOLUCAO_NO_SIMPLES = ['1202', '2202', '1411', '2411', '1661', '1662'];

/**
 * A nota de emissao propria nao tem vinculo com a ficha do item (nao ha C170).
 * Na linha de devolucao de venda a matriz nao consulta o tipo do item; o valor
 * abaixo so preenche o campo que a funcao exige.
 */
const TIPO_DO_ITEM_NA_DEVOLUCAO = '00';

export type ContextoDaSaida = {
  readonly emitente: EmitenteProps;
  readonly dataInicial: string;
  readonly dataFinal: string;
  readonly participantes: CadastroDeParticipantes;
  readonly pendencias: Pendencias;
};

function bloquear(
  ctx: ContextoDaSaida,
  nota: NotaFiscalLida,
  codigo: string,
  mensagem: string,
  fonte?: string
): void {
  ctx.pendencias.bloquear({
    codigo,
    mensagem: `${mensagem} (${identificacao(nota)})`,
    registro: 'C100',
    referencia: nota.chave,
    fonte
  });
}

/** CST_ICMS da linha: CSOSN puro no Simples (Guia, C170 campo 10, p. 82); senao origem + CST. */
function cstDaLinha(item: ItemDaNota): string {
  const icms = item.impostos.icms;
  return icms.csosn ?? `${icms.origem}${icms.cst ?? ''}`;
}

/**
 * Item sem CSOSN na nota da loja do Simples. O monofasico cobrado antes usa CST
 * em qualquer regime (NT 2023.001 v1.60, N12-20): nao e nota de outro regime.
 */
function semCodigoDoSimples(item: ItemDaNota): boolean {
  const { cst, csosn } = item.impostos.icms;
  return csosn === null && cst !== CST_MONOFASICO_COBRADO_ANTES;
}

function ehDevolucaoAceita(ctx: ContextoDaSaida, cfop: string): boolean {
  return ctx.emitente.crt === '1'
    ? CFOP_DEVOLUCAO_NO_SIMPLES.includes(cfop)
    : ehCfopDeDevolucaoDeVenda(cfop);
}

function valorDaOperacao(item: ItemDaNota): number {
  const icms = item.impostos.icms;
  return (
    item.vProdCentavos +
    item.vFreteCentavos +
    item.vSegCentavos +
    item.vOutroCentavos +
    icms.vICMSSTCentavos +
    icms.vFCPSTCentavos +
    item.impostos.ipi.vIPICentavos +
    // IPI devolvido ao fornecedor: soma no vNF, entao soma aqui tambem para o
    // VL_DOC do C100 fechar com os C190 (o Guia nao diz onde ele vai).
    item.impostos.ipi.vIPIDevolCentavos -
    item.vDescCentavos
  );
}

/**
 * Operacoes de emissao propria que o gerador nao sabe apurar: cada uma vira
 * bloqueio proprio. Da nota com tpNF de entrada so passa a devolucao de venda
 * (NF-e 55 com todos os itens no CFOP 1.202 ou 2.202).
 */
function validarOperacao(ctx: ContextoDaSaida, nota: NotaFiscalLida, devolucao: boolean): void {
  const t = nota.totais;
  const rotulo = devolucao ? 'Devolucao de venda de emissao propria' : 'Saida';

  if (devolucao) {
    const fora = nota.itens.filter((i) => !ehDevolucaoAceita(ctx, i.cfop));
    if (nota.modelo !== '55' || fora.length > 0) {
      bloquear(
        ctx,
        nota,
        'NOTA_PROPRIA_DE_ENTRADA',
        'Nota de emissao propria com tpNF de entrada so e escriturada quando e devolucao de ' +
          'venda (NF-e 55 com todos os itens no CFOP 1202 ou 2202; no gas de cozinha, 1661 ou 1662)' +
          (fora.length > 0
            ? `; fora disso: ${fora.map((i) => `item ${i.numero} com CFOP ${i.cfop}`).join(', ')}`
            : `; modelo ${nota.modelo}`)
      );
    }
  }
  if (!['1', '4'].includes(nota.finalidade)) {
    bloquear(
      ctx,
      nota,
      'FINALIDADE_FORA_DO_ESCOPO',
      `Nota com finNFe ${nota.finalidade} (complementar, ajuste ou outra) esta fora do escopo`
    );
  }
  if (nota.destinoOperacao === '3' || nota.itens.some((i) => /^[37]/.test(i.cfop))) {
    bloquear(
      ctx,
      nota,
      'IMPORTACAO_OU_EXPORTACAO',
      'Operacao com o exterior (CFOP 3.xxx/7.xxx ou idDest 3) esta fora do escopo'
    );
  }
  const cfopInvalido = devolucao
    ? undefined
    : nota.itens.find((i) =>
        nota.modelo === '65' ? !i.cfop.startsWith('5') : !/^[567]/.test(i.cfop)
      );
  if (cfopInvalido) {
    bloquear(
      ctx,
      nota,
      'CFOP_INVALIDO_NA_SAIDA',
      `CFOP ${cfopInvalido.cfop} no item ${cfopInvalido.numero} nao e de saida` +
        (nota.modelo === '65' ? ' interna (NFC-e so admite CFOP iniciado em 5)' : ''),
      'Guia Pratico 3.2.4, C190 campo 03 (p. 107)'
    );
  }
  if (ctx.emitente.crt === '1') {
    const outroCrt = nota.regimeEmitente !== null && nota.regimeEmitente !== '1';
    if (outroCrt || nota.itens.some((i) => semCodigoDoSimples(i))) {
      bloquear(
        ctx,
        nota,
        'NOTA_DE_OUTRO_REGIME',
        `Nota emitida com CRT ${nota.regimeEmitente ?? 'ausente'}, e a loja esta como Simples ` +
          'Nacional: o mes mistura regimes'
      );
    }
  } else if (nota.itens.some((i) => i.impostos.icms.csosn !== null)) {
    bloquear(
      ctx,
      nota,
      'EMITENTE_DO_SIMPLES',
      'Nota de emissao propria com CSOSN, e a loja esta como regime normal'
    );
  }
  // Na devolucao, a substituicao tributaria e decidida pela matriz, item a item.
  const comST =
    !devolucao &&
    (t.vSTCentavos > 0 ||
      t.vFCPSTCentavos > 0 ||
      nota.itens.some((i) => {
        const icms = i.impostos.icms;
        return (
          icms.vICMSSTCentavos > 0 ||
          icms.vFCPSTCentavos > 0 ||
          (icms.cst !== null && CST_COM_ST.includes(icms.cst)) ||
          (icms.csosn !== null && CSOSN_COM_ST.includes(icms.csosn))
        );
      }));
  if (comST) {
    bloquear(
      ctx,
      nota,
      'ST_RETIDA_NA_SAIDA',
      'Saida com ICMS-ST retido pela loja (substituta tributaria, E200) esta fora do escopo'
    );
  }
  const comDifal =
    t.vICMSUFDestCentavos > 0 ||
    t.vFCPUFDestCentavos > 0 ||
    nota.itens.some((i) => i.impostos.difal !== null);
  if (comDifal) {
    bloquear(
      ctx,
      nota,
      'DIFAL_DE_SAIDA',
      `${rotulo} com ICMS de UF de destino (grupo ICMSUFDest; C101 e E300) esta fora do escopo`
    );
  }
  if (t.vIPICentavos > 0 || nota.itens.some((i) => i.impostos.ipi.vIPICentavos > 0)) {
    bloquear(ctx, nota, 'IPI_NA_SAIDA', `${rotulo} com IPI destacado esta fora do escopo`);
  }
  if (t.vIICentavos > 0) {
    bloquear(ctx, nota, 'IMPORTACAO_OU_EXPORTACAO', 'Nota com imposto de importacao');
  }
  if (t.vICMSDesonCentavos > 0 || nota.itens.some((i) => i.impostos.icms.vICMSDesonCentavos > 0)) {
    bloquear(
      ctx,
      nota,
      'ICMS_DESONERADO_SEM_REGRA',
      'Nota com ICMS desonerado: o tratamento do abatimento (VL_ABAT_NT) nao tem regra decidida',
      'Guia Pratico 3.2.4, C100 campo 15 e C190 campo 05 (lidos); regra de AL nao lida'
    );
  }
  // A lista de CST e da saida; na devolucao vale a matriz de credito.
  for (const item of devolucao ? [] : nota.itens) {
    const { cst, csosn } = item.impostos.icms;
    if (csosn !== null && ![...CSOSN_DE_SAIDA_ACEITOS, ...CSOSN_COM_ST].includes(csosn)) {
      bloquear(
        ctx,
        nota,
        'CSOSN_SEM_REGRA_NA_SAIDA',
        `Item ${item.numero} com CSOSN ${csosn}: tributacao sem regra de escrituracao nesta versao`
      );
    }
    if (cst === null || CST_COM_ST.includes(cst)) continue;
    const icms = item.impostos.icms;
    if (
      cst === CST_MONOFASICO_COBRADO_ANTES &&
      icms.vBCCentavos +
        icms.vICMSCentavos +
        icms.vFCPCentavos +
        icms.vICMSSTCentavos +
        icms.vFCPSTCentavos >
        0
    ) {
      bloquear(
        ctx,
        nota,
        'MONOFASICO_COM_ICMS_DESTACADO',
        `Item ${item.numero} com CST 61 (ICMS cobrado anteriormente) e ICMS proprio ou ST destacado`,
        'Nota Orientativa EFD ICMS/IPI 01/2023 v1.5: base, aliquota e imposto zerados no C190'
      );
    }
    if (!CST_DE_SAIDA_ACEITOS.includes(cst)) {
      bloquear(
        ctx,
        nota,
        'CST_SEM_REGRA_NA_SAIDA',
        `Item ${item.numero} com CST ${cst}: tributacao sem regra de escrituracao nesta versao`
      );
    }
  }
  if (nota.modalidadeFrete === null || !FRETES_VALIDOS.includes(nota.modalidadeFrete)) {
    bloquear(
      ctx,
      nota,
      'FRETE_INVALIDO',
      `modFrete ${nota.modalidadeFrete ?? 'ausente'} nao serve ao IND_FRT do C100`,
      'Guia Pratico 3.2.4, C100 campo 17 (p. 68)'
    );
  }
}

/**
 * Item da devolucao de venda emitida pela loja: mesma linha que a matriz da ao
 * CFOP 1.202/2.202 de terceiros (sem credito, com aviso). Base, aliquota e
 * imposto ficam zerados; o VL_RED_BC segue a regra da reducao de base.
 */
function escriturarItemDevolvido(
  ctx: ContextoDaSaida,
  nota: NotaFiscalLida,
  item: ItemDaNota,
  analitico: Analitico
): void {
  const icms = item.impostos.icms;
  const doSimples = ctx.emitente.crt === '1';
  const decidir = doSimples ? decidirEntradaDoSimples : decidirCreditoDeIcms;
  const decisao = decidir({
    cfopEntrada: item.cfop,
    tipoItem: TIPO_DO_ITEM_NA_DEVOLUCAO,
    cst: icms.cst,
    csosn: icms.csosn,
    vICMSCentavos: icms.vICMSCentavos,
    vSTCentavos: icms.vICMSSTCentavos + icms.vFCPSTCentavos
  });
  const tributacao = decisao.tributacaoDoDeclarante;
  const esperada = doSimples ? 'DECLARANTE_DO_SIMPLES' : 'DEVOLUCAO_DE_VENDA';
  if (decisao.linha !== esperada || tributacao === null) {
    ctx.pendencias.bloquear({
      codigo: 'ITEM_FORA_DA_MATRIZ_DE_CREDITO',
      mensagem:
        `Item ${item.numero}: devolucao de venda (CFOP ${item.cfop}) com substituicao ` +
        'tributaria ou sem CST nao esta na matriz de credito ' +
        `(devolucao de emissao propria, ${identificacao(nota)})`,
      registro: 'C190',
      referencia: nota.chave,
      fonte: `Matriz de credito versao ${VERSAO_MATRIZ_CREDITO}`
    });
    return;
  }
  const reducao = doSimples ? 0 : reducaoDoItem(nota, item, tributacao, ctx.pendencias);
  if (reducao === null) return;
  if (decisao.avisar) {
    ctx.pendencias.avisar({
      codigo: 'CREDITO_NAO_APROVEITADO',
      mensagem:
        `Item ${item.numero}: ${decisao.motivo} ` +
        `(devolucao de emissao propria, ${identificacao(nota)})`,
      registro: 'C190',
      referencia: nota.chave,
      fonte: `Matriz de credito versao ${decisao.versao}`
    });
  }
  const linha = analitico.linha(`${icms.origem}${tributacao}`, item.cfop, formatarCentavos(0));
  linha.valorOperacaoCentavos += valorDaOperacao(item);
  linha.reducaoCentavos += reducao;
}

/**
 * Escritura uma NF-e 55 ou NFC-e 65 de emissao propria: C100 + C190 (+ C191),
 * nunca C170 (Guia 3.2.4, C100, excecoes 2 e 9, p. 63-64). Valores sempre do
 * XML autorizado. Devolve null quando a nota gerou pendencia bloqueante.
 *
 * A nota com tpNF 0 e entrada de emissao propria (IND_OPER 0, IND_EMIT 0; Guia
 * 3.2.4, C100 campo 02, p. 66): so a devolucao de venda e escriturada, sem
 * credito e sem C191.
 */
export function escriturarSaida(
  nota: NotaFiscalLida,
  cancelada: boolean,
  ctx: ContextoDaSaida
): DocumentoEscriturado | null {
  const antes = ctx.pendencias.bloqueantes.length;
  if (!['55', '65'].includes(nota.modelo)) {
    bloquear(ctx, nota, 'MODELO_FORA_DO_ESCOPO', `Modelo ${nota.modelo} esta fora do escopo`);
    return null;
  }
  validarNotaEmProducao(nota, ctx.pendencias, !cancelada);
  if (semMascara(nota.emitente.cnpj ?? '') !== semMascara(ctx.emitente.cnpj)) {
    bloquear(
      ctx,
      nota,
      'EMITENTE_DIFERENTE_DO_DECLARANTE',
      'Nota enviada como emissao propria, mas o emitente do XML nao e o declarante'
    );
  }
  if (nota.dataEmissao < ctx.dataInicial || nota.dataEmissao > ctx.dataFinal) {
    bloquear(
      ctx,
      nota,
      'DOCUMENTO_FORA_DO_PERIODO',
      `Data de emissao ${nota.dataEmissao} fora do periodo da escrituracao`
    );
  }

  const devolucao = nota.tipoOperacao !== '1';
  const base = {
    operacao: devolucao ? ('entrada' as const) : ('saida' as const),
    emissaoPropria: true,
    nota,
    dataDocumento: nota.dataEmissao,
    dataEntradaSaida: nota.dataEmissao,
    indicadorPagamento: '',
    indicadorFrete: '',
    valorDocumentoCentavos: 0,
    descontoCentavos: 0,
    abatimentoCentavos: 0,
    mercadoriaCentavos: 0,
    freteCentavos: 0,
    seguroCentavos: 0,
    outrasDespesasCentavos: 0,
    baseCentavos: 0,
    icmsCentavos: 0,
    baseSTCentavos: null,
    icmsSTCentavos: null,
    ipiCentavos: null,
    pisCentavos: null,
    cofinsCentavos: null,
    pisSTCentavos: null,
    cofinsSTCentavos: null,
    itens: [],
    analiticos: [],
    fcpParaOFundoCentavos: 0
  };

  if (cancelada) {
    if (ctx.pendencias.bloqueantes.length > antes) return null;
    return { ...base, cancelado: true, codigoParticipante: null };
  }

  validarOperacao(ctx, nota, devolucao);

  let codigoParticipante: string | null = null;
  if (nota.modelo === '55') {
    if (nota.destinatario === null) {
      bloquear(ctx, nota, 'DESTINATARIO_AUSENTE', 'NF-e modelo 55 sem destinatario no XML');
    } else {
      const dados = participanteDaNota(nota.destinatario, 'Destinatario', nota, ctx.pendencias);
      if (dados !== null && ctx.pendencias.bloqueantes.length === antes) {
        codigoParticipante = ctx.participantes.registrar(dados, nota.dataEmissao);
      }
    }
  }

  const analitico = new Analitico();
  let fcp = 0;
  for (const item of nota.itens) {
    if (devolucao) {
      if (ehDevolucaoAceita(ctx, item.cfop)) escriturarItemDevolvido(ctx, nota, item, analitico);
      continue;
    }
    const icms = item.impostos.icms;
    const tributacao = icms.cst ?? icms.csosn ?? '';
    const aliquota = aliquotaAnalitica(icms.pICMS, icms.pFCP);
    if (aliquota === null) {
      bloquear(
        ctx,
        nota,
        'ALIQUOTA_NAO_CABE_NO_CAMPO',
        `Item ${item.numero}: pICMS ${icms.pICMS ?? '0'} + pFCP ${icms.pFCP ?? '0'} nao cabe em ` +
          '2 casas decimais (ALIQ_ICMS do C190)',
        'NT 2026.001 v1.0, C190 campo 04 (p. 70): N 006, 2 decimais'
      );
      continue;
    }
    if (icms.vFCPCentavos > 0 && !CST_COM_FCP_PROPRIO.includes(tributacao)) {
      bloquear(
        ctx,
        nota,
        'FCP_INCOMPATIVEL_COM_O_CST',
        `Item ${item.numero}: vFCP com CST ${tributacao}, que nao admite VL_FCP_OP no C191`,
        'Guia Pratico 3.2.4, C191 campo 02 (p. 108)'
      );
    }
    if (icms.vFCPSTRetCentavos > 0 && !CST_COM_FCP_RETIDO.includes(tributacao)) {
      bloquear(
        ctx,
        nota,
        'FCP_INCOMPATIVEL_COM_O_CST',
        `Item ${item.numero}: vFCPSTRet com CST ${tributacao}, que nao admite VL_FCP_RET no C191`,
        'Guia Pratico 3.2.4, C191 campo 04 (p. 109)'
      );
    }
    const reducao = reducaoDoItem(nota, item, tributacao, ctx.pendencias);
    if (reducao === null) continue;
    const linha = analitico.linha(cstDaLinha(item), item.cfop, aliquota);
    linha.valorOperacaoCentavos += valorDaOperacao(item);
    linha.baseCentavos += icms.vBCCentavos;
    linha.reducaoCentavos += reducao;
    linha.icmsCentavos += icms.vICMSCentavos + icms.vFCPCentavos;
    linha.fcpCentavos += icms.vFCPCentavos;
    linha.fcpRetidoCentavos += icms.vFCPSTRetCentavos;
    fcp += icms.vFCPCentavos;
  }
  if (ctx.pendencias.bloqueantes.length === antes) {
    conferirReducaoDasLinhas(nota, analitico.ordenadas(), ctx.pendencias);
  }

  if (ctx.pendencias.bloqueantes.length > antes) return null;

  const t = nota.totais;
  const nfce = nota.modelo === '65';
  const semContribuicoes = nfce || ctx.emitente.entregaEfdContribuicoes;
  const saida = nota.dataSaidaEntrada;
  const dataEntradaSaida =
    saida !== null && saida >= nota.dataEmissao && saida <= ctx.dataFinal
      ? saida
      : nota.dataEmissao;

  return {
    ...base,
    cancelado: false,
    codigoParticipante,
    dataEntradaSaida,
    indicadorPagamento: indicadorDePagamento(nota),
    indicadorFrete: nota.modalidadeFrete ?? '9',
    valorDocumentoCentavos: t.vNFCentavos,
    descontoCentavos: t.vDescCentavos,
    mercadoriaCentavos: t.vProdCentavos,
    freteCentavos: t.vFreteCentavos,
    seguroCentavos: t.vSegCentavos,
    outrasDespesasCentavos: t.vOutroCentavos,
    // Devolucao de venda: sem credito, base e imposto zerados, como nas entradas
    // de terceiros sem credito; PIS/COFINS de entrada ficam vazios.
    baseCentavos: devolucao ? 0 : t.vBCCentavos,
    icmsCentavos: devolucao ? 0 : t.vICMSCentavos + t.vFCPCentavos,
    baseSTCentavos: nfce ? null : 0,
    icmsSTCentavos: nfce ? null : 0,
    ipiCentavos: nfce ? null : 0,
    pisCentavos: semContribuicoes || devolucao ? null : t.vPISCentavos,
    cofinsCentavos: semContribuicoes || devolucao ? null : t.vCOFINSCentavos,
    pisSTCentavos: null,
    cofinsSTCentavos: null,
    analiticos: analitico.ordenadas(),
    fcpParaOFundoCentavos: fcp
  };
}
