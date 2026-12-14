import { aliquotaAnalitica } from '@sped/application/aliquota-analitica';
import { Pendencias } from '@sped/application/Pendencias';
import { CadastroDeParticipantes } from '@sped/application/participantes';
import { EmitenteProps } from '@sped/domain/entrada';
import { ItemDaNota, NotaFiscalLida } from '@sped/domain/nota-fiscal';
import { semMascara } from '@sped/shared/formato';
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
const CST_DE_SAIDA_ACEITOS = ['00', '20', '40', '41', '50', '51', '60', '90'];
const CST_COM_ST = ['10', '30', '70'];

/** C191 (Guia 3.2.4, p. 108-109): CST que admitem cada campo. */
const CST_COM_FCP_PROPRIO = ['00', '10', '20', '51', '70', '90'];
const CST_COM_FCP_RETIDO = ['60'];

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

function valorDaOperacao(item: ItemDaNota): number {
  const icms = item.impostos.icms;
  return (
    item.vProdCentavos +
    item.vFreteCentavos +
    item.vSegCentavos +
    item.vOutroCentavos +
    icms.vICMSSTCentavos +
    icms.vFCPSTCentavos +
    item.impostos.ipi.vIPICentavos -
    item.vDescCentavos
  );
}

/** Operacoes de saida que o gerador nao sabe apurar: cada uma vira bloqueio proprio. */
function validarOperacao(ctx: ContextoDaSaida, nota: NotaFiscalLida): boolean {
  const antes = ctx.pendencias.bloqueantes.length;
  const t = nota.totais;

  if (nota.tipoOperacao !== '1') {
    bloquear(
      ctx,
      nota,
      'NOTA_PROPRIA_DE_ENTRADA',
      'Nota de emissao propria com tpNF de entrada esta fora do escopo'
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
  if (nota.destinoOperacao === '3' || nota.itens.some((i) => /^[37]/.test(i.cfop))) {
    bloquear(
      ctx,
      nota,
      'IMPORTACAO_OU_EXPORTACAO',
      'Operacao com o exterior (CFOP 3.xxx/7.xxx ou idDest 3) esta fora do escopo'
    );
  }
  const cfopInvalido = nota.itens.find((i) =>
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
  if (nota.itens.some((i) => i.impostos.icms.csosn !== null)) {
    bloquear(
      ctx,
      nota,
      'EMITENTE_DO_SIMPLES',
      'Nota de emissao propria com CSOSN: Simples Nacional esta fora do escopo'
    );
  }
  const comST =
    t.vSTCentavos > 0 ||
    t.vFCPSTCentavos > 0 ||
    nota.itens.some((i) => {
      const icms = i.impostos.icms;
      return (
        icms.vICMSSTCentavos > 0 ||
        icms.vFCPSTCentavos > 0 ||
        (icms.cst !== null && CST_COM_ST.includes(icms.cst))
      );
    });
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
      'Saida com ICMS de UF de destino (grupo ICMSUFDest; C101 e E300) esta fora do escopo'
    );
  }
  if (t.vIPICentavos > 0 || nota.itens.some((i) => i.impostos.ipi.vIPICentavos > 0)) {
    bloquear(ctx, nota, 'IPI_NA_SAIDA', 'Saida com IPI destacado esta fora do escopo');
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
  for (const item of nota.itens) {
    const cst = item.impostos.icms.cst;
    if (cst === null || CST_COM_ST.includes(cst)) continue;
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
  return ctx.pendencias.bloqueantes.length === antes;
}

/**
 * Escritura uma NF-e 55 ou NFC-e 65 de emissao propria: C100 + C190 (+ C191),
 * nunca C170 (Guia 3.2.4, C100, excecoes 2 e 9, p. 63-64). Valores sempre do
 * XML autorizado. Devolve null quando a nota gerou pendencia bloqueante.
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

  const base = {
    operacao: 'saida' as const,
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

  validarOperacao(ctx, nota);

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
    const linha = analitico.linha(`${icms.origem}${tributacao}`, item.cfop, aliquota);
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
    baseCentavos: t.vBCCentavos,
    icmsCentavos: t.vICMSCentavos + t.vFCPCentavos,
    baseSTCentavos: nfce ? null : 0,
    icmsSTCentavos: nfce ? null : 0,
    ipiCentavos: nfce ? null : 0,
    pisCentavos: semContribuicoes ? null : t.vPISCentavos,
    cofinsCentavos: semContribuicoes ? null : t.vCOFINSCentavos,
    pisSTCentavos: null,
    cofinsSTCentavos: null,
    analiticos: analitico.ordenadas(),
    fcpParaOFundoCentavos: fcp
  };
}
