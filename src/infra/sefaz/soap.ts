import { ehAutorizacaoDeUso } from '@brasil-fiscal/core';
import { NFeError } from '@nfe/shared/errors/NFeError';

const NFE_NAMESPACE = 'http://www.portalfiscal.inf.br/nfe';

type SoapService = 'NFeAutorizacao4' | 'NFeConsultaProtocolo4';

const WSDL_NAMESPACE: Record<SoapService, string> = {
  NFeAutorizacao4: `${NFE_NAMESPACE}/wsdl/NFeAutorizacao4`,
  NFeConsultaProtocolo4: `${NFE_NAMESPACE}/wsdl/NFeConsultaProtocolo4`
};

export const SOAP_ACTIONS: Record<SoapService, string> = {
  NFeAutorizacao4: `${NFE_NAMESPACE}/wsdl/NFeAutorizacao4/nfeAutorizacaoLote`,
  NFeConsultaProtocolo4: `${NFE_NAMESPACE}/wsdl/NFeConsultaProtocolo4/nfeConsultaNF`
};

/**
 * Monta envelope SOAP para envio sincrono de NFe (NFeAutorizacao4).
 */
export function buildAutorizacaoEnvelope(
  signedNFeXml: string,
  idLote: string = '1'
): string {
  const innerXml = signedNFeXml.replace(/<\?xml[^?]*\?>\s*/g, '');

  return [
    '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">',
    '<soap:Body>',
    `<nfeDadosMsg xmlns="${WSDL_NAMESPACE.NFeAutorizacao4}">`,
    `<enviNFe versao="4.00" xmlns="${NFE_NAMESPACE}">`,
    `<idLote>${idLote}</idLote>`,
    '<indSinc>1</indSinc>',
    innerXml,
    '</enviNFe>',
    '</nfeDadosMsg>',
    '</soap:Body>',
    '</soap:Envelope>'
  ].join('');
}

/**
 * Monta envelope SOAP para consulta de protocolo (NFeConsultaProtocolo4).
 */
export function buildConsultaEnvelope(
  chaveAcesso: string,
  tpAmb: '1' | '2'
): string {
  return [
    '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">',
    '<soap:Body>',
    `<nfeDadosMsg xmlns="${WSDL_NAMESPACE.NFeConsultaProtocolo4}">`,
    `<consSitNFe versao="4.00" xmlns="${NFE_NAMESPACE}">`,
    `<tpAmb>${tpAmb}</tpAmb>`,
    '<xServ>CONSULTAR</xServ>',
    `<chNFe>${chaveAcesso}</chNFe>`,
    '</consSitNFe>',
    '</nfeDadosMsg>',
    '</soap:Body>',
    '</soap:Envelope>'
  ].join('');
}

/**
 * Extrai o conteudo dentro de <soap12:Body> ou <soapenv:Body>.
 */
export function extractSoapBody(soapXml: string): string {
  const match = soapXml.match(/<(?:soap12|soapenv|soap):Body[^>]*>([\s\S]*?)<\/(?:soap12|soapenv|soap):Body>/i);
  if (!match) {
    throw new NFeError('Resposta SOAP invalida: Body nao encontrado');
  }
  return match[1].trim();
}

/**
 * Mensagem da SEFAZ ao emissor no protocolo (protNFe: pares cMsg/xMsg, ate 5
 * ocorrencias no leiaute). No cStat 120 sao os ALERTAS da autorizacao (NT
 * 2026.002 v1.00, item 2.3): alerta nao e rejeicao, a nota foi autorizada e
 * nao precisa ser corrigida. O leiaute permite o par em qualquer protocolo —
 * a lib devolve sempre que vier; so e "alerta" quando o cStat for 120.
 */
export type AlertaSefaz = {
  readonly codigo: string;
  readonly mensagem: string;
};

export type AutorizacaoResult = {
  readonly cStat: string;
  readonly xMotivo: string;
  readonly nProt?: string;
  readonly dhRecbto?: string;
  readonly chNFe?: string;
  readonly xmlProtocolado?: string;
  /** Alertas do protocolo (cMsg/xMsg); ausente quando a SEFAZ nao mandou nenhum. */
  readonly alertas?: readonly AlertaSefaz[];
};

/**
 * Parseia a resposta de NFeAutorizacao4.
 * Extrai campos do <protNFe> dentro de <retEnviNFe>.
 */
export function parseAutorizacaoResponse(body: string): AutorizacaoResult {
  const cStatLote = extractTag(body, 'cStat');
  if (!cStatLote) {
    throw new NFeError('Resposta da SEFAZ sem cStat');
  }

  // cStat do lote (nivel retEnviNFe)
  // 104 = Lote processado — verificar protNFe individual
  if (cStatLote !== '104') {
    return {
      cStat: cStatLote,
      xMotivo: extractTag(body, 'xMotivo') ?? 'Motivo desconhecido'
    };
  }

  // Extrai protNFe
  const protNFe = body.match(/<protNFe[^>]*>([\s\S]*?)<\/protNFe>/);
  if (!protNFe) {
    throw new NFeError('Resposta da SEFAZ sem protNFe');
  }

  const proto = protNFe[1];
  return {
    cStat: extractTag(proto, 'cStat') ?? cStatLote,
    xMotivo: extractTag(proto, 'xMotivo') ?? 'Motivo desconhecido',
    nProt: extractTag(proto, 'nProt') ?? undefined,
    dhRecbto: extractTag(proto, 'dhRecbto') ?? undefined,
    chNFe: extractTag(proto, 'chNFe') ?? undefined,
    xmlProtocolado: protNFe[0] ? `<protNFe versao="4.00">${proto}</protNFe>` : undefined,
    alertas: extractAlertas(proto)
  };
}

export type ConsultaResult = {
  readonly cStat: string;
  readonly xMotivo: string;
  readonly nProt?: string;
  readonly dhRecbto?: string;
  /** Bloco <protNFe> completo (p/ montar o nfeProc em conciliações). */
  readonly xmlProtocolo?: string;
  /** cStat do protocolo de autorizacao (protNFe), quando a resposta o traz. */
  readonly cStatProtocolo?: string;
  /** Alertas do protocolo (cMsg/xMsg); ausente quando a SEFAZ nao mandou nenhum. */
  readonly alertas?: readonly AlertaSefaz[];
};

/**
 * Parseia a resposta de NFeConsultaProtocolo4.
 * Extrai campos do <retConsSitNFe>.
 */
export function parseConsultaResponse(body: string): ConsultaResult {
  const protNFe = body.match(/(<protNFe[^>]*>[\s\S]*?<\/protNFe>)/);
  const protocolo = protNFe ? protNFe[1] : null;

  // O cStat do retConsSitNFe (topo) e a SITUACAO ATUAL da nota; o do protNFe
  // e o do protocolo ORIGINAL de autorizacao. Nota cancelada vem com 101 no
  // topo e o protocolo de autorizacao (100/150) dentro — ler o cStat do
  // protocolo faria a nota cancelada voltar como autorizada.
  const topo = body
    .replace(/<protNFe[^>]*>[\s\S]*?<\/protNFe>/g, '')
    .replace(/<retCancNFe[^>]*>[\s\S]*?<\/retCancNFe>/g, '')
    .replace(/<procEventoNFe[^>]*>[\s\S]*?<\/procEventoNFe>/g, '');
  const cStatTopo = extractTag(topo, 'cStat');
  const cStatProtocolo = protocolo ? extractTag(protocolo, 'cStat') : null;

  // Situacao "autorizada" com protocolo tambem de autorizacao: vale o codigo
  // do protocolo, que e o especifico (150 fora de prazo, 120 com alerta).
  // Qualquer outra situacao (101 cancelada, 110 denegada, 217...) vale a do topo.
  const usaProtocolo =
    cStatProtocolo !== null &&
    (cStatTopo === null ||
      (ehAutorizacaoDeUso(cStatTopo) && ehAutorizacaoDeUso(cStatProtocolo)));
  const cStat = usaProtocolo ? cStatProtocolo : cStatTopo;
  if (!cStat) {
    throw new NFeError('Resposta de consulta sem cStat');
  }
  const origemMotivo = usaProtocolo && protocolo ? protocolo : topo;

  return {
    cStat,
    xMotivo: extractTag(origemMotivo, 'xMotivo') ?? 'Motivo desconhecido',
    nProt: extractTag(protocolo ?? topo, 'nProt') ?? undefined,
    dhRecbto: extractTag(protocolo ?? topo, 'dhRecbto') ?? undefined,
    xmlProtocolo: protocolo ?? undefined,
    cStatProtocolo: cStatProtocolo ?? undefined,
    alertas: protocolo ? extractAlertas(protocolo) : undefined
  };
}

/**
 * Pares cMsg/xMsg do protocolo, na ordem em que vieram. Devolve `undefined`
 * quando nao ha alerta (o campo fica ausente do resultado).
 */
function extractAlertas(protocolo: string): readonly AlertaSefaz[] | undefined {
  const alertas: AlertaSefaz[] = [];
  const par = /<cMsg>([^<]*)<\/cMsg>\s*<xMsg>([^<]*)<\/xMsg>/g;
  for (let m = par.exec(protocolo); m !== null; m = par.exec(protocolo)) {
    alertas.push({ codigo: m[1].trim(), mensagem: m[2].trim() });
  }
  return alertas.length > 0 ? alertas : undefined;
}

function extractTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
  return match ? match[1] : null;
}
