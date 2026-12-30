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
 * Uso e consumo, ativo e bonificacao com ST (parecer do consultor fiscal de
 * 21/12/2026): a linha sai pelo CFOP de entrada, que diz a destinacao do item
 * (Guia, C170 campo 11), qualquer que seja o tipo da ficha. O credito e zero:
 * LC 87/1996, art. 33, I (uso e consumo so a partir de 2033) e art. 20, par. 5
 * (ativo em 48 parcelas, pelo CIAP, que a lib nao controla). So o CST 90 de
 * mercadoria tributada (C170 campo 10, exemplo 1) foi confirmado no Guia; os
 * demais CST dessas linhas NAO foram, e nao alteram o imposto.
 *
 * Monofasico cobrado anteriormente (CST 61, gas de cozinha) e vasilhame
 * (parecer do consultor fiscal de 29/12/2026): Nota Orientativa EFD 01/2023
 * v1.5 (base, aliquota e imposto zerados na entrada) e Convenio ICMS 199/2022,
 * clausula 17 (sem credito). O CST 02, 15 e 53 segue fora da matriz.
 *
 * Toda mudanca de linha exige nova versao.
 */
export const VERSAO_MATRIZ_CREDITO = '2026.12.29-3';

export type LinhaDaMatriz =
  | 'REVENDA_TRIBUTADA'
  | 'REVENDA_SEM_ICMS_DESTACADO'
  | 'REVENDA_SEM_TRIBUTACAO'
  | 'FORNECEDOR_DO_SIMPLES'
  | 'BONIFICACAO_OU_OUTRAS_ENTRADAS'
  | 'DEVOLUCAO_DE_VENDA'
  | 'ST_LOJA_SUBSTITUIDA'
  | 'ST_SEM_IMPOSTO_RETIDO_NO_XML'
  | 'USO_E_CONSUMO'
  | 'ATIVO_IMOBILIZADO'
  | 'MONOFASICO_COBRADO_ANTES'
  | 'COMBUSTIVEL_SEM_CST_MONOFASICO'
  | 'VASILHAME'
  | 'DECLARANTE_DO_SIMPLES'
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
const CFOP_BONIFICACAO = ['1910', '2910'];
const CFOP_BONIFICACAO_OU_OUTRAS = [...CFOP_BONIFICACAO, '1949', '2949'];
const CFOP_USO_E_CONSUMO = ['1556', '2556', '1407', '2407'];
const CFOP_ATIVO = ['1551', '2551', '1406', '2406'];
/** 1.661 e 1.662: combustivel vendido para comercializacao e para consumidor. */
const CFOP_DEVOLUCAO_DE_VENDA = ['1202', '2202', '1661', '1662'];
/** Compra de combustivel: para comercializacao e para consumo. */
const CFOP_COMBUSTIVEL_REVENDA = ['1652', '2652'];
const CFOP_COMBUSTIVEL_CONSUMO = ['1653', '2653'];
/** Entrada e retorno de vasilhame ou sacaria. */
const CFOP_VASILHAME = ['1920', '2920', '1921', '2921'];

/** O CFOP e de devolucao de venda de mercadoria de terceiros? */
export function ehCfopDeDevolucaoDeVenda(cfop: string): boolean {
  return CFOP_DEVOLUCAO_DE_VENDA.includes(cfop);
}

/**
 * Compra para uso, consumo ou ativo. Vinda de outro Estado, e fato gerador do
 * diferencial de aliquota (LC 87/1996, art. 12, XV), que a lib nao calcula.
 * Quem diz o Estado e a nota (UF do emitente), nunca a serie do CFOP.
 */
export function ehCompraParaUsoOuAtivo(cfop: string): boolean {
  return [...CFOP_USO_E_CONSUMO, ...CFOP_ATIVO].includes(cfop);
}

/** ICMS monofasico cobrado anteriormente. */
export const CST_MONOFASICO_COBRADO_ANTES = '61';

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

/** Aquisicao tributada sem direito a credito (Guia, C170 campo 10, exemplo 1). */
export const TRIBUTACAO_DE_ENTRADA_SEM_CREDITO = '90';

/** Tributacao da entrada com ICMS retido por ST (Guia, C170 campo 10, exemplo 2). */
export const TRIBUTACAO_DE_ENTRADA_COM_ST = '60';

/** O item tem ICMS retido por substituicao tributaria (CST, CSOSN ou valor)? */
export function temSubstituicaoTributaria(
  fatos: Pick<FatosDoItemDeEntrada, 'cst' | 'csosn' | 'vSTCentavos'>
): boolean {
  return (
    fatos.vSTCentavos > 0 ||
    (fatos.cst !== null && CST_COM_ST.includes(fatos.cst)) ||
    (fatos.csosn !== null && CSOSN_COM_ST.includes(fatos.csosn))
  );
}

/**
 * CST do declarante na compra sem direito a credito: 60 com ST; 90 quando o
 * fornecedor tributou (ou e do Simples); senao o do proprio fornecedor. null =
 * CST que a matriz nao conhece.
 */
function tributacaoSemCredito(
  fatos: Pick<FatosDoItemDeEntrada, 'cst' | 'csosn'>,
  comST: boolean
): string | null {
  if (comST) return TRIBUTACAO_DE_ENTRADA_COM_ST;
  if (fatos.csosn !== null) return TRIBUTACAO_DE_ENTRADA_DO_SIMPLES;
  if (fatos.cst === null) return null;
  if (fatos.cst === CST_MONOFASICO_COBRADO_ANTES) return fatos.cst;
  if (CST_TRIBUTADO.includes(fatos.cst)) return TRIBUTACAO_DE_ENTRADA_SEM_CREDITO;
  return CST_SEM_TRIBUTACAO.includes(fatos.cst) ? fatos.cst : null;
}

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

/**
 * Entrada de loja optante do Simples Nacional: nunca ha credito (LC 123/2006,
 * art. 23), qualquer que seja o CFOP ou o tipo do item. So resta dizer o CST
 * sob o enfoque do declarante (Guia, C170 campo 10, p. 82). Nao gera aviso: a
 * falta de credito e a regra do regime, nao um credito perdido.
 */
export function decidirEntradaDoSimples(
  fatos: Pick<FatosDoItemDeEntrada, 'cfopEntrada' | 'cst' | 'csosn' | 'vSTCentavos'>
): DecisaoDeCredito {
  if (!/^[12]/.test(fatos.cfopEntrada)) {
    return fora(`CFOP ${fatos.cfopEntrada}: importacao esta fora do escopo`);
  }
  if (fatos.cst === null && fatos.csosn === null) {
    return fora('Item sem CST e sem CSOSN no XML');
  }
  const cst = tributacaoSemCredito(fatos, temSubstituicaoTributaria(fatos));
  if (cst === null) return fora(`CST ${fatos.cst} nao esta na matriz de credito`);
  return decisao(
    'DECLARANTE_DO_SIMPLES',
    'nao_credita',
    'Loja do Simples Nacional: sem credito de ICMS',
    false,
    cst
  );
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
    ...CFOP_DEVOLUCAO_DE_VENDA,
    ...CFOP_USO_E_CONSUMO,
    ...CFOP_ATIVO,
    ...CFOP_COMBUSTIVEL_REVENDA,
    ...CFOP_COMBUSTIVEL_CONSUMO,
    ...CFOP_VASILHAME
  ].includes(cfopEntrada);
  if (!conhecido) {
    return fora(`CFOP de entrada ${cfopEntrada} nao esta na matriz de credito`);
  }
  if (cst === null && csosn === null) {
    return fora('Item sem CST e sem CSOSN no XML');
  }

  const comST = temSubstituicaoTributaria(fatos);
  const semCredito = tributacaoSemCredito(fatos, comST);
  const monofasico = cst === CST_MONOFASICO_COBRADO_ANTES;

  if (CFOP_VASILHAME.includes(cfopEntrada) && semCredito !== null) {
    return decisao(
      'VASILHAME',
      'nao_credita',
      `Entrada ou retorno de vasilhame (CFOP ${cfopEntrada}): sem credito`,
      fatos.vICMSCentavos > 0,
      semCredito
    );
  }

  const deRevenda = CFOP_COMBUSTIVEL_REVENDA.includes(cfopEntrada);
  if (deRevenda || CFOP_COMBUSTIVEL_CONSUMO.includes(cfopEntrada)) {
    // Compra para consumo nao credita em caso nenhum: o cadastro do produto (o
    // mesmo botijao que a loja revende) nao muda isso, como na 1.556.
    if (semCredito === null || (deRevenda && tipoItem !== '00')) {
      return fora(
        `Compra de combustivel (CFOP ${cfopEntrada}) com CST ${cst ?? csosn} e tipo de item ` +
          `${tipoItem} nao esta na matriz de credito`
      );
    }
    // O fornecedor usou outro CST (60, 00, CSOSN 500): a SEFAZ autoriza e a nota
    // tem de ser escriturada. Nunca credita, e o contador confere.
    if (!monofasico) {
      return decisao(
        'COMBUSTIVEL_SEM_CST_MONOFASICO',
        'nao_credita',
        `Combustivel (CFOP ${cfopEntrada}) com CST ${cst ?? csosn} em vez do 61: sem credito; ` +
          'confira a nota do fornecedor',
        true,
        semCredito
      );
    }
    return decisao(
      'MONOFASICO_COBRADO_ANTES',
      'nao_credita',
      'ICMS monofasico cobrado anteriormente: sem credito',
      false,
      cst
    );
  }
  const outraCompra = [
    ...CFOP_REVENDA,
    ...CFOP_REVENDA_COM_ST,
    ...CFOP_USO_E_CONSUMO,
    ...CFOP_ATIVO
  ];
  if (monofasico && outraCompra.includes(cfopEntrada)) {
    return fora(
      `CST 61 com CFOP ${cfopEntrada}: a compra de combustivel usa o CFOP ${cfopEntrada[0]}652 ` +
        `(para revenda) ou ${cfopEntrada[0]}653 (para uso)`
    );
  }

  if (CFOP_USO_E_CONSUMO.includes(cfopEntrada) && semCredito !== null) {
    return decisao(
      'USO_E_CONSUMO',
      'nao_credita',
      `Compra para uso ou consumo da loja (CFOP ${cfopEntrada}): sem credito`,
      true,
      semCredito
    );
  }

  if (CFOP_ATIVO.includes(cfopEntrada) && semCredito !== null) {
    return decisao(
      'ATIVO_IMOBILIZADO',
      'nao_credita',
      `Compra de bem da loja (CFOP ${cfopEntrada}) sem credito de ICMS; se a loja tiver ` +
        'direito, o contador lanca pelo CIAP',
      true,
      semCredito
    );
  }

  if (comST && CFOP_BONIFICACAO.includes(cfopEntrada)) {
    return decisao(
      'BONIFICACAO_OU_OUTRAS_ENTRADAS',
      'nao_credita',
      `Bonificacao (CFOP ${cfopEntrada}) com substituicao tributaria: sem credito`,
      true,
      TRIBUTACAO_DE_ENTRADA_COM_ST
    );
  }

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

  if (CFOP_REVENDA_COM_ST.includes(cfopEntrada) && tipoItem === '00' && semCredito !== null) {
    // O fornecedor usou CFOP de ST e o item nao traz ST: na contradicao, nao
    // credita (nunca reduz o imposto a pagar) e avisa.
    return decisao(
      'ST_SEM_IMPOSTO_RETIDO_NO_XML',
      'nao_credita',
      `CFOP ${cfopEntrada} de substituicao tributaria e item sem ST no XML: sem credito; ` +
        'confira a nota do fornecedor',
      true,
      semCredito
    );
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
      !monofasico,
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

  if (CFOP_REVENDA_COM_ST.includes(cfopEntrada)) {
    return fora(`CFOP ${cfopEntrada} com CST ${cst} nao esta na matriz de credito`);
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
