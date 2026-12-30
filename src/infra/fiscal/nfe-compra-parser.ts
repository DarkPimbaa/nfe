import { ehAutorizacaoDeUso } from '@brasil-fiscal/core';
import { NFeError } from '@nfe/shared/errors/NFeError';

export type NFeCompraErrorCode =
  | 'XML_INVALIDO'
  | 'ASSINATURA_AUSENTE'
  | 'PROTOCOLO_AUSENTE'
  | 'NAO_AUTORIZADA';

/**
 * Erro tipado do parser de compra. O ERP ramifica pelo `codigo`:
 * - XML_INVALIDO: sem <infNFe> ou sem chave de 44 digitos;
 * - ASSINATURA_AUSENTE: sem <Signature> (ou sem DigestValue/SignatureValue);
 * - PROTOCOLO_AUSENTE: sem <protNFe> (XML ainda nao autorizado);
 * - NAO_AUTORIZADA: <protNFe> com cStat que nao e autorizacao de uso (100/120/150).
 */
export class NFeCompraError extends NFeError {
  public readonly codigo: NFeCompraErrorCode;
  public readonly cStat?: string;

  constructor(codigo: NFeCompraErrorCode, message: string, cStat?: string) {
    super(message);
    this.name = 'NFeCompraError';
    this.codigo = codigo;
    this.cStat = cStat;
  }
}

export type NFeCompraEndereco = {
  readonly logradouro: string;
  readonly numero: string;
  readonly complemento?: string;
  readonly bairro: string;
  readonly codigoMunicipio: string;
  readonly municipio: string;
  readonly uf: string;
  readonly cep: string;
  readonly codigoPais?: string;
  readonly pais?: string;
  readonly telefone?: string;
};

export type NFeCompraEmitente = {
  readonly cnpj: string;
  readonly nome: string;
  readonly fantasia?: string;
  readonly inscricaoEstadual: string;
  readonly inscricaoEstadualST?: string;
  readonly inscricaoMunicipal?: string;
  readonly cnae?: string;
  readonly crt?: string;
  readonly endereco: NFeCompraEndereco;
};

export type NFeCompraDestinatario = {
  readonly cnpj?: string;
  readonly cpf?: string;
  readonly idEstrangeiro?: string;
  readonly nome: string;
  readonly indicadorIE?: string;
  readonly inscricaoEstadual?: string;
  readonly inscricaoSuframa?: string;
  readonly inscricaoMunicipal?: string;
  readonly email?: string;
  readonly endereco?: NFeCompraEndereco;
};

export type NFeCompraItemIcms = {
  readonly origem: string;
  readonly cst: string | null;
  readonly csosn: string | null;
  readonly vBC: string | null;
  readonly pICMS: string | null;
  readonly vICMS: string | null;
  /** Percentual de reducao da base (CST 20, 51, 70 e 90). */
  readonly pRedBC: string | null;
  /** FCP proprio: fica FORA do vICMS no XML. */
  readonly vBCFCP: string | null;
  readonly pFCP: string | null;
  readonly vFCP: string | null;
  readonly vBCST: string | null;
  readonly pICMSST: string | null;
  readonly vICMSST: string | null;
  /** FCP retido por ST: fica FORA do vICMSST no XML. */
  readonly vBCFCPST: string | null;
  readonly pFCPST: string | null;
  readonly vFCPST: string | null;
  readonly pMVAST: string | null;
  readonly pRedBCST: string | null;
  readonly vBCSTRet: string | null;
  readonly pST: string | null;
  readonly vICMSSTRet: string | null;
  readonly vICMSSubstituto: string | null;
  /** FCP retido anteriormente por ST (CST 60 / CSOSN 500): informativo. */
  readonly vBCFCPSTRet: string | null;
  readonly pFCPSTRet: string | null;
  readonly vFCPSTRet: string | null;
  readonly vICMSDeson: string | null;
  readonly motDesICMS: string | null;
  /** Credito do Simples Nacional (CSOSN 101, 201 e 900). */
  readonly pCredSN: string | null;
  readonly vCredICMSSN: string | null;
  /** Monofasico cobrado anteriormente (CST 61): quantidade, R$ por unidade e valor. */
  readonly qBCMonoRet: string | null;
  readonly adRemICMSRet: string | null;
  readonly vICMSMonoRet: string | null;
};

/** Origem do combustivel (grupo `origComb`), como veio no XML. */
export type NFeCompraOrigemCombustivel = {
  /** 0 nacional, 1 importado. */
  readonly indImport: string;
  /** Codigo IBGE da UF de origem. */
  readonly cUFOrig: string;
  readonly pOrig: string;
};

/** Grupo `comb`: percentual ausente vira null, nunca zero. */
export type NFeCompraCombustivel = {
  readonly cProdANP: string;
  readonly descANP: string | null;
  readonly pGLP: string | null;
  readonly pGNn: string | null;
  readonly pGNi: string | null;
  readonly UFCons: string | null;
  readonly origens: readonly NFeCompraOrigemCombustivel[];
};

export type NFeCompraItemPisCofins = {
  readonly cst: string;
  readonly vBC: string | null;
  readonly p: string | null;
  readonly v: string | null;
  readonly qBCProd: string | null;
  readonly vAliqProd: string | null;
};

export type NFeCompraItemIpi = {
  readonly cEnq: string | null;
  readonly cst: string;
  readonly vBC: string | null;
  readonly pIPI: string | null;
  readonly vIPI: string | null;
  readonly qUnid: string | null;
  readonly vUnid: string | null;
};

export type NFeCompraAdicao = {
  readonly nAdicao: string | null;
  readonly nSeqAdic: string;
  readonly cFabricante: string;
  readonly vDescDI: string | null;
  readonly nDraw: string | null;
};

export type NFeCompraDI = {
  readonly nDI: string;
  readonly dDI: string;
  readonly xLocDesemb: string;
  readonly ufDesemb: string;
  readonly dDesemb: string;
  readonly tpViaTransp: string;
  readonly vAFRMM: string | null;
  readonly tpIntermedio: string;
  readonly cnpjAdquirente: string | null;
  readonly cpfAdquirente: string | null;
  readonly ufTerceiro: string | null;
  readonly cExportador: string;
  readonly adicoes: readonly NFeCompraAdicao[];
};

export type NFeCompraItem = {
  readonly numero: number;
  readonly cProd: string;
  /** cEAN normalizado: ausente ou literal SEM GTIN vira null. */
  readonly gtin: string | null;
  /** cEANTrib normalizado: ausente ou literal SEM GTIN vira null. */
  readonly gtinTributavel: string | null;
  readonly xProd: string;
  readonly ncm: string;
  /** CEST so quando vier no XML — nunca inferido pelo NCM. */
  readonly cest: string | null;
  readonly cfop: string;
  readonly uCom: string;
  readonly qCom: string;
  readonly vUnCom: string;
  readonly vProd: string;
  readonly vDesc: string | null;
  readonly vFrete: string | null;
  readonly vSeg: string | null;
  readonly vOutro: string | null;
  readonly uTrib: string;
  readonly qTrib: string;
  readonly vUnTrib: string;
  readonly origem: string;
  readonly cst: string | null;
  readonly csosn: string | null;
  /** cClassTrib do grupo IBSCBS — null quando o item nao traz IBSCBS. */
  readonly cClassTrib: string | null;
  /** CST do grupo IBSCBS — null quando o item nao traz IBSCBS. */
  readonly ibsCst: string | null;
  readonly icms: NFeCompraItemIcms;
  readonly pis: NFeCompraItemPisCofins;
  readonly cofins: NFeCompraItemPisCofins;
  readonly ipi: NFeCompraItemIpi | null;
  readonly dis: readonly NFeCompraDI[];
  /** null quando o item nao traz o grupo `comb`. */
  readonly combustivel: NFeCompraCombustivel | null;
};

export type NFeCompraTotais = {
  readonly vBC: string;
  readonly vICMS: string;
  readonly vICMSDeson: string | null;
  readonly vBCST: string;
  /** Tag vST do ICMSTot. */
  readonly vICMSST: string;
  readonly vFCP: string | null;
  readonly vFCPST: string | null;
  readonly vFCPSTRet: string | null;
  readonly vProd: string;
  readonly vFrete: string;
  readonly vSeg: string;
  readonly vDesc: string;
  readonly vII: string;
  readonly vIPI: string;
  readonly vIPIDevol: string | null;
  readonly vPIS: string;
  readonly vCOFINS: string;
  readonly vOutro: string;
  readonly vNF: string;
  readonly vTotTrib: string | null;
};

export type NFeCompraVolume = {
  readonly qVol: string | null;
  readonly esp: string | null;
  readonly marca: string | null;
  readonly nVol: string | null;
  readonly pesoL: string | null;
  readonly pesoB: string | null;
};

export type NFeCompraTransporte = {
  readonly modFrete: string;
  readonly nomeTransportadora?: string;
  readonly cnpjTransportadora?: string;
  readonly cpfTransportadora?: string;
  readonly ieTransportadora?: string;
  readonly enderecoTransportadora?: string;
  readonly municipioTransportadora?: string;
  readonly ufTransportadora?: string;
  readonly placaVeiculo?: string;
  readonly ufVeiculo?: string;
  readonly rntcVeiculo?: string;
  readonly volumes: readonly NFeCompraVolume[];
};

export type NFeCompraFatura = {
  readonly nFat: string | null;
  readonly vOrig: string | null;
  readonly vDesc: string | null;
  readonly vLiq: string | null;
};

export type NFeCompraDuplicata = {
  readonly nDup: string;
  readonly dVenc: string;
  readonly vDup: string;
};

export type NFeCompraPagamento = {
  readonly tPag: string;
  readonly vPag: string;
  readonly indPag?: string;
  readonly xPag?: string;
  /** CNPJ da instituicao de pagamento (grupo card), quando vier no XML. */
  readonly cnpjInstituicao?: string;
};

export type NFeCompra = {
  readonly chaveAcesso: string;
  readonly cStat: string;
  readonly motivo: string;
  readonly protocolo: string;
  readonly dhRecbto: string;
  /** Ambiente da nota (ide/tpAmb): 1 producao, 2 homologacao. */
  readonly tpAmb: string | null;
  /** Finalidade (ide/finNFe): 1 normal, 2 complementar, 3 ajuste, 4 devolucao. */
  readonly finNFe: string | null;
  /** Destino da operacao (ide/idDest): 1 interna, 2 interestadual, 3 exterior. */
  readonly idDest: string | null;
  readonly tpNF: string;
  readonly modelo: string | null;
  readonly serie: string | null;
  readonly numero: string | null;
  readonly naturezaOperacao: string | null;
  readonly dhEmi: string;
  readonly dhSaiEnt: string | null;
  readonly emitente: NFeCompraEmitente;
  readonly destinatario: NFeCompraDestinatario;
  readonly totais: NFeCompraTotais;
  readonly transporte: NFeCompraTransporte;
  readonly itens: readonly NFeCompraItem[];
  readonly fatura: NFeCompraFatura | null;
  readonly duplicatas: readonly NFeCompraDuplicata[];
  readonly pagamentos: readonly NFeCompraPagamento[];
  readonly infCpl: string | null;
  readonly infAdFisco: string | null;
};

/**
 * Parser fiscal de NF-e de compra (modelo 55): le o XML autorizado e devolve
 * os campos de escrituracao de entradas. So leitura — sem SEFAZ, sem calculo.
 *
 * Numeros saem como string decimal exatamente como no XML (o ERP converte
 * para centavos). GTIN ausente ou literal SEM GTIN vira null. CEST so sai
 * quando vier no XML (sem inferencia pelo NCM).
 *
 * Falhas sao sempre `NFeCompraError` tipado (nunca null silencioso):
 * sem assinatura valida, sem protocolo ou com cStat que nao e autorizacao
 * de uso (100, 120 ou 150).
 */
export function parseNFeCompra(xml: string): NFeCompra {
  if (!xml || !xml.includes('<infNFe')) {
    throw new NFeCompraError('XML_INVALIDO', 'XML invalido: elemento <infNFe> nao encontrado');
  }

  const chaveAcesso = extractAttr(xml, 'infNFe', 'Id')?.replace(/^NFe/, '') ?? '';
  if (!/^\d{44}$/.test(chaveAcesso)) {
    throw new NFeCompraError(
      'XML_INVALIDO',
      'XML invalido: chave de acesso de 44 digitos nao encontrada em infNFe[@Id]'
    );
  }

  if (!xml.includes('<Signature')) {
    throw new NFeCompraError(
      'ASSINATURA_AUSENTE',
      'XML sem assinatura: bloco <Signature> nao encontrado'
    );
  }
  if (!xml.includes('<DigestValue') || !xml.includes('<SignatureValue')) {
    throw new NFeCompraError(
      'ASSINATURA_AUSENTE',
      'XML sem assinatura valida: <DigestValue>/<SignatureValue> ausentes'
    );
  }

  const protNFe = extractBlock(xml, 'protNFe');
  if (!protNFe) {
    throw new NFeCompraError(
      'PROTOCOLO_AUSENTE',
      'XML sem protocolo de autorizacao: bloco <protNFe> nao encontrado'
    );
  }
  const cStat = xmlTag(protNFe, 'cStat');
  if (!cStat) {
    throw new NFeCompraError(
      'PROTOCOLO_AUSENTE',
      'XML sem protocolo de autorizacao: <cStat> nao encontrado em <protNFe>'
    );
  }
  // Autorizacao de uso = 100, 120 (com alerta) ou 150 (fora de prazo).
  if (!ehAutorizacaoDeUso(cStat)) {
    const xMotivo = xmlTag(protNFe, 'xMotivo') ?? 'NFe nao autorizada';
    throw new NFeCompraError(
      'NAO_AUTORIZADA',
      `NFe nao autorizada: cStat ${cStat} — ${xMotivo}`,
      cStat
    );
  }

  const ide = extractBlock(xml, 'ide');
  const emit = extractBlock(xml, 'emit');
  const dest = extractBlock(xml, 'dest');
  const total = extractBlock(xml, 'total');
  const icmsTot = extractBlock(total, 'ICMSTot');
  const transp = extractBlock(xml, 'transp');
  const cobr = extractBlock(xml, 'cobr');
  const pag = extractBlock(xml, 'pag');
  const infAdic = extractBlock(xml, 'infAdic');

  return {
    chaveAcesso,
    cStat,
    motivo: xmlTag(protNFe, 'xMotivo') ?? '',
    protocolo: xmlTag(protNFe, 'nProt') ?? '',
    dhRecbto: xmlTag(protNFe, 'dhRecbto') ?? '',
    tpAmb: xmlTag(ide, 'tpAmb'),
    finNFe: xmlTag(ide, 'finNFe'),
    idDest: xmlTag(ide, 'idDest'),
    tpNF: xmlTag(ide, 'tpNF') ?? '',
    modelo: xmlTag(ide, 'mod'),
    serie: xmlTag(ide, 'serie'),
    numero: xmlTag(ide, 'nNF'),
    naturezaOperacao: xmlTag(ide, 'natOp'),
    dhEmi: xmlTag(ide, 'dhEmi') ?? '',
    dhSaiEnt: xmlTag(ide, 'dhSaiEnt'),
    emitente: parseEmitente(emit),
    destinatario: parseDestinatario(dest),
    totais: parseTotais(icmsTot),
    transporte: parseTransporte(transp),
    itens: parseItens(xml),
    fatura: parseFatura(cobr),
    duplicatas: parseDuplicatas(cobr),
    pagamentos: parsePagamentos(pag),
    infCpl: xmlTag(infAdic, 'infCpl'),
    infAdFisco: xmlTag(infAdic, 'infAdFisco')
  };
}

function parseEmitente(emit: string): NFeCompraEmitente {
  const ender = extractBlock(emit, 'enderEmit');

  return {
    cnpj: xmlTag(emit, 'CNPJ') ?? '',
    nome: xmlTag(emit, 'xNome') ?? '',
    fantasia: xmlTag(emit, 'xFant') ?? undefined,
    inscricaoEstadual: xmlTag(emit, 'IE') ?? '',
    inscricaoEstadualST: xmlTag(emit, 'IEST') ?? undefined,
    inscricaoMunicipal: xmlTag(emit, 'IM') ?? undefined,
    cnae: xmlTag(emit, 'CNAE') ?? undefined,
    crt: xmlTag(emit, 'CRT') ?? undefined,
    endereco: {
      logradouro: xmlTag(ender, 'xLgr') ?? '',
      numero: xmlTag(ender, 'nro') ?? '',
      complemento: xmlTag(ender, 'xCpl') ?? undefined,
      bairro: xmlTag(ender, 'xBairro') ?? '',
      codigoMunicipio: xmlTag(ender, 'cMun') ?? '',
      municipio: xmlTag(ender, 'xMun') ?? '',
      uf: xmlTag(ender, 'UF') ?? '',
      cep: xmlTag(ender, 'CEP') ?? '',
      codigoPais: xmlTag(ender, 'cPais') ?? undefined,
      pais: xmlTag(ender, 'xPais') ?? undefined,
      telefone: xmlTag(ender, 'fone') ?? undefined
    }
  };
}

function parseDestinatario(dest: string): NFeCompraDestinatario {
  if (!dest) {
    return { nome: '' };
  }
  const ender = extractBlock(dest, 'enderDest');
  const temEndereco = ender.length > 0;

  return {
    cnpj: xmlTag(dest, 'CNPJ') ?? undefined,
    cpf: xmlTag(dest, 'CPF') ?? undefined,
    idEstrangeiro: xmlTag(dest, 'idEstrangeiro') ?? undefined,
    nome: xmlTag(dest, 'xNome') ?? '',
    indicadorIE: xmlTag(dest, 'indIEDest') ?? undefined,
    inscricaoEstadual: xmlTag(dest, 'IE') ?? undefined,
    inscricaoSuframa: xmlTag(dest, 'ISUF') ?? undefined,
    inscricaoMunicipal: xmlTag(dest, 'IM') ?? undefined,
    email: xmlTag(dest, 'email') ?? undefined,
    endereco: temEndereco
      ? {
          logradouro: xmlTag(ender, 'xLgr') ?? '',
          numero: xmlTag(ender, 'nro') ?? '',
          complemento: xmlTag(ender, 'xCpl') ?? undefined,
          bairro: xmlTag(ender, 'xBairro') ?? '',
          codigoMunicipio: xmlTag(ender, 'cMun') ?? '',
          municipio: xmlTag(ender, 'xMun') ?? '',
          uf: xmlTag(ender, 'UF') ?? '',
          cep: xmlTag(ender, 'CEP') ?? '',
          codigoPais: xmlTag(ender, 'cPais') ?? undefined,
          pais: xmlTag(ender, 'xPais') ?? undefined,
          telefone: xmlTag(ender, 'fone') ?? undefined
        }
      : undefined
  };
}

function parseTotais(icmsTot: string): NFeCompraTotais {
  const bloco = icmsTot || '';

  return {
    vBC: xmlTag(bloco, 'vBC') ?? '0.00',
    vICMS: xmlTag(bloco, 'vICMS') ?? '0.00',
    vICMSDeson: xmlTag(bloco, 'vICMSDeson'),
    vBCST: xmlTag(bloco, 'vBCST') ?? '0.00',
    vICMSST: xmlTag(bloco, 'vST') ?? '0.00',
    vFCP: xmlTag(bloco, 'vFCP'),
    vFCPST: xmlTag(bloco, 'vFCPST'),
    vFCPSTRet: xmlTag(bloco, 'vFCPSTRet'),
    vProd: xmlTag(bloco, 'vProd') ?? '0.00',
    vFrete: xmlTag(bloco, 'vFrete') ?? '0.00',
    vSeg: xmlTag(bloco, 'vSeg') ?? '0.00',
    vDesc: xmlTag(bloco, 'vDesc') ?? '0.00',
    vII: xmlTag(bloco, 'vII') ?? '0.00',
    vIPI: xmlTag(bloco, 'vIPI') ?? '0.00',
    vIPIDevol: xmlTag(bloco, 'vIPIDevol'),
    vPIS: xmlTag(bloco, 'vPIS') ?? '0.00',
    vCOFINS: xmlTag(bloco, 'vCOFINS') ?? '0.00',
    vOutro: xmlTag(bloco, 'vOutro') ?? '0.00',
    vNF: xmlTag(bloco, 'vNF') ?? '0.00',
    vTotTrib: xmlTag(bloco, 'vTotTrib')
  };
}

function parseTransporte(transp: string): NFeCompraTransporte {
  const transporta = extractBlock(transp, 'transporta');
  const veic = extractBlock(transp, 'veicTransp');
  const volumes: NFeCompraVolume[] = [];
  const volRegex = /<vol>([\s\S]*?)<\/vol>/g;
  let match: RegExpExecArray | null;

  while ((match = volRegex.exec(transp)) !== null) {
    const v = match[1];
    volumes.push({
      qVol: xmlTag(v, 'qVol'),
      esp: xmlTag(v, 'esp'),
      marca: xmlTag(v, 'marca'),
      nVol: xmlTag(v, 'nVol'),
      pesoL: xmlTag(v, 'pesoL'),
      pesoB: xmlTag(v, 'pesoB')
    });
  }

  return {
    modFrete: xmlTag(transp, 'modFrete') ?? '9',
    nomeTransportadora: xmlTag(transporta, 'xNome') ?? undefined,
    cnpjTransportadora: xmlTag(transporta, 'CNPJ') ?? undefined,
    cpfTransportadora: xmlTag(transporta, 'CPF') ?? undefined,
    ieTransportadora: xmlTag(transporta, 'IE') ?? undefined,
    enderecoTransportadora: xmlTag(transporta, 'xEnder') ?? undefined,
    municipioTransportadora: xmlTag(transporta, 'xMun') ?? undefined,
    ufTransportadora: xmlTag(transporta, 'UF') ?? undefined,
    placaVeiculo: xmlTag(veic, 'placa') ?? undefined,
    ufVeiculo: xmlTag(veic, 'UF') ?? undefined,
    rntcVeiculo: xmlTag(veic, 'RNTC') ?? undefined,
    volumes
  };
}

function parseItens(xml: string): NFeCompraItem[] {
  const itens: NFeCompraItem[] = [];
  const detRegex = /<det\s[^>]*>([\s\S]*?)<\/det>/g;
  let match: RegExpExecArray | null;

  while ((match = detRegex.exec(xml)) !== null) {
    const detXml = match[0];
    const det = match[1];
    const nItem = Number(detXml.match(/nItem="(\d+)"/)?.[1] ?? itens.length + 1);
    itens.push(parseItem(det, nItem));
  }

  return itens;
}

function parseItem(det: string, numero: number): NFeCompraItem {
  const prod = extractBlock(det, 'prod');
  const icmsBlock = extractBlock(det, 'ICMS');
  const pisBlock = extractBlock(det, 'PIS');
  const cofinsBlock = extractBlock(det, 'COFINS');
  const ipiBlock = extractBlock(det, 'IPI');
  const ibsBlock = extractBlock(det, 'IBSCBS');

  const icmsInner = innerIcmsGroup(icmsBlock);
  const origem = xmlTag(icmsInner, 'orig') ?? '';

  return {
    numero,
    cProd: xmlTag(prod, 'cProd') ?? '',
    gtin: normalizeGtin(xmlTag(prod, 'cEAN')),
    gtinTributavel: normalizeGtin(xmlTag(prod, 'cEANTrib')),
    xProd: xmlTag(prod, 'xProd') ?? '',
    ncm: xmlTag(prod, 'NCM') ?? '',
    cest: xmlTag(prod, 'CEST'),
    cfop: xmlTag(prod, 'CFOP') ?? '',
    uCom: xmlTag(prod, 'uCom') ?? '',
    qCom: xmlTag(prod, 'qCom') ?? '',
    vUnCom: xmlTag(prod, 'vUnCom') ?? '',
    vProd: xmlTag(prod, 'vProd') ?? '',
    vDesc: xmlTag(prod, 'vDesc'),
    vFrete: xmlTag(prod, 'vFrete'),
    vSeg: xmlTag(prod, 'vSeg'),
    vOutro: xmlTag(prod, 'vOutro'),
    uTrib: xmlTag(prod, 'uTrib') ?? '',
    qTrib: xmlTag(prod, 'qTrib') ?? '',
    vUnTrib: xmlTag(prod, 'vUnTrib') ?? '',
    origem,
    cst: xmlTag(icmsInner, 'CST'),
    csosn: xmlTag(icmsInner, 'CSOSN'),
    cClassTrib: xmlTag(ibsBlock, 'cClassTrib'),
    ibsCst: xmlTag(ibsBlock, 'CST'),
    icms: {
      origem,
      cst: xmlTag(icmsInner, 'CST'),
      csosn: xmlTag(icmsInner, 'CSOSN'),
      vBC: xmlTag(icmsInner, 'vBC'),
      pICMS: xmlTag(icmsInner, 'pICMS'),
      vICMS: xmlTag(icmsInner, 'vICMS'),
      pRedBC: xmlTag(icmsInner, 'pRedBC'),
      vBCFCP: xmlTag(icmsInner, 'vBCFCP'),
      pFCP: xmlTag(icmsInner, 'pFCP'),
      vFCP: xmlTag(icmsInner, 'vFCP'),
      vBCST: xmlTag(icmsInner, 'vBCST'),
      pICMSST: xmlTag(icmsInner, 'pICMSST'),
      vICMSST: xmlTag(icmsInner, 'vICMSST'),
      vBCFCPST: xmlTag(icmsInner, 'vBCFCPST'),
      pFCPST: xmlTag(icmsInner, 'pFCPST'),
      vFCPST: xmlTag(icmsInner, 'vFCPST'),
      pMVAST: xmlTag(icmsInner, 'pMVAST'),
      pRedBCST: xmlTag(icmsInner, 'pRedBCST'),
      vBCSTRet: xmlTag(icmsInner, 'vBCSTRet'),
      pST: xmlTag(icmsInner, 'pST'),
      vICMSSTRet: xmlTag(icmsInner, 'vICMSSTRet'),
      vICMSSubstituto: xmlTag(icmsInner, 'vICMSSubstituto'),
      vBCFCPSTRet: xmlTag(icmsInner, 'vBCFCPSTRet'),
      pFCPSTRet: xmlTag(icmsInner, 'pFCPSTRet'),
      vFCPSTRet: xmlTag(icmsInner, 'vFCPSTRet'),
      vICMSDeson: xmlTag(icmsInner, 'vICMSDeson'),
      motDesICMS: xmlTag(icmsInner, 'motDesICMS'),
      pCredSN: xmlTag(icmsInner, 'pCredSN'),
      vCredICMSSN: xmlTag(icmsInner, 'vCredICMSSN'),
      qBCMonoRet: xmlTag(icmsInner, 'qBCMonoRet'),
      adRemICMSRet: xmlTag(icmsInner, 'adRemICMSRet'),
      vICMSMonoRet: xmlTag(icmsInner, 'vICMSMonoRet')
    },
    pis: parsePisCofins(pisBlock, 'PIS'),
    cofins: parsePisCofins(cofinsBlock, 'COFINS'),
    ipi: parseIpi(ipiBlock),
    dis: parseDIs(prod),
    combustivel: parseCombustivel(prod)
  };
}

function parseCombustivel(prod: string): NFeCompraCombustivel | null {
  const comb = extractBlock(prod, 'comb');
  const cProdANP = xmlTag(comb, 'cProdANP');
  if (!cProdANP) return null;
  return {
    cProdANP,
    descANP: xmlTag(comb, 'descANP'),
    pGLP: xmlTag(comb, 'pGLP'),
    pGNn: xmlTag(comb, 'pGNn'),
    pGNi: xmlTag(comb, 'pGNi'),
    UFCons: xmlTag(comb, 'UFCons'),
    origens: [...comb.matchAll(/<origComb>([\s\S]*?)<\/origComb>/g)].map(([, o]) => ({
      indImport: xmlTag(o, 'indImport') ?? '',
      cUFOrig: xmlTag(o, 'cUFOrig') ?? '',
      pOrig: xmlTag(o, 'pOrig') ?? ''
    }))
  };
}

/** Conteudo do grupo ICMSxx/ICMSSNxxx interno ao <ICMS>. */
function innerIcmsGroup(icmsBlock: string): string {
  const inner = icmsBlock.match(/<(ICMS\d+|ICMSSN\d+|ICMSPart|ICMSST)[^>]*>([\s\S]*?)<\/\1>/);
  if (inner) return inner[2];
  return icmsBlock;
}

function parsePisCofins(bloco: string, imposto: 'PIS' | 'COFINS'): NFeCompraItemPisCofins {
  const tagValor = imposto === 'PIS' ? 'vPIS' : 'vCOFINS';
  const tagAliquota = imposto === 'PIS' ? 'pPIS' : 'pCOFINS';
  const inner =
    bloco.match(/<(PISAliq|PISQtde|PISNT|PISOutr)[^>]*>([\s\S]*?)<\/\1>/)?.[2] ??
    bloco.match(/<(COFINSAliq|COFINSQtde|COFINSNT|COFINSOutr)[^>]*>([\s\S]*?)<\/\1>/)?.[2] ??
    bloco;

  return {
    cst: xmlTag(inner, 'CST') ?? '',
    vBC: xmlTag(inner, 'vBC'),
    p: xmlTag(inner, tagAliquota),
    v: xmlTag(inner, tagValor),
    qBCProd: xmlTag(inner, 'qBCProd'),
    vAliqProd: xmlTag(inner, 'vAliqProd')
  };
}

function parseIpi(ipiBlock: string): NFeCompraItemIpi | null {
  if (!ipiBlock) return null;
  const trib = ipiBlock.match(/<IPITrib>([\s\S]*?)<\/IPITrib>/)?.[1];
  const nt = ipiBlock.match(/<IPINT>([\s\S]*?)<\/IPINT>/)?.[1];
  const inner = trib ?? nt ?? '';
  const cst = xmlTag(inner, 'CST');
  if (!cst) return null;

  return {
    cEnq: xmlTag(ipiBlock, 'cEnq'),
    cst,
    vBC: xmlTag(inner, 'vBC'),
    pIPI: xmlTag(inner, 'pIPI'),
    vIPI: xmlTag(inner, 'vIPI'),
    qUnid: xmlTag(inner, 'qUnid'),
    vUnid: xmlTag(inner, 'vUnid')
  };
}

function parseDIs(prod: string): NFeCompraDI[] {
  const dis: NFeCompraDI[] = [];
  const diRegex = /<DI>([\s\S]*?)<\/DI>/g;
  let match: RegExpExecArray | null;

  while ((match = diRegex.exec(prod)) !== null) {
    const d = match[1];
    dis.push({
      nDI: xmlTag(d, 'nDI') ?? '',
      dDI: xmlTag(d, 'dDI') ?? '',
      xLocDesemb: xmlTag(d, 'xLocDesemb') ?? '',
      ufDesemb: xmlTag(d, 'UFDesemb') ?? '',
      dDesemb: xmlTag(d, 'dDesemb') ?? '',
      tpViaTransp: xmlTag(d, 'tpViaTransp') ?? '',
      vAFRMM: xmlTag(d, 'vAFRMM'),
      tpIntermedio: xmlTag(d, 'tpIntermedio') ?? '',
      cnpjAdquirente: xmlTag(d, 'CNPJ'),
      cpfAdquirente: xmlTag(d, 'CPF'),
      ufTerceiro: xmlTag(d, 'UFTerceiro'),
      cExportador: xmlTag(d, 'cExportador') ?? '',
      adicoes: parseAdicoes(d)
    });
  }

  return dis;
}

function parseAdicoes(di: string): NFeCompraAdicao[] {
  const adicoes: NFeCompraAdicao[] = [];
  const adiRegex = /<adi>([\s\S]*?)<\/adi>/g;
  let match: RegExpExecArray | null;

  while ((match = adiRegex.exec(di)) !== null) {
    const a = match[1];
    adicoes.push({
      nAdicao: xmlTag(a, 'nAdicao'),
      nSeqAdic: xmlTag(a, 'nSeqAdic') ?? '',
      cFabricante: xmlTag(a, 'cFabricante') ?? '',
      vDescDI: xmlTag(a, 'vDescDI'),
      nDraw: xmlTag(a, 'nDraw')
    });
  }

  return adicoes;
}

function parseFatura(cobr: string): NFeCompraFatura | null {
  if (!cobr) return null;
  const fat = extractBlock(cobr, 'fat');
  if (!fat) return null;

  return {
    nFat: xmlTag(fat, 'nFat'),
    vOrig: xmlTag(fat, 'vOrig'),
    vDesc: xmlTag(fat, 'vDesc'),
    vLiq: xmlTag(fat, 'vLiq')
  };
}

function parseDuplicatas(cobr: string): NFeCompraDuplicata[] {
  const dups: NFeCompraDuplicata[] = [];
  if (!cobr) return dups;
  const dupRegex = /<dup>([\s\S]*?)<\/dup>/g;
  let match: RegExpExecArray | null;

  while ((match = dupRegex.exec(cobr)) !== null) {
    const d = match[1];
    dups.push({
      nDup: xmlTag(d, 'nDup') ?? '',
      dVenc: xmlTag(d, 'dVenc') ?? '',
      vDup: xmlTag(d, 'vDup') ?? ''
    });
  }

  return dups;
}

function parsePagamentos(pag: string): NFeCompraPagamento[] {
  const pagamentos: NFeCompraPagamento[] = [];
  if (!pag) return pagamentos;
  const detPagRegex = /<detPag>([\s\S]*?)<\/detPag>/g;
  let match: RegExpExecArray | null;

  while ((match = detPagRegex.exec(pag)) !== null) {
    const d = match[1];
    pagamentos.push({
      tPag: xmlTag(d, 'tPag') ?? '',
      vPag: xmlTag(d, 'vPag') ?? '',
      indPag: xmlTag(d, 'indPag') ?? undefined,
      xPag: xmlTag(d, 'xPag') ?? undefined,
      cnpjInstituicao: xmlTag(extractBlock(d, 'card'), 'CNPJ') ?? undefined
    });
  }

  return pagamentos;
}

/**
 * GTIN ausente ou literal SEM GTIN vira null — nunca string vazia nem o literal.
 */
function normalizeGtin(raw: string | null): string | null {
  if (raw === null) return null;
  const valor = raw.trim();
  if (valor === '') return null;
  if (valor.toUpperCase() === 'SEM GTIN') return null;
  return valor;
}

function xmlTag(xml: string, tagName: string): string | null {
  const match = xml.match(new RegExp(`<${tagName}>([^<]*)</${tagName}>`));
  return match ? unescapeXml(match[1]) : null;
}

function unescapeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractBlock(xml: string, tagName: string): string {
  const match = xml.match(new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)</${tagName}>`));
  return match ? match[0] : '';
}

function extractAttr(xml: string, tagName: string, attr: string): string | null {
  const match = xml.match(new RegExp(`<${tagName}[^>]*${attr}="([^"]+)"`));
  return match ? match[1] : null;
}
