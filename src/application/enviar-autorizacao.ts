import { SefazComunicacaoError, ehLoteSemResultado } from '@brasil-fiscal/core';
import type { SefazResponse, SefazTransport } from '@nfe/contracts/SefazTransport';
import { NFeError } from '@nfe/shared/errors/NFeError';
import {
  AutorizacaoResult,
  buildAutorizacaoEnvelope,
  extractSoapBody,
  parseAutorizacaoResponse,
  SOAP_ACTIONS
} from '@nfe/infra/sefaz/soap';

const CHAVE_NO_INFNFE = /<infNFe\b[^>]*\bId="NFe(\d{44})"/;

/**
 * Chave de acesso (44 digitos) do `Id` do `infNFe` do XML assinado.
 * Chamado ANTES do envio: sem chave nao ha como conciliar uma falha de
 * comunicacao (a consulta e por chave), entao o documento nao e enviado.
 */
export function extrairChaveAcessoAssinada(xmlAssinado: string): string {
  const chave = CHAVE_NO_INFNFE.exec(xmlAssinado)?.[1];
  if (!chave) {
    throw new NFeError(
      'XML assinado sem chave de acesso em infNFe[@Id] (NFe + 44 digitos): envio abortado'
    );
  }
  return chave;
}

export type EnvioAutorizacao = {
  readonly transport: SefazTransport;
  readonly url: string;
  readonly pfx: Buffer;
  readonly password: string;
  readonly chaveAcesso: string;
  /** XML assinado (com infNFeSupl na NFC-e) que vai dentro do envelope. */
  readonly xmlEnviado: string;
};

/**
 * Envia o lote sincrono de autorizacao e devolve o resultado com cStat final
 * (100 ou rejeicao). Do inicio do `transport.send` ao fim do parse, toda falha
 * vira `SefazComunicacaoError` com a chave e o XML da tentativa (R16):
 * - erro lancado pelo transporte (rede, TLS, HTTP) → etapa/definitivo do transporte;
 * - resposta com HTTP fora de 2xx → `resposta`, definitivo so em 4xx;
 * - SOAP sem Body, sem cStat ou lote 104 sem protNFe → `resposta`;
 * - lote 103/105 (recebido/em processamento) → `resposta` + `cStat`.
 */
export async function enviarAutorizacao(envio: EnvioAutorizacao): Promise<AutorizacaoResult> {
  const { transport, url, pfx, password, chaveAcesso, xmlEnviado } = envio;
  const tentativa = { chaveAcesso, xmlEnviado };
  const envelope = buildAutorizacaoEnvelope(xmlEnviado);

  let response: SefazResponse;
  try {
    response = await transport.send({
      url,
      soapAction: SOAP_ACTIONS.NFeAutorizacao4,
      xml: envelope,
      pfx,
      password
    });
  } catch (falha) {
    throw SefazComunicacaoError.deFalhaDeTransporte(falha, tentativa);
  }

  const status = response?.statusCode;
  if (typeof status === 'number' && foraDe2xx(status)) {
    throw new SefazComunicacaoError({
      ...tentativa,
      etapa: 'resposta',
      httpStatus: status,
      definitivo: status >= 400 && status < 500,
      detalhe: `SEFAZ respondeu HTTP ${status}`
    });
  }

  let result: AutorizacaoResult;
  try {
    result = parseAutorizacaoResponse(extractSoapBody(response.xml));
  } catch (falha) {
    throw new SefazComunicacaoError({
      ...tentativa,
      etapa: 'resposta',
      definitivo: false,
      causa: falha
    });
  }

  if (ehLoteSemResultado(result.cStat)) {
    throw new SefazComunicacaoError({
      ...tentativa,
      etapa: 'resposta',
      definitivo: false,
      cStat: result.cStat,
      detalhe: `lote sem resultado final [${result.cStat}] ${result.xMotivo}`
    });
  }

  return result;
}

function foraDe2xx(status: number): boolean {
  return status >= 100 && status <= 599 && (status < 200 || status >= 300);
}
