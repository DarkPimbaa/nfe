import { NFeError } from '@nfe/shared/errors/NFeError';

export type DanfeEmitente = {
  readonly nome: string;
  readonly fantasia?: string;
  readonly cnpj: string;
  readonly ie: string;
  readonly im?: string;
  readonly ieSt?: string;
  readonly endereco: string;
  readonly bairro: string;
  readonly cidade: string;
  readonly uf: string;
  readonly cep: string;
  readonly fone?: string;
  readonly complemento?: string;
  /** Codigo do regime tributario (tag CRT): 1 a 4. */
  readonly crt?: string;
};

export type DanfeDestinatario = {
  readonly nome: string;
  readonly cnpjCpf: string;
  readonly ie?: string;
  readonly endereco: string;
  readonly bairro: string;
  readonly cidade: string;
  readonly uf: string;
  readonly cep: string;
  readonly fone?: string;
  readonly complemento?: string;
};

/**
 * IBS/CBS do item. As aliquotas ja sao as que o DANFE imprime: a efetiva
 * (pAliqEfet) quando o XML traz gRed, senao a vigente (NT 2026.010, 4.3).
 */
export type DanfeIbsCbsItem = {
  readonly classificacao?: string;
  readonly baseCalculo?: string;
  readonly aliqIbsUf?: string;
  readonly valorIbsUf?: string;
  readonly aliqIbsMun?: string;
  readonly valorIbsMun?: string;
  readonly aliqCbs?: string;
  readonly valorCbs?: string;
};

export type DanfeImpostoSeletivoItem = {
  readonly baseCalculo?: string;
  readonly aliquota?: string;
  readonly valor?: string;
};

export type DanfeProduto = {
  readonly codigo: string;
  readonly descricao: string;
  readonly ncm: string;
  readonly origemCsosn: string;
  readonly cfop: string;
  readonly unidade: string;
  readonly quantidade: string;
  readonly valorUnitario: string;
  readonly valorTotal: string;
  readonly valorDesconto: string;
  readonly bcIcms: string;
  readonly valorIcms: string;
  readonly valorIpi: string;
  readonly aliqIcms: string;
  readonly aliqIpi: string;
  readonly bcIpi?: string;
  /** Origem + CST (3 digitos) ou origem + CSOSN (4), pelo que esta no XML. */
  readonly situacaoTributaria?: { readonly rotulo: 'CST' | 'CSOSN'; readonly codigo: string };
  readonly informacoesAdicionais?: string;
  readonly ibsCbs?: DanfeIbsCbsItem;
  readonly impostoSeletivo?: DanfeImpostoSeletivoItem;
};

/** Totais da Reforma. Campo ausente no XML fica indefinido, nunca zero. */
export type DanfeTotaisIbsCbs = {
  readonly valorCbs?: string;
  readonly valorIbsUf?: string;
  readonly valorIbsMun?: string;
  readonly valorIbsMono?: string;
  readonly valorCbsMono?: string;
  readonly valorIbsMonoReten?: string;
  readonly valorCbsMonoReten?: string;
};

export type DanfeIssqn = {
  readonly valorServicos?: string;
  readonly baseCalculo?: string;
  readonly valor?: string;
};

export type DanfeTotais = {
  readonly bcIcms: string;
  readonly valorIcms: string;
  readonly bcIcmsSt: string;
  readonly valorIcmsSt: string;
  readonly valorImportacao: string;
  readonly valorProdutos: string;
  readonly valorFrete: string;
  readonly valorSeguro: string;
  readonly desconto: string;
  readonly outrasDespesas: string;
  readonly valorIpi: string;
  readonly valorNfe: string;
  // Condicionais da NT 2026.010 (4.4): indefinidos quando nao estao no XML.
  readonly valorFcp?: string;
  readonly valorFcpSt?: string;
  readonly valorDifalDestino?: string;
  readonly valorFcpDestino?: string;
  readonly bcIcmsMono?: string;
  readonly valorIcmsMono?: string;
  readonly bcIcmsMonoReten?: string;
  readonly valorIcmsMonoReten?: string;
  readonly ibsCbs?: DanfeTotaisIbsCbs;
  readonly valorIs?: string;
  readonly issqn?: DanfeIssqn;
};

export type DanfeVolume = {
  readonly quantidade?: string;
  readonly especie?: string;
  readonly marca?: string;
  readonly numeracao?: string;
  readonly pesoLiquido?: string;
  readonly pesoBruto?: string;
};

export type DanfeTransporte = {
  readonly modalidade: string;
  readonly freteTexto: string;
  readonly nome?: string;
  readonly cnpjCpf?: string;
  readonly ie?: string;
  readonly endereco?: string;
  readonly cidade?: string;
  readonly uf?: string;
  readonly codigoAntt?: string;
  readonly placa?: string;
  readonly ufVeiculo?: string;
  readonly quantidade?: string;
  readonly especie?: string;
  readonly marca?: string;
  readonly numeracao?: string;
  readonly pesoLiquido?: string;
  readonly pesoBruto?: string;
  /** Todos os volumes do XML (os campos soltos acima sao os do primeiro). */
  readonly volumes?: readonly DanfeVolume[];
};

export type DanfeFatura = {
  readonly numero: string;
  readonly valorOriginal: string;
  readonly valorDesconto: string;
  readonly valorLiquido: string;
};

export type DanfeDuplicata = {
  readonly numero: string;
  readonly vencimento: string;
  readonly valor: string;
};

export type DanfePagamento = {
  readonly forma: string;
  readonly valor: string;
};

export type DanfeData = {
  readonly chaveAcesso: string;
  readonly naturezaOperacao: string;
  readonly numero: string;
  readonly serie: string;
  readonly tipoEmissao?: string;
  readonly dataHoraContingencia?: string;
  readonly dataEmissao: string;
  readonly dataSaida?: string;
  readonly tipoOperacao: string;
  /** tpAmb do XML: '1' producao, '2' homologacao. */
  readonly ambiente?: string;
  readonly emitente: DanfeEmitente;
  readonly destinatario: DanfeDestinatario;
  readonly produtos: readonly DanfeProduto[];
  readonly totais: DanfeTotais;
  readonly transporte: DanfeTransporte;
  readonly fatura?: DanfeFatura;
  readonly duplicatas?: readonly DanfeDuplicata[];
  readonly pagamentos: readonly DanfePagamento[];
  readonly protocolo: string;
  readonly dataAutorizacao: string;
  readonly informacoesComplementares?: string;
  readonly informacoesFisco?: string;
};

const MODALIDADE_FRETE: Record<string, string> = {
  '0': '0-CIF',
  '1': '1-FOB',
  '2': '2-Terceiros',
  '3': '3-Rem. Proprio',
  '4': '4-Dest. Proprio',
  '9': '9-Sem Frete'
};

// Informe Tecnico 2024.002 (v1.11).
const FORMA_PAGAMENTO: Record<string, string> = {
  '01': 'Dinheiro',
  '02': 'Cheque',
  '03': 'Cartao de Credito',
  '04': 'Cartao de Debito',
  '05': 'Cartao da Loja / Crediario',
  '10': 'Vale Alimentacao',
  '11': 'Vale Refeicao',
  '12': 'Vale Presente',
  '13': 'Vale Combustivel',
  '14': 'Duplicata Mercantil',
  '15': 'Boleto Bancario',
  '16': 'Deposito Bancario',
  '17': 'PIX',
  '18': 'Transferencia',
  '19': 'Fidelidade/Cashback',
  '20': 'PIX',
  '21': 'Credito em Loja',
  '22': 'Pagamento Eletronico nao Informado',
  '23': 'PIX Automatico',
  '24': 'TEF Book Transfer',
  '90': 'Sem Pagamento',
  '99': 'Outros'
};

export interface ParseEspelhoOpcoes {
  /** Espelho: Id pode ser marcador não-numérico; chave sai vazia. */
  espelho?: boolean;
}

export function parseNFeXml(xml: string, opts?: ParseEspelhoOpcoes): DanfeData {
  const chaveAcesso = extractAttr(xml, 'infNFe', 'Id')?.replace('NFe', '') ?? '';
  if (!opts?.espelho && (!chaveAcesso || chaveAcesso.length !== 44)) {
    throw new NFeError('XML invalido: chave de acesso nao encontrada em infNFe[@Id]');
  }

  const ide = extractBlock(xml, 'ide');
  const emit = extractBlock(xml, 'emit');
  const dest = extractBlock(xml, 'dest');
  const total = extractBlock(xml, 'total');
  const icmsTot = extractBlock(total, 'ICMSTot');
  const issqnTot = extractBlock(total, 'ISSQNtot');
  const isTot = extractBlock(total, 'ISTot');
  const transp = extractBlock(xml, 'transp');
  const cobr = extractBlock(xml, 'cobr');
  const pag = extractBlock(xml, 'pag');
  const infAdic = extractBlock(xml, 'infAdic');
  const protNFe = extractBlock(xml, 'protNFe');

  const emitEnder = extractBlock(emit, 'enderEmit');
  const destEnder = extractBlock(dest, 'enderDest');

  const modalidadeFrete = xmlTag(transp, 'modFrete') ?? '9';
  const transporta = extractBlock(transp, 'transporta');
  const veicTransp = extractBlock(transp, 'veicTransp');
  const vol = extractBlock(transp, 'vol');

  return {
    // Espelho: nunca carrega chave (marcador ou calculada é descartada).
    chaveAcesso: opts?.espelho ? '' : chaveAcesso,
    naturezaOperacao: xmlTag(ide, 'natOp') ?? '',
    numero: xmlTag(ide, 'nNF') ?? '',
    serie: xmlTag(ide, 'serie') ?? '',
    tipoEmissao: xmlTag(ide, 'tpEmis') ?? undefined,
    dataHoraContingencia: xmlTag(ide, 'dhCont') ? formatDate(xmlTag(ide, 'dhCont')!) : undefined,
    dataEmissao: formatDate(xmlTag(ide, 'dhEmi') ?? ''),
    dataSaida: xmlTag(ide, 'dhSaiEnt') ? formatDate(xmlTag(ide, 'dhSaiEnt')!) : undefined,
    tipoOperacao: xmlTag(ide, 'tpNF') === '0' ? 'ENTRADA' : 'SAIDA',
    ambiente: xmlTag(ide, 'tpAmb') ?? undefined,
    emitente: {
      nome: xmlTag(emit, 'xNome') ?? '',
      fantasia: xmlTag(emit, 'xFant') ?? undefined,
      cnpj: xmlTag(emit, 'CNPJ') ?? '',
      ie: xmlTag(emit, 'IE') ?? '',
      im: xmlTag(emit, 'IM') ?? undefined,
      ieSt: xmlTag(emit, 'IEST') ?? undefined,
      crt: xmlTag(emit, 'CRT') ?? undefined,
      complemento: xmlTag(emitEnder, 'xCpl') ?? undefined,
      endereco: `${xmlTag(emitEnder, 'xLgr') ?? ''}, ${xmlTag(emitEnder, 'nro') ?? ''}`,
      bairro: xmlTag(emitEnder, 'xBairro') ?? '',
      cidade: xmlTag(emitEnder, 'xMun') ?? '',
      uf: xmlTag(emitEnder, 'UF') ?? '',
      cep: xmlTag(emitEnder, 'CEP') ?? '',
      fone: xmlTag(emitEnder, 'fone') ?? undefined
    },
    destinatario: {
      nome: xmlTag(dest, 'xNome') ?? '',
      cnpjCpf: xmlTag(dest, 'CNPJ') ?? xmlTag(dest, 'CPF') ?? '',
      ie: xmlTag(dest, 'IE') ?? undefined,
      complemento: xmlTag(destEnder, 'xCpl') ?? undefined,
      endereco: `${xmlTag(destEnder, 'xLgr') ?? ''}, ${xmlTag(destEnder, 'nro') ?? ''}`,
      bairro: xmlTag(destEnder, 'xBairro') ?? '',
      cidade: xmlTag(destEnder, 'xMun') ?? '',
      uf: xmlTag(destEnder, 'UF') ?? '',
      cep: xmlTag(destEnder, 'CEP') ?? '',
      fone: xmlTag(destEnder, 'fone') ?? undefined
    },
    produtos: parseProdutos(xml),
    totais: {
      bcIcms: xmlTag(icmsTot, 'vBC') ?? '0.00',
      valorIcms: xmlTag(icmsTot, 'vICMS') ?? '0.00',
      bcIcmsSt: xmlTag(icmsTot, 'vBCST') ?? '0.00',
      valorIcmsSt: xmlTag(icmsTot, 'vST') ?? '0.00',
      valorImportacao: xmlTag(icmsTot, 'vII') ?? '0.00',
      valorProdutos: xmlTag(icmsTot, 'vProd') ?? '0.00',
      valorFrete: xmlTag(icmsTot, 'vFrete') ?? '0.00',
      valorSeguro: xmlTag(icmsTot, 'vSeg') ?? '0.00',
      desconto: xmlTag(icmsTot, 'vDesc') ?? '0.00',
      outrasDespesas: xmlTag(icmsTot, 'vOutro') ?? '0.00',
      valorIpi: xmlTag(icmsTot, 'vIPI') ?? '0.00',
      valorNfe: xmlTag(icmsTot, 'vNF') ?? '0.00',
      valorFcp: opcional(icmsTot, 'vFCP'),
      valorFcpSt: opcional(icmsTot, 'vFCPST'),
      valorDifalDestino: opcional(icmsTot, 'vICMSUFDest'),
      valorFcpDestino: opcional(icmsTot, 'vFCPUFDest'),
      bcIcmsMono: opcional(icmsTot, 'qBCMono'),
      valorIcmsMono: opcional(icmsTot, 'vICMSMono'),
      bcIcmsMonoReten: opcional(icmsTot, 'qBCMonoReten'),
      valorIcmsMonoReten: opcional(icmsTot, 'vICMSMonoReten'),
      ibsCbs: parseTotaisIbsCbs(extractBlock(total, 'IBSCBSTot')),
      valorIs: opcional(isTot, 'vIS'),
      issqn: issqnTot
        ? {
            valorServicos: opcional(issqnTot, 'vServ'),
            baseCalculo: opcional(issqnTot, 'vBC'),
            valor: opcional(issqnTot, 'vISS')
          }
        : undefined
    },
    transporte: {
      modalidade: modalidadeFrete,
      freteTexto: MODALIDADE_FRETE[modalidadeFrete] ?? modalidadeFrete,
      nome: xmlTag(transporta, 'xNome') ?? undefined,
      cnpjCpf: xmlTag(transporta, 'CNPJ') ?? xmlTag(transporta, 'CPF') ?? undefined,
      ie: xmlTag(transporta, 'IE') ?? undefined,
      endereco: xmlTag(transporta, 'xEnder') ?? undefined,
      cidade: xmlTag(transporta, 'xMun') ?? undefined,
      uf: xmlTag(transporta, 'UF') ?? undefined,
      codigoAntt: xmlTag(veicTransp, 'RNTC') ?? undefined,
      placa: xmlTag(veicTransp, 'placa') ?? undefined,
      ufVeiculo: xmlTag(veicTransp, 'UF') ?? undefined,
      quantidade: xmlTag(vol, 'qVol') ?? undefined,
      especie: xmlTag(vol, 'esp') ?? undefined,
      marca: xmlTag(vol, 'marca') ?? undefined,
      numeracao: xmlTag(vol, 'nVol') ?? undefined,
      pesoLiquido: xmlTag(vol, 'pesoL') ?? undefined,
      pesoBruto: xmlTag(vol, 'pesoB') ?? undefined,
      volumes: parseVolumes(transp)
    },
    fatura: parseFatura(cobr),
    duplicatas: parseDuplicatas(cobr),
    pagamentos: parsePagamentos(pag),
    protocolo: xmlTag(protNFe, 'nProt') ?? '',
    dataAutorizacao: formatDate(xmlTag(protNFe, 'dhRecbto') ?? ''),
    informacoesComplementares: xmlTag(infAdic, 'infCpl') ?? undefined,
    informacoesFisco: xmlTag(infAdic, 'infAdFisco') ?? undefined
  };
}

function parseVolumes(transp: string): DanfeVolume[] {
  return [...transp.matchAll(/<vol>([\s\S]*?)<\/vol>/g)].map(([, vol]) => ({
    quantidade: opcional(vol, 'qVol'),
    especie: opcional(vol, 'esp'),
    marca: opcional(vol, 'marca'),
    numeracao: opcional(vol, 'nVol'),
    pesoLiquido: opcional(vol, 'pesoL'),
    pesoBruto: opcional(vol, 'pesoB')
  }));
}

function parseProdutos(xml: string): DanfeProduto[] {
  const produtos: DanfeProduto[] = [];
  const detRegex = /<det\s[^>]*>([\s\S]*?)<\/det>/g;
  let match: RegExpExecArray | null;

  while ((match = detRegex.exec(xml)) !== null) {
    const det = match[1];
    const prod = extractBlock(det, 'prod');
    const icmsBlock = extractBlock(det, 'ICMS');
    const ipiBlock = extractBlock(det, 'IPI');

    const icmsInner = icmsBlock.match(/<ICMS\w*>([\s\S]*?)<\/ICMS\w*>/)?.[1] ?? icmsBlock;

    const origem = xmlTag(icmsInner, 'orig') ?? '0';
    const cst = xmlTag(icmsInner, 'CST');
    const csosn = xmlTag(icmsInner, 'CSOSN');
    const origemCsosn = csosn ? `${origem}/${csosn}` : cst ? `${origem}/${cst}` : origem;

    // Sem `orig` no XML (o MEI pode omitir) sai so o codigo: nada e inventado.
    const codigo = csosn ?? cst;
    const situacaoTributaria = codigo
      ? ({
          rotulo: csosn ? 'CSOSN' : 'CST',
          codigo: (xmlTag(icmsInner, 'orig') ?? '') + codigo
        } as const)
      : undefined;

    const ipiInner = ipiBlock.match(/<IPITrib>([\s\S]*?)<\/IPITrib>/)?.[1] ?? '';

    produtos.push({
      codigo: xmlTag(prod, 'cProd') ?? '',
      descricao: xmlTag(prod, 'xProd') ?? '',
      ncm: xmlTag(prod, 'NCM') ?? '',
      origemCsosn,
      cfop: xmlTag(prod, 'CFOP') ?? '',
      unidade: xmlTag(prod, 'uCom') ?? '',
      quantidade: xmlTag(prod, 'qCom') ?? '',
      valorUnitario: xmlTag(prod, 'vUnCom') ?? '',
      valorTotal: xmlTag(prod, 'vProd') ?? '',
      valorDesconto: xmlTag(prod, 'vDesc') ?? '0.00',
      bcIcms: xmlTag(icmsInner, 'vBC') ?? '0.00',
      valorIcms: xmlTag(icmsInner, 'vICMS') ?? '0.00',
      valorIpi: xmlTag(ipiInner, 'vIPI') ?? '0.00',
      aliqIcms: xmlTag(icmsInner, 'pICMS') ?? '0.00',
      aliqIpi: xmlTag(ipiInner, 'pIPI') ?? '0.00',
      bcIpi: opcional(ipiInner, 'vBC'),
      situacaoTributaria,
      informacoesAdicionais: opcional(det, 'infAdProd'),
      ibsCbs: parseIbsCbsItem(extractBlock(det, 'IBSCBS')),
      impostoSeletivo: parseIsItem(extractBlock(det, 'IS'))
    });
  }

  return produtos;
}

function parseIbsCbsItem(bloco: string): DanfeIbsCbsItem | undefined {
  if (!bloco) return undefined;
  const grupo = extractBlock(bloco, 'gIBSCBS');
  const uf = extractBlock(grupo, 'gIBSUF');
  const mun = extractBlock(grupo, 'gIBSMun');
  const cbs = extractBlock(grupo, 'gCBS');

  return {
    classificacao: opcional(bloco, 'cClassTrib'),
    baseCalculo: opcional(grupo, 'vBC'),
    aliqIbsUf: aliquotaImpressa(uf, 'pIBSUF'),
    valorIbsUf: opcional(uf, 'vIBSUF'),
    aliqIbsMun: aliquotaImpressa(mun, 'pIBSMun'),
    valorIbsMun: opcional(mun, 'vIBSMun'),
    aliqCbs: aliquotaImpressa(cbs, 'pCBS'),
    valorCbs: opcional(cbs, 'vCBS')
  };
}

/** NT 2026.010, 4.3: com gRed (reducao ou compra governamental) vale a efetiva. */
function aliquotaImpressa(ente: string, tagVigente: string): string | undefined {
  return opcional(extractBlock(ente, 'gRed'), 'pAliqEfet') ?? opcional(ente, tagVigente);
}

function parseIsItem(bloco: string): DanfeImpostoSeletivoItem | undefined {
  if (!bloco) return undefined;
  return {
    baseCalculo: opcional(bloco, 'vBCIS'),
    aliquota: opcional(bloco, 'pIS'),
    valor: opcional(bloco, 'vIS')
  };
}

function parseTotaisIbsCbs(bloco: string): DanfeTotaisIbsCbs | undefined {
  if (!bloco) return undefined;
  const mono = extractBlock(bloco, 'gMono');
  return {
    valorCbs: opcional(extractBlock(bloco, 'gCBS'), 'vCBS'),
    valorIbsUf: opcional(extractBlock(bloco, 'gIBSUF'), 'vIBSUF'),
    valorIbsMun: opcional(extractBlock(bloco, 'gIBSMun'), 'vIBSMun'),
    valorIbsMono: opcional(mono, 'vIBSMono'),
    valorCbsMono: opcional(mono, 'vCBSMono'),
    valorIbsMonoReten: opcional(mono, 'vIBSMonoReten'),
    valorCbsMonoReten: opcional(mono, 'vCBSMonoReten')
  };
}

function parseFatura(cobr: string): DanfeFatura | undefined {
  if (!cobr) return undefined;
  const fat = extractBlock(cobr, 'fat');
  if (!fat) return undefined;

  return {
    numero: xmlTag(fat, 'nFat') ?? '',
    valorOriginal: xmlTag(fat, 'vOrig') ?? '',
    valorDesconto: xmlTag(fat, 'vDesc') ?? '',
    valorLiquido: xmlTag(fat, 'vLiq') ?? ''
  };
}

function parseDuplicatas(cobr: string): DanfeDuplicata[] | undefined {
  if (!cobr) return undefined;
  const dups: DanfeDuplicata[] = [];
  const dupRegex = /<dup>([\s\S]*?)<\/dup>/g;
  let match: RegExpExecArray | null;

  while ((match = dupRegex.exec(cobr)) !== null) {
    const d = match[1];
    dups.push({
      numero: xmlTag(d, 'nDup') ?? '',
      vencimento: formatDateShort(xmlTag(d, 'dVenc') ?? ''),
      valor: xmlTag(d, 'vDup') ?? '0.00'
    });
  }

  return dups.length > 0 ? dups : undefined;
}

function parsePagamentos(pag: string): DanfePagamento[] {
  const pagamentos: DanfePagamento[] = [];
  const detPagRegex = /<detPag>([\s\S]*?)<\/detPag>/g;
  let match: RegExpExecArray | null;

  while ((match = detPagRegex.exec(pag)) !== null) {
    const d = match[1];
    const tPag = xmlTag(d, 'tPag') ?? '99';
    pagamentos.push({
      forma: FORMA_PAGAMENTO[tPag] ?? `Outros (${tPag})`,
      valor: xmlTag(d, 'vPag') ?? '0.00'
    });
  }

  return pagamentos;
}

function xmlTag(xml: string, tagName: string): string | null {
  const match = xml.match(new RegExp(`<${tagName}>([^<]*)</${tagName}>`));
  return match ? unescapeXml(match[1]) : null;
}

/** Tag opcional: ausente no XML fica indefinida (nunca vira "0.00"). */
function opcional(xml: string, tagName: string): string | undefined {
  return xmlTag(xml, tagName) ?? undefined;
}

// O & sai por ultimo, senao "&amp;lt;" viraria "<".
function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

// Nome exato da tag: sem isso `IS` casava com `ISSQN` e `ICMS` com `ICMSTot`.
function extractBlock(xml: string, tagName: string): string {
  const match = xml.match(new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`));
  return match ? match[0] : '';
}

function extractAttr(xml: string, tagName: string, attr: string): string | null {
  const match = xml.match(new RegExp(`<${tagName}[^>]*${attr}="([^"]+)"`));
  return match ? match[1] : null;
}

/**
 * Data e hora como estao no XML. Nao converte por `Date`: o servidor roda em
 * UTC e a hora impressa sairia adiantada em relacao a da nota.
 */
export function formatDate(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}:\d{2}))?/);
  if (!m) return isoDate;
  const data = `${m[3]}/${m[2]}/${m[1]}`;
  return m[4] ? `${data} ${m[4]}` : data;
}

function formatDateShort(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return dateStr;
  const [yyyy, mm, dd] = dateStr.split('-');
  return `${dd}/${mm}/${yyyy}`;
}
