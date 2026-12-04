import { createHash } from 'node:crypto';
import { NFeError } from '@nfe/shared/errors/NFeError';

export type NFCeQRCodeParams = {
  readonly urlQRCode: string;
  readonly chNFe: string;
  readonly tpAmb: '1' | '2';
  readonly cDest: string;
  readonly cIdToken: string;
  readonly csc: string;
  /** Campos obrigatorios apenas para contingencia offline (tpEmis=9) */
  readonly dhEmi?: string;
  readonly vNF?: string;
  readonly vICMS?: string;
  readonly digVal?: string;
  readonly tpEmis?: number;
};

/**
 * Gera a URL do QR Code v2 da NFC-e.
 *
 * Online (tpEmis != 9):
 *   ?p={chNFe}|2|{tpAmb}|{cDest}|{cHashQRCode}
 *   cHashQRCode = SHA1({chNFe}|2|{tpAmb}|{cIdToken}{CSC})
 *
 * Offline (tpEmis = 9, MOC 3.2.2):
 *   ?p={chNFe}|2|{tpAmb}|{dia}|{vNF}|{digVal_hex}|{cIdToken}|{cHashQRCode}
 *   dia = dia da dhEmi com 2 digitos (DD); cIdToken sem zeros nao significativos
 *   cHashQRCode = SHA1({chNFe}|2|{tpAmb}|{dia}|{vNF}|{digVal_hex}|{cIdToken}{CSC})
 */
export function buildNFCeQRCodeUrl(params: NFCeQRCodeParams): string {
  const nVersao = '2';
  const isOffline = params.tpEmis === 9;

  if (isOffline) {
    return buildOfflineQRCode(params, nVersao);
  }

  return buildOnlineQRCode(params, nVersao);
}

function buildOnlineQRCode(params: NFCeQRCodeParams, nVersao: string): string {
  const cIdTokenNum = String(Number(params.cIdToken));

  const payload = params.chNFe + '|' + nVersao + '|' + params.tpAmb + '|' + cIdTokenNum;

  const hashInput = payload + params.csc;
  const cHashQRCode = createHash('sha1').update(hashInput).digest('hex').toUpperCase();

  return params.urlQRCode + '?p=' + payload + '|' + cHashQRCode;
}

function buildOfflineQRCode(params: NFCeQRCodeParams, nVersao: string): string {
  if (!params.dhEmi) {
    throw new NFeError('QR offline (tpEmis 9) exige dhEmi');
  }
  if (!params.vNF) {
    throw new NFeError('QR offline (tpEmis 9) exige vNF');
  }
  if (!params.digVal) {
    throw new NFeError('QR offline (tpEmis 9) exige digVal (Signature/DigestValue)');
  }
  const dia = extractDia(params.dhEmi);
  const digValHex = toHex(params.digVal);
  const cIdTokenNum = String(Number(params.cIdToken));

  const payload =
    params.chNFe +
    '|' +
    nVersao +
    '|' +
    params.tpAmb +
    '|' +
    dia +
    '|' +
    params.vNF +
    '|' +
    digValHex +
    '|' +
    cIdTokenNum;

  const hashInput = payload + params.csc;
  const cHashQRCode = createHash('sha1').update(hashInput).digest('hex').toUpperCase();

  return params.urlQRCode + '?p=' + payload + '|' + cHashQRCode;
}

export type InsertSuplParams = {
  readonly urlQRCode: string;
  readonly urlChave: string;
  readonly tpAmb: '1' | '2';
  readonly tpEmis: number;
  readonly cDest: string;
  readonly cIdToken: string;
  readonly csc: string;
};

/**
 * Insere <infNFeSupl> (qrCode + urlChave) no XML assinado.
 * Extrai chNFe/dhEmi/vNF/DigestValue do proprio XML.
 * Usado tanto na transmissao online quanto na geracao offline (tpEmis 9).
 */
export function insertInfNFeSupl(signedXml: string, params: InsertSuplParams): string {
  const idMatch = signedXml.match(/Id="NFe(\d{44})"/);
  if (!idMatch) {
    throw new NFeError('XML assinado sem Id="NFe<44 digitos>"');
  }
  const chNFe = idMatch[1];
  const digVal = signedXml.match(/<DigestValue>([^<]+)<\/DigestValue>/)?.[1];
  const dhEmi = signedXml.match(/<dhEmi>([^<]+)<\/dhEmi>/)?.[1];
  const vNF = signedXml.match(/<vNF>([^<]+)<\/vNF>/)?.[1];
  const qrCodeUrl = buildNFCeQRCodeUrl({
    urlQRCode: params.urlQRCode,
    chNFe,
    tpAmb: params.tpAmb,
    cDest: params.cDest,
    cIdToken: params.cIdToken,
    csc: params.csc,
    tpEmis: params.tpEmis,
    dhEmi,
    vNF,
    digVal
  });
  const infNFeSupl = buildInfNFeSupl(qrCodeUrl, params.urlChave);
  if (!signedXml.includes('<Signature')) {
    throw new NFeError('XML assinado sem <Signature> para inserir infNFeSupl');
  }
  return signedXml.replace('<Signature', infNFeSupl + '<Signature');
}

/**
 * Monta o bloco <infNFeSupl> com qrCode e urlChave.
 * Inserido apos </infNFe> e antes de <Signature>.
 */
export function buildInfNFeSupl(qrCodeUrl: string, urlChave: string): string {
  return (
    '<infNFeSupl>' +
    `<qrCode>${qrCodeUrl}</qrCode>` +
    `<urlChave>${urlChave}</urlChave>` +
    '</infNFeSupl>'
  );
}

function toHex(value: string): string {
  return Buffer.from(value, 'utf-8').toString('hex');
}

/**
 * Extrai o dia (DD, 2 digitos) da dhEmi no formato AAAA-MM-DDTHH:mm:ss-TZ.
 * MOC 3.2.2: o 4o parametro do QR offline e o dia da data de emissao.
 */
function extractDia(dhEmi: string): string {
  const dia = dhEmi.match(/^\d{4}-\d{2}-(\d{2})/)?.[1];
  if (!dia) {
    throw new NFeError(
      'dhEmi invalida para QR offline (tpEmis 9): esperado AAAA-MM-DDTHH:mm:ss-TZ'
    );
  }
  return dia;
}
