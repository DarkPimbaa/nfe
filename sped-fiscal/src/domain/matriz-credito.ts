/**
 * Matriz de credito do ICMS das entradas: as de terceiros e a devolucao de
 * venda emitida pela propria loja (NF-e 55 com tpNF 0 e CFOP 1.202/2.202), que
 * recebe a mesma linha DEVOLUCAO_DE_VENDA.
 *
 * Funcao PURA e VERSIONADA: recebe os fatos do item (CFOP de entrada, tipo do
 * item, CST/CSOSN e imposto destacado do XML) e devolve se credita, por que,
 * e qual tributacao vai no CST "sob o enfoque do declarante". O credito e
 * sempre zero ou o destacado no XML; nada e recalculado aqui.
 *
 * Fonte das linhas: plano da EFD do ERP, secao 3 (parecer do consultor fiscal
 * de 14/12/2026) e decisoes do dono da mesma data. Fonte do CST do declarante:
 * Guia Pratico da EFD ICMS/IPI 3.2.4, registro C170, campo 10 (p. 82).
 *
 * Toda mudanca de linha exige nova versao.
 */
export const VERSAO_MATRIZ_CREDITO = '2026.12.14-1';

export type LinhaDaMatriz =
  | 'REVENDA_TRIBUTADA'
  | 'REVENDA_SEM_ICMS_DESTACADO'
  | 'REVENDA_SEM_TRIBUTACAO'
  | 'FORNECEDOR_DO_SIMPLES'
  | 'BONIFICACAO_OU_OUTRAS_ENTRADAS'
  | 'DEVOLUCAO_DE_VENDA'
  | 'ST_LOJA_SUBSTITUIDA'
  | 'FORA_DA_MATRIZ';

export type FatosDoItemDeEntrada = {
  readonly cfopEntrada: string;
  /** TIPO_ITEM da ficha (00 = mercadoria para revenda). */
  readonly tipoItem: string;
  /** CST de 2 digitos do fornecedor, ou null. */
  readonly cst: string | null;
  /** CSOSN do fornecedor do Simples, ou null. */
  readonly csosn: string | null;
  readonly vICMSCentavos: number;
  /** ICMS-ST destacado no item, somado ao FCP-ST. */
  readonly vSTCentavos: number;
};

export type DecisaoDeCredito = {
  readonly versao: string;
  readonly linha: LinhaDaMatriz;
  readonly resultado: 'credita' | 'nao_credita' | 'fora_da_matriz';
  readonly motivo: string;
  /** Sai aviso de credito nao aproveitado? */
  readonly avisar: boolean;
  /**
   * Dois ultimos digitos do CST sob o enfoque do declarante (a origem vem do
   * XML). null quando o item esta fora da matriz.
   */
  readonly tributacaoDoDeclarante: string | null;
};

const CFOP_REVENDA = ['1102', '2102'];
const CFOP_REVENDA_COM_ST = ['1403', '2403'];
const CFOP_BONIFICACAO_OU_OUTRAS = ['1910', '2910', '1949', '2949'];
const CFOP_DEVOLUCAO_DE_VENDA = ['1202', '2202'];

/** O CFOP e de devolucao de venda de mercadoria de terceiros (1.202 ou 2.202)? */
export function ehCfopDeDevolucaoDeVenda(cfop: string): boolean {
  return CFOP_DEVOLUCAO_DE_VENDA.includes(cfop);
}

const CST_TRIBUTADO = ['00', '20'];
const CST_SEM_TRIBUTACAO = ['40', '41', '50', '51', '90'];
const CST_COM_ST = ['10', '30', '60', '70'];
const CSOSN_COM_ST = ['201', '202', '203', '500'];

/**
 * Tributacao usada quando o fornecedor e do Simples (a nota traz CSOSN, que
 * nao existe na tabela do Convenio s/n de 1970). O Guia manda informar o CST
 * do Convenio sob o enfoque do declarante e da "90" como exemplo de aquisicao
 * sem credito; a conversao CSOSN -> CST nao tem regra lida. DUVIDA EM ABERTO.
 */
export const TRIBUTACAO_DE_ENTRADA_DO_SIMPLES = '90';

/** Tributacao da entrada com ICMS retido por ST (Guia, C170 campo 10, exemplo 2). */
export const TRIBUTACAO_DE_ENTRADA_COM_ST = '60';

function decisao(
  linha: LinhaDaMatriz,
  resultado: DecisaoDeCredito['resultado'],
  motivo: string,
  avisar: boolean,
  tributacaoDoDeclarante: string | null
): DecisaoDeCredito {
  return {
    versao: VERSAO_MATRIZ_CREDITO,
    linha,
    resultado,
    motivo,
    avisar,
    tributacaoDoDeclarante
  };
}

function fora(motivo: string): DecisaoDeCredito {
  return decisao('FORA_DA_MATRIZ', 'fora_da_matriz', motivo, false, null);
}

export function decidirCreditoDeIcms(fatos: FatosDoItemDeEntrada): DecisaoDeCredito {
  const { cfopEntrada, tipoItem, cst, csosn } = fatos;
  const doSimples = csosn !== null;
  const tributacaoDoFornecedor = doSimples ? TRIBUTACAO_DE_ENTRADA_DO_SIMPLES : cst;

  if (cfopEntrada.startsWith('3')) {
    return fora(`CFOP ${cfopEntrada}: importacao esta fora do escopo`);
  }
  const conhecido = [
    ...CFOP_REVENDA,
    ...CFOP_REVENDA_COM_ST,
    ...CFOP_BONIFICACAO_OU_OUTRAS,
    ...CFOP_DEVOLUCAO_DE_VENDA
  ].includes(cfopEntrada);
  if (!conhecido) {
    return fora(`CFOP de entrada ${cfopEntrada} nao esta na matriz de credito`);
  }
  if (cst === null && csosn === null) {
    return fora('Item sem CST e sem CSOSN no XML');
  }

  const comST =
    fatos.vSTCentavos > 0 ||
    (cst !== null && CST_COM_ST.includes(cst)) ||
    (csosn !== null && CSOSN_COM_ST.includes(csosn));

  if (comST) {
    const cfopDeRevenda =
      CFOP_REVENDA.includes(cfopEntrada) || CFOP_REVENDA_COM_ST.includes(cfopEntrada);
    if (!cfopDeRevenda || tipoItem !== '00') {
      return fora(
        `Substituicao tributaria com CFOP ${cfopEntrada} e tipo de item ${tipoItem} ` +
          'nao esta na matriz de credito'
      );
    }
    return decisao(
      'ST_LOJA_SUBSTITUIDA',
      'nao_credita',
      'Substituicao tributaria com a loja como substituida: sem credito; o ICMS-ST ' +
        'destacado soma ao valor do item',
      false,
      TRIBUTACAO_DE_ENTRADA_COM_ST
    );
  }

  if (CFOP_REVENDA_COM_ST.includes(cfopEntrada)) {
    return fora(`CFOP ${cfopEntrada} sem substituicao tributaria no XML nao esta na matriz`);
  }

  if (CFOP_BONIFICACAO_OU_OUTRAS.includes(cfopEntrada)) {
    return decisao(
      'BONIFICACAO_OU_OUTRAS_ENTRADAS',
      'nao_credita',
      `Bonificacao ou outras entradas (CFOP ${cfopEntrada}): sem credito`,
      true,
      tributacaoDoFornecedor
    );
  }

  if (CFOP_DEVOLUCAO_DE_VENDA.includes(cfopEntrada)) {
    return decisao(
      'DEVOLUCAO_DE_VENDA',
      'nao_credita',
      `Devolucao de venda (CFOP ${cfopEntrada}): sem credito nesta versao`,
      true,
      tributacaoDoFornecedor
    );
  }

  if (tipoItem !== '00') {
    return fora(
      `Compra com CFOP ${cfopEntrada} de item do tipo ${tipoItem}: a matriz so trata ` +
        'mercadoria para revenda (tipo 00)'
    );
  }

  if (doSimples) {
    return decisao(
      'FORNECEDOR_DO_SIMPLES',
      'nao_credita',
      `Fornecedor do Simples Nacional (CSOSN ${csosn}): sem credito nesta versao`,
      true,
      TRIBUTACAO_DE_ENTRADA_DO_SIMPLES
    );
  }

  if (cst !== null && CST_TRIBUTADO.includes(cst)) {
    if (fatos.vICMSCentavos > 0) {
      return decisao(
        'REVENDA_TRIBUTADA',
        'credita',
        `Compra para revenda (CFOP ${cfopEntrada}, CST ${cst}): credita o ICMS destacado`,
        false,
        cst
      );
    }
    return decisao(
      'REVENDA_SEM_ICMS_DESTACADO',
      'nao_credita',
      `Compra para revenda (CFOP ${cfopEntrada}, CST ${cst}) sem ICMS destacado no XML`,
      false,
      cst
    );
  }

  if (cst !== null && CST_SEM_TRIBUTACAO.includes(cst)) {
    return decisao(
      'REVENDA_SEM_TRIBUTACAO',
      'nao_credita',
      `Compra para revenda com CST ${cst}: sem credito`,
      true,
      cst
    );
  }

  return fora(`CST ${cst} com CFOP ${cfopEntrada} nao esta na matriz de credito`);
}
