/**
 * Montador de XML de NF-e/NFC-e para os testes. TODOS os dados sao ficticios:
 * empresas, CNPJ, inscricoes, enderecos e chaves foram inventados.
 */

export const LOJA = {
  cnpj: '11222333000181',
  nome: 'LOJA EXEMPLO COMERCIO LTDA',
  ie: '240000019',
  uf: 'AL',
  cMun: '2704302'
};

export const FORNECEDOR_AL = {
  cnpj: '22333444000102',
  nome: 'DISTRIBUIDORA FICTICIA DE ALAGOAS LTDA',
  ie: '240000027',
  uf: 'AL',
  cMun: '2704302'
};

export const FORNECEDOR_PE = {
  cnpj: '33444555000103',
  nome: 'ATACADO IMAGINARIO DE PERNAMBUCO SA',
  ie: '0300000035',
  uf: 'PE',
  cMun: '2611606'
};

export const CLIENTE = {
  cnpj: '44555666000104',
  nome: 'CLIENTE INVENTADO LTDA',
  ie: '240000043',
  uf: 'AL',
  cMun: '2704302'
};

export type ParteDeTeste = {
  cnpj: string;
  nome: string;
  ie?: string;
  uf: string;
  cMun: string;
  logradouro?: string;
  crt?: string;
};

export type ItemDeTeste = {
  cProd?: string;
  xProd?: string;
  ncm?: string;
  cfop: string;
  uCom?: string;
  qCom?: string;
  /** Valores em centavos. */
  vProd: number;
  vDesc?: number;
  vFrete?: number;
  vOutro?: number;
  orig?: string;
  cst?: string;
  csosn?: string;
  vBC?: number;
  pICMS?: string;
  vICMS?: number;
  pRedBC?: string;
  pFCP?: string;
  vFCP?: number;
  vBCST?: number;
  vICMSST?: number;
  vFCPST?: number;
  vFCPSTRet?: number;
  vICMSDeson?: number;
  vIPI?: number;
  /** IPI devolvido (grupo `impostoDevol`). */
  vIPIDevol?: number;
  /** ICMS61: monofasico cobrado anteriormente (quantidade, R$ por unidade, valor em centavos). */
  mono?: { q: string; adRem: string; v: number };
  /** Inclui o grupo ICMSUFDest (DIFAL). */
  difal?: boolean;
};

export type PagamentoDeTeste = { tPag: string; vPag?: number; indPag?: string; cnpj?: string };

export type NotaDeTeste = {
  modelo?: '55' | '65' | string;
  serie?: string;
  numero: number;
  /** "AAAA-MM-DD". */
  data: string;
  dataSaida?: string;
  tpNF?: string;
  finNFe?: string;
  tpAmb?: string;
  idDest?: string;
  emit: ParteDeTeste;
  dest?: ParteDeTeste | null;
  itens: ItemDeTeste[];
  modFrete?: string;
  pagamentos?: PagamentoDeTeste[];
  /** null = XML sem protocolo. */
  cStat?: string | null;
  /** Sobrescreve o vNF calculado (centavos). */
  vNF?: number;
};

export function dinheiro(centavos: number): string {
  const texto = String(centavos).padStart(3, '0');
  return `${texto.slice(0, -2)}.${texto.slice(-2)}`;
}

function tag(nome: string, valor: string | undefined): string {
  return valor === undefined ? '' : `<${nome}>${valor}</${nome}>`;
}

function valor(nome: string, centavos: number | undefined): string {
  return centavos === undefined ? '' : `<${nome}>${dinheiro(centavos)}</${nome}>`;
}

/** Chave de 44 digitos ficticia, derivada dos dados da nota (DV fixo em 0). */
export function chaveDe(nota: NotaDeTeste): string {
  const aamm = nota.data.slice(2, 4) + nota.data.slice(5, 7);
  const uf = nota.emit.uf === 'PE' ? '26' : '27';
  return (
    uf +
    aamm +
    nota.emit.cnpj +
    (nota.modelo ?? '55') +
    (nota.serie ?? '1').padStart(3, '0') +
    String(nota.numero).padStart(9, '0') +
    '1' +
    String(nota.numero).padStart(8, '0') +
    '0'
  );
}

function parte(nome: 'emit' | 'dest', p: ParteDeTeste): string {
  const endereco = nome === 'emit' ? 'enderEmit' : 'enderDest';
  return (
    `<${nome}><CNPJ>${p.cnpj}</CNPJ><xNome>${p.nome}</xNome>` +
    `<${endereco}><xLgr>${p.logradouro ?? 'RUA DAS FLORES'}</xLgr><nro>100</nro>` +
    `<xBairro>CENTRO</xBairro><cMun>${p.cMun}</cMun><xMun>CIDADE</xMun><UF>${p.uf}</UF>` +
    `<CEP>57000000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></${endereco}>` +
    tag('IE', p.ie) +
    (nome === 'emit' ? `<CRT>${p.crt ?? '3'}</CRT>` : '<indIEDest>1</indIEDest>') +
    `</${nome}>`
  );
}

function icms(item: ItemDeTeste): string {
  const grupo = item.csosn ? `ICMSSN${item.csosn}` : `ICMS${item.cst ?? '00'}`;
  return (
    `<ICMS><${grupo}><orig>${item.orig ?? '0'}</orig>` +
    (item.csosn ? `<CSOSN>${item.csosn}</CSOSN>` : `<CST>${item.cst ?? '00'}</CST>`) +
    tag('pRedBC', item.pRedBC) +
    valor('vBC', item.vBC) +
    tag('pICMS', item.pICMS) +
    valor('vICMS', item.vICMS) +
    valor('vICMSDeson', item.vICMSDeson) +
    tag('pFCP', item.pFCP) +
    valor('vFCP', item.vFCP) +
    valor('vBCST', item.vBCST) +
    valor('vICMSST', item.vICMSST) +
    valor('vFCPST', item.vFCPST) +
    valor('vFCPSTRet', item.vFCPSTRet) +
    (item.mono
      ? tag('qBCMonoRet', item.mono.q) +
        tag('adRemICMSRet', item.mono.adRem) +
        valor('vICMSMonoRet', item.mono.v)
      : '') +
    `</${grupo}></ICMS>`
  );
}

function det(item: ItemDeTeste, numero: number): string {
  return (
    `<det nItem="${numero}"><prod><cProd>${item.cProd ?? `F${numero}`}</cProd><cEAN>SEM GTIN</cEAN>` +
    `<xProd>${item.xProd ?? `PRODUTO FICTICIO ${numero}`}</xProd>` +
    `<NCM>${item.ncm ?? '22021000'}</NCM><CFOP>${item.cfop}</CFOP>` +
    `<uCom>${item.uCom ?? 'UN'}</uCom><qCom>${item.qCom ?? '1.0000'}</qCom>` +
    `<vUnCom>${dinheiro(item.vProd)}</vUnCom><vProd>${dinheiro(item.vProd)}</vProd>` +
    '<cEANTrib>SEM GTIN</cEANTrib><uTrib>UN</uTrib><qTrib>1.0000</qTrib>' +
    `<vUnTrib>${dinheiro(item.vProd)}</vUnTrib>` +
    valor('vFrete', item.vFrete) +
    valor('vDesc', item.vDesc) +
    valor('vOutro', item.vOutro) +
    '<indTot>1</indTot></prod><imposto>' +
    icms(item) +
    (item.vIPI !== undefined
      ? `<IPI><cEnq>999</cEnq><IPITrib><CST>50</CST><vBC>${dinheiro(item.vProd)}</vBC>` +
        `<pIPI>5.00</pIPI><vIPI>${dinheiro(item.vIPI)}</vIPI></IPITrib></IPI>`
      : '') +
    // vBC do PIS diferente do ICMS de proposito: o leitor nao pode confundir os grupos.
    '<PIS><PISAliq><CST>01</CST><vBC>1.11</vBC><pPIS>1.65</pPIS><vPIS>0.02</vPIS></PISAliq></PIS>' +
    '<COFINS><COFINSAliq><CST>01</CST><vBC>1.11</vBC><pCOFINS>7.60</pCOFINS>' +
    '<vCOFINS>0.08</vCOFINS></COFINSAliq></COFINS>' +
    (item.difal
      ? '<ICMSUFDest><vBCUFDest>10.00</vBCUFDest><pFCPUFDest>2.00</pFCPUFDest>' +
        '<pICMSUFDest>18.00</pICMSUFDest><pICMSInter>12.00</pICMSInter>' +
        '<vFCPUFDest>0.20</vFCPUFDest><vICMSUFDest>0.60</vICMSUFDest>' +
        '<vICMSUFRemet>0.00</vICMSUFRemet></ICMSUFDest>'
      : '') +
    '</imposto>' +
    (item.vIPIDevol !== undefined
      ? `<impostoDevol><pDevol>100.00</pDevol><IPI><vIPIDevol>${dinheiro(item.vIPIDevol)}</vIPIDevol></IPI></impostoDevol>`
      : '') +
    '</det>'
  );
}

function soma(itens: ItemDeTeste[], campo: keyof ItemDeTeste): number {
  return itens.reduce((total, item) => total + ((item[campo] as number | undefined) ?? 0), 0);
}

export function montarNota(nota: NotaDeTeste): string {
  const modelo = nota.modelo ?? '55';
  const itens = nota.itens;
  const vNF =
    nota.vNF ??
    soma(itens, 'vProd') -
      soma(itens, 'vDesc') +
      soma(itens, 'vFrete') +
      soma(itens, 'vOutro') +
      soma(itens, 'vICMSST') +
      soma(itens, 'vFCPST') +
      soma(itens, 'vIPI') +
      soma(itens, 'vIPIDevol') -
      soma(itens, 'vICMSDeson');
  const pagamentos = nota.pagamentos ?? [{ tPag: '01' }];
  const dest = nota.dest === undefined ? (modelo === '65' ? null : CLIENTE) : nota.dest;
  const cStat = nota.cStat === undefined ? '100' : nota.cStat;
  const chave = chaveDe(nota);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">' +
    `<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe versao="4.00" Id="NFe${chave}">` +
    `<ide><cUF>27</cUF><cNF>${String(nota.numero).padStart(8, '0')}</cNF>` +
    `<natOp>OPERACAO FICTICIA</natOp><mod>${modelo}</mod><serie>${nota.serie ?? '1'}</serie>` +
    `<nNF>${nota.numero}</nNF><dhEmi>${nota.data}T10:00:00-03:00</dhEmi>` +
    (nota.dataSaida ? `<dhSaiEnt>${nota.dataSaida}T12:00:00-03:00</dhSaiEnt>` : '') +
    `<tpNF>${nota.tpNF ?? '1'}</tpNF><idDest>${nota.idDest ?? '1'}</idDest>` +
    `<cMunFG>2704302</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>0</cDV>` +
    `<tpAmb>${nota.tpAmb ?? '1'}</tpAmb><finNFe>${nota.finNFe ?? '1'}</finNFe>` +
    '<indFinal>1</indFinal><indPres>1</indPres><procEmi>0</procEmi><verProc>1</verProc></ide>' +
    parte('emit', nota.emit) +
    (dest ? parte('dest', dest) : '') +
    itens.map((item, i) => det(item, i + 1)).join('') +
    '<total><ICMSTot>' +
    `<vBC>${dinheiro(soma(itens, 'vBC'))}</vBC><vICMS>${dinheiro(soma(itens, 'vICMS'))}</vICMS>` +
    `<vICMSDeson>${dinheiro(soma(itens, 'vICMSDeson'))}</vICMSDeson>` +
    `<vFCP>${dinheiro(soma(itens, 'vFCP'))}</vFCP>` +
    `<vBCST>${dinheiro(soma(itens, 'vBCST'))}</vBCST><vST>${dinheiro(soma(itens, 'vICMSST'))}</vST>` +
    `<vFCPST>${dinheiro(soma(itens, 'vFCPST'))}</vFCPST>` +
    `<vFCPSTRet>${dinheiro(soma(itens, 'vFCPSTRet'))}</vFCPSTRet>` +
    `<vProd>${dinheiro(soma(itens, 'vProd'))}</vProd><vFrete>${dinheiro(soma(itens, 'vFrete'))}</vFrete>` +
    `<vSeg>0.00</vSeg><vDesc>${dinheiro(soma(itens, 'vDesc'))}</vDesc><vII>0.00</vII>` +
    `<vIPI>${dinheiro(soma(itens, 'vIPI'))}</vIPI><vIPIDevol>${dinheiro(soma(itens, 'vIPIDevol'))}</vIPIDevol>` +
    `<vPIS>${dinheiro(2 * itens.length)}</vPIS><vCOFINS>${dinheiro(8 * itens.length)}</vCOFINS>` +
    `<vOutro>${dinheiro(soma(itens, 'vOutro'))}</vOutro><vNF>${dinheiro(vNF)}</vNF>` +
    '</ICMSTot></total>' +
    `<transp><modFrete>${nota.modFrete ?? '9'}</modFrete></transp>` +
    '<pag>' +
    pagamentos
      .map(
        (p) =>
          '<detPag>' +
          tag('indPag', p.indPag) +
          `<tPag>${p.tPag}</tPag><vPag>${dinheiro(p.vPag ?? vNF)}</vPag>` +
          (p.cnpj ? `<card><tpIntegra>1</tpIntegra><CNPJ>${p.cnpj}</CNPJ></card>` : '') +
          '</detPag>'
      )
      .join('') +
    '</pag></infNFe></NFe>' +
    (cStat === null
      ? ''
      : `<protNFe versao="4.00"><infProt><tpAmb>${nota.tpAmb ?? '1'}</tpAmb>` +
        `<chNFe>${chave}</chNFe><dhRecbto>${nota.data}T10:01:00-03:00</dhRecbto>` +
        `<nProt>127270000000001</nProt><cStat>${cStat}</cStat>` +
        '<xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe>') +
    '</nfeProc>'
  );
}
