import { LeitorNotaFiscal } from '@sped/contracts/LeitorNotaFiscal';
import {
  ContribuicaoDoItem,
  DifalDoItem,
  IcmsDoItem,
  ImpostosDoItem,
  ItemDaNota,
  NotaFiscalLida,
  PagamentoDaNota,
  ParticipanteDaNota,
  TotaisDaNota,
  TransportadoraDaNota
} from '@sped/domain/nota-fiscal';
import { centavosOuZero } from '@sped/shared/decimal';
import { XmlIlegivelError } from '@sped/shared/errors/XmlIlegivelError';
import { dataValida } from '@sped/shared/formato';

/**
 * Leitor proprio do XML da NF-e (modelo 55) e da NFC-e (modelo 65), no padrao
 * do `parseNFeCompra` da lib: leitura por tag, sem dependencia externa.
 *
 * Cuidados que este leitor garante (cada um ja causou erro em leitor ingenuo):
 *  - ICMS lido SO de dentro do grupo `<ICMS>`: `vBC` tambem existe em IPI, PIS,
 *    COFINS e IBS/CBS;
 *  - PIS e COFINS lidos so do grupo proprio, nunca de `PISST`/`COFINSST`;
 *  - `vFCP` fica fora do `vICMS` (sao campos separados no XML);
 *  - `vFCPSTRet` e informativo (retido anteriormente), nao e debito;
 *  - `vFCPUFDest` (grupo `ICMSUFDest`) e outro fundo, do DIFAL;
 *  - dinheiro vira centavos por conversao de TEXTO, sem ponto flutuante.
 */

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function desescapar(valor: string): string {
  return valor
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, codigo: string) => String.fromCodePoint(Number(codigo)))
    .replace(/&amp;/g, '&');
}

/** Conteudo do primeiro elemento `<tag>` (nome exato), ou null. */
function bloco(xml: string, tag: string): string | null {
  const t = escaparRegex(tag);
  const m = new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`).exec(xml);
  return m ? m[1] : null;
}

/** Conteudo de todos os elementos `<tag>` (nome exato). */
function blocos(xml: string, tag: string): string[] {
  const t = escaparRegex(tag);
  const regex = new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'g');
  const achados: string[] = [];
  let m = regex.exec(xml);
  while (m) {
    achados.push(m[1]);
    m = regex.exec(xml);
  }
  return achados;
}

/** Texto de um elemento folha `<tag>valor</tag>`, ou null. */
function valor(xml: string | null, tag: string): string | null {
  if (xml === null) return null;
  const t = escaparRegex(tag);
  const m = new RegExp(`<${t}>([^<]*)</${t}>`).exec(xml);
  if (!m) return null;
  const texto = desescapar(m[1]).trim();
  return texto === '' ? null : texto;
}

function obrigatorio(xml: string | null, tag: string, onde: string): string {
  const texto = valor(xml, tag);
  if (texto === null) throw new XmlIlegivelError(`XML sem <${tag}> em ${onde}`);
  return texto;
}

function centavos(xml: string | null, tag: string): number {
  try {
    return centavosOuZero(valor(xml, tag));
  } catch (erro) {
    throw new XmlIlegivelError(`Valor invalido em <${tag}>: ${(erro as Error).message}`);
  }
}

function decimalOuNull(xml: string | null, tag: string): string | null {
  const texto = valor(xml, tag);
  if (texto === null) return null;
  if (!/^\d+(\.\d+)?$/.test(texto)) {
    throw new XmlIlegivelError(`Valor invalido em <${tag}>: "${texto}"`);
  }
  return texto;
}

function dataDe(dataHora: string | null, tag: string): string | null {
  if (dataHora === null) return null;
  const data = dataHora.slice(0, 10);
  if (!dataValida(data)) throw new XmlIlegivelError(`Data invalida em <${tag}>: "${dataHora}"`);
  return data;
}

/** Grupo interno do ICMS (`ICMS00`, `ICMSSN102`, `ICMSST`...), dentro de `<ICMS>`. */
function grupoDoIcms(grupoIcms: string): string | null {
  const m = /<(ICMS[0-9A-Za-z]+)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/.exec(grupoIcms);
  return m ? m[2] : null;
}

function lerIcms(imposto: string, onde: string): IcmsDoItem {
  const grupoIcms = bloco(imposto, 'ICMS');
  if (grupoIcms === null) throw new XmlIlegivelError(`Item sem grupo <ICMS> em ${onde}`);
  const g = grupoDoIcms(grupoIcms);
  if (g === null) throw new XmlIlegivelError(`Grupo <ICMS> sem situacao tributaria em ${onde}`);
  const cst = valor(g, 'CST');
  const csosn = valor(g, 'CSOSN');
  if (cst === null && csosn === null) {
    throw new XmlIlegivelError(`Grupo <ICMS> sem CST nem CSOSN em ${onde}`);
  }
  return {
    origem: obrigatorio(g, 'orig', onde),
    cst,
    csosn,
    vBCCentavos: centavos(g, 'vBC'),
    pICMS: decimalOuNull(g, 'pICMS'),
    vICMSCentavos: centavos(g, 'vICMS'),
    pRedBC: decimalOuNull(g, 'pRedBC'),
    vBCFCPCentavos: centavos(g, 'vBCFCP'),
    pFCP: decimalOuNull(g, 'pFCP'),
    vFCPCentavos: centavos(g, 'vFCP'),
    vBCSTCentavos: centavos(g, 'vBCST'),
    pICMSST: decimalOuNull(g, 'pICMSST'),
    vICMSSTCentavos: centavos(g, 'vICMSST'),
    pFCPST: decimalOuNull(g, 'pFCPST'),
    vFCPSTCentavos: centavos(g, 'vFCPST'),
    vBCSTRetCentavos: centavos(g, 'vBCSTRet'),
    vICMSSTRetCentavos: centavos(g, 'vICMSSTRet'),
    vFCPSTRetCentavos: centavos(g, 'vFCPSTRet'),
    vICMSDesonCentavos: centavos(g, 'vICMSDeson'),
    pCredSN: decimalOuNull(g, 'pCredSN'),
    vCredICMSSNCentavos: centavos(g, 'vCredICMSSN')
  };
}

function lerDifal(imposto: string): DifalDoItem | null {
  const g = bloco(imposto, 'ICMSUFDest');
  if (g === null) return null;
  return {
    vICMSUFDestCentavos: centavos(g, 'vICMSUFDest'),
    vFCPUFDestCentavos: centavos(g, 'vFCPUFDest'),
    vICMSUFRemetCentavos: centavos(g, 'vICMSUFRemet')
  };
}

function lerContribuicao(imposto: string, grupo: 'PIS' | 'COFINS'): ContribuicaoDoItem {
  const g = bloco(imposto, grupo);
  return {
    cst: valor(g, 'CST'),
    valorCentavos: centavos(g, grupo === 'PIS' ? 'vPIS' : 'vCOFINS')
  };
}

/**
 * Le os impostos de um item a partir do conteudo do seu `<det>` (ou do
 * `<imposto>`). Exportada para o ERP usar no lugar de leitor proprio.
 */
export function lerImpostosDoItem(detXml: string, onde = 'item'): ImpostosDoItem {
  const imposto = bloco(detXml, 'imposto') ?? detXml;
  const ipi = bloco(imposto, 'IPI');
  return {
    icms: lerIcms(imposto, onde),
    difal: lerDifal(imposto),
    ipi: {
      cst: valor(ipi, 'CST'),
      vIPICentavos: centavos(ipi, 'vIPI'),
      // `impostoDevol` e irmao de `imposto` no `det`, nao filho.
      vIPIDevolCentavos: centavos(bloco(detXml, 'impostoDevol'), 'vIPIDevol')
    },
    pis: lerContribuicao(imposto, 'PIS'),
    cofins: lerContribuicao(imposto, 'COFINS'),
    vIICentavos: centavos(bloco(imposto, 'II'), 'vII')
  };
}

function lerItens(infNFe: string): ItemDaNota[] {
  const regex = /<det\s+nItem="(\d+)"[^>]*>([\s\S]*?)<\/det>/g;
  const itens: ItemDaNota[] = [];
  let m = regex.exec(infNFe);
  while (m) {
    const numero = Number(m[1]);
    const det = m[2];
    const onde = `item ${numero}`;
    const prod = bloco(det, 'prod');
    if (prod === null) throw new XmlIlegivelError(`XML sem <prod> em ${onde}`);
    const quantidade = obrigatorio(prod, 'qCom', onde);
    if (!/^\d+(\.\d+)?$/.test(quantidade)) {
      throw new XmlIlegivelError(`Quantidade invalida em ${onde}: "${quantidade}"`);
    }
    itens.push({
      numero,
      codigoProduto: obrigatorio(prod, 'cProd', onde),
      descricao: obrigatorio(prod, 'xProd', onde),
      ncm: valor(prod, 'NCM') ?? '',
      cfop: obrigatorio(prod, 'CFOP', onde),
      unidade: obrigatorio(prod, 'uCom', onde),
      quantidade,
      vProdCentavos: centavos(prod, 'vProd'),
      vDescCentavos: centavos(prod, 'vDesc'),
      vFreteCentavos: centavos(prod, 'vFrete'),
      vSegCentavos: centavos(prod, 'vSeg'),
      vOutroCentavos: centavos(prod, 'vOutro'),
      impostos: lerImpostosDoItem(det, onde)
    });
    m = regex.exec(infNFe);
  }
  return itens;
}

function lerParticipante(grupo: string, tagEndereco: string): ParticipanteDaNota {
  const endereco = bloco(grupo, tagEndereco);
  const fora = endereco === null ? grupo : grupo.replace(endereco, '');
  return {
    cnpj: valor(fora, 'CNPJ'),
    cpf: valor(fora, 'CPF'),
    idEstrangeiro: valor(fora, 'idEstrangeiro'),
    nome: valor(fora, 'xNome') ?? '',
    inscricaoEstadual: valor(fora, 'IE'),
    uf: valor(endereco, 'UF'),
    codigoMunicipio: valor(endereco, 'cMun'),
    codigoPais: valor(endereco, 'cPais'),
    logradouro: valor(endereco, 'xLgr'),
    numero: valor(endereco, 'nro'),
    complemento: valor(endereco, 'xCpl'),
    bairro: valor(endereco, 'xBairro')
  };
}

function lerTotais(infNFe: string): TotaisDaNota {
  const t = bloco(bloco(infNFe, 'total') ?? '', 'ICMSTot');
  if (t === null) throw new XmlIlegivelError('XML sem <ICMSTot>');
  return {
    vBCCentavos: centavos(t, 'vBC'),
    vICMSCentavos: centavos(t, 'vICMS'),
    vICMSDesonCentavos: centavos(t, 'vICMSDeson'),
    vFCPCentavos: centavos(t, 'vFCP'),
    vBCSTCentavos: centavos(t, 'vBCST'),
    vSTCentavos: centavos(t, 'vST'),
    vFCPSTCentavos: centavos(t, 'vFCPST'),
    vFCPSTRetCentavos: centavos(t, 'vFCPSTRet'),
    vFCPUFDestCentavos: centavos(t, 'vFCPUFDest'),
    vICMSUFDestCentavos: centavos(t, 'vICMSUFDest'),
    vProdCentavos: centavos(t, 'vProd'),
    vFreteCentavos: centavos(t, 'vFrete'),
    vSegCentavos: centavos(t, 'vSeg'),
    vDescCentavos: centavos(t, 'vDesc'),
    vIICentavos: centavos(t, 'vII'),
    vIPICentavos: centavos(t, 'vIPI'),
    vPISCentavos: centavos(t, 'vPIS'),
    vCOFINSCentavos: centavos(t, 'vCOFINS'),
    vOutroCentavos: centavos(t, 'vOutro'),
    vNFCentavos: centavos(t, 'vNF')
  };
}

function lerPagamentos(infNFe: string): PagamentoDaNota[] {
  const pag = bloco(infNFe, 'pag');
  if (pag === null) return [];
  return blocos(pag, 'detPag').map((det) => ({
    tPag: obrigatorio(det, 'tPag', 'pagamento'),
    vPagCentavos: centavos(det, 'vPag'),
    indPag: valor(det, 'indPag'),
    cnpjInstituicao: valor(bloco(det, 'card'), 'CNPJ')
  }));
}

function lerTransportadora(transp: string | null): TransportadoraDaNota | null {
  const t = bloco(transp ?? '', 'transporta');
  if (t === null) return null;
  return { nome: valor(t, 'xNome'), cnpj: valor(t, 'CNPJ'), cpf: valor(t, 'CPF') };
}

/** Le a nota inteira. Lanca `XmlIlegivelError` se algo essencial faltar. */
export function lerNotaFiscal(xml: string): NotaFiscalLida {
  const abertura = /<infNFe\b[^>]*\bId="NFe([0-9A-Za-z]+)"[^>]*>/.exec(xml);
  if (!abertura) {
    throw new XmlIlegivelError('XML sem <infNFe Id="NFe..."> (nao e NF-e/NFC-e)');
  }
  const chave = abertura[1].toUpperCase();
  if (chave.length !== 44) {
    throw new XmlIlegivelError(`Chave de acesso com ${chave.length} caracteres (esperado 44)`);
  }
  const fim = xml.indexOf('</infNFe>', abertura.index);
  if (fim < 0) throw new XmlIlegivelError('XML truncado: </infNFe> nao encontrado');
  const infNFe = xml.slice(abertura.index + abertura[0].length, fim);

  const ide = bloco(infNFe, 'ide');
  if (ide === null) throw new XmlIlegivelError('XML sem <ide>');
  const emit = bloco(infNFe, 'emit');
  if (emit === null) throw new XmlIlegivelError('XML sem <emit>');
  const dest = bloco(infNFe, 'dest');
  const transp = bloco(infNFe, 'transp');
  const itens = lerItens(infNFe);
  if (itens.length === 0) throw new XmlIlegivelError('XML sem itens (<det>)');

  const dataEmissao = dataDe(obrigatorio(ide, 'dhEmi', 'ide'), 'dhEmi') as string;
  const protocolo = bloco(xml.slice(fim), 'infProt');

  return {
    chave,
    modelo: obrigatorio(ide, 'mod', 'ide'),
    serie: obrigatorio(ide, 'serie', 'ide'),
    numero: obrigatorio(ide, 'nNF', 'ide'),
    dataEmissao,
    dataSaidaEntrada: dataDe(valor(ide, 'dhSaiEnt'), 'dhSaiEnt'),
    tipoOperacao: obrigatorio(ide, 'tpNF', 'ide'),
    finalidade: obrigatorio(ide, 'finNFe', 'ide'),
    ambiente: obrigatorio(ide, 'tpAmb', 'ide'),
    destinoOperacao: valor(ide, 'idDest'),
    statusProtocolo: valor(protocolo, 'cStat'),
    regimeEmitente: valor(emit, 'CRT'),
    emitente: lerParticipante(emit, 'enderEmit'),
    destinatario: dest === null ? null : lerParticipante(dest, 'enderDest'),
    itens,
    totais: lerTotais(infNFe),
    modalidadeFrete: valor(transp, 'modFrete'),
    transportadora: lerTransportadora(transp),
    pagamentos: lerPagamentos(infNFe)
  };
}

/** Implementacao padrao do contrato `LeitorNotaFiscal`. */
export class LeitorNFeXml implements LeitorNotaFiscal {
  ler(xml: string): NotaFiscalLida {
    return lerNotaFiscal(xml);
  }
}
