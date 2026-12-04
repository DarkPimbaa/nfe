import { CertificateProvider } from '@nfe/contracts/CertificateProvider';
import { SefazTransport } from '@nfe/contracts/SefazTransport';
import { NFeError } from '@nfe/shared/errors/NFeError';
import { TransmitResult, NFeEnvironment } from '@nfe/core/types';
import { SefazRejectError } from '@nfe/shared/errors/SefazRejectError';
import { getAutorizacaoUrl, SefazEnvironment } from '@nfe/shared/constants/sefaz-urls';
import { insertInfNFeSupl } from '@nfe/shared/helpers/nfce-qrcode';
import { getNFCeQRCodeUrl, getNFCeConsultaUrl } from '@nfe/shared/constants/nfce-urls';
import {
  buildAutorizacaoEnvelope,
  extractSoapBody,
  parseAutorizacaoResponse,
  SOAP_ACTIONS
} from '@nfe/infra/sefaz/soap';

type RetransmitirContingenciaDeps = {
  readonly certificate: CertificateProvider;
  readonly transport: SefazTransport;
  readonly environment: NFeEnvironment;
  readonly uf: string;
  readonly cIdToken?: string;
  readonly csc?: string;
};

function toSefazEnv(env: NFeEnvironment): SefazEnvironment {
  return env === 'homologation' ? 'homologacao' : 'producao';
}

/**
 * Retransmite um XML ja assinado de contingencia sem reconstruir nem reassinar.
 * O Fisco exige o mesmo documento impresso no caixa (mesma chave, tpEmis,
 * dhCont/xJust, dhEmi e DigestValue) — reconstruir geraria cNF/chave novos.
 * Quando o XML ja traz <infNFeSupl>, ele segue byte-identico; quando nao traz
 * (modelo 65), o bloco e inserido como no envio normal. Fila, prazo e tela
 * ficam no ERP.
 *
 * Contrato de erro (estavel, throw-only, igual ao transmitir):
 * - sucesso (cStat 100) resolve com `{ autorizada: true, protocolo, ... }`;
 * - rejeicao SEFAZ lanca `SefazRejectError` com `cStat`/`xMotivo`/`uf` e o
 *   XML enviado em `xmlEnviado`;
 * - rede/timeout propaga o erro original.
 * Nunca retorna `{ autorizada: false }` — trate no `catch` e chame
 * `consultarProtocolo(chave)` antes de reemitir.
 */
export class RetransmitirContingenciaUseCase {
  constructor(private readonly deps: RetransmitirContingenciaDeps) {}

  async execute(xmlAssinado: string): Promise<TransmitResult> {
    const xml = this.validateSignedContingencyXml(xmlAssinado);
    const modelo = this.extractTag(xml, 'mod') ?? '';
    const tpEmis = this.extractTag(xml, 'tpEmis') ?? '';

    const { certificate, transport, environment, uf, cIdToken, csc } = this.deps;

    let xmlToSend = xml;
    if (modelo === '65' && !xml.includes('<infNFeSupl>')) {
      if (!cIdToken || !csc) {
        throw new NFeError('cIdToken e csc sao obrigatorios para NFC-e (modelo 65)');
      }
      xmlToSend = insertInfNFeSupl(xml, {
        urlQRCode: getNFCeQRCodeUrl(uf, toSefazEnv(environment)),
        urlChave: getNFCeConsultaUrl(uf, toSefazEnv(environment)),
        tpAmb: this.extractTpAmb(xml),
        tpEmis: Number(tpEmis),
        cDest: this.extractCDest(xml),
        cIdToken,
        csc
      });
    }

    const cert = await certificate.load();
    const url = getAutorizacaoUrl(uf, toSefazEnv(environment), modelo);
    const envelope = buildAutorizacaoEnvelope(xmlToSend);

    const response = await transport.send({
      url,
      soapAction: SOAP_ACTIONS.NFeAutorizacao4,
      xml: envelope,
      pfx: cert.pfx,
      password: cert.password
    });

    const body = extractSoapBody(response.xml);
    const result = parseAutorizacaoResponse(body);

    if (result.cStat === '100') {
      const nfeProc = this.buildNfeProc(xmlToSend, result.xmlProtocolado);

      return {
        autorizada: true,
        protocolo: result.nProt,
        chaveAcesso: result.chNFe ?? '',
        codigoStatus: result.cStat,
        motivo: result.xMotivo,
        xmlProtocolado: nfeProc,
        dataAutorizacao: result.dhRecbto ? new Date(result.dhRecbto) : undefined
      };
    }

    throw new SefazRejectError(result.cStat, result.xMotivo, uf, xmlToSend);
  }

  /**
   * Garante que o documento e um XML assinado de contingencia, sem alterar
   * nenhum byte. Retorna o proprio XML validado.
   */
  private validateSignedContingencyXml(xmlAssinado: string): string {
    if (!xmlAssinado || !xmlAssinado.includes('<infNFe')) {
      throw new NFeError('XML invalido: esperado XML assinado de contingencia com <infNFe>');
    }
    if (!xmlAssinado.match(/Id="NFe(\d{44})"/)) {
      throw new NFeError('XML assinado sem chave de acesso em infNFe[@Id]');
    }
    if (!xmlAssinado.includes('<Signature')) {
      throw new NFeError('XML nao assinado: <Signature> nao encontrada');
    }
    const modelo = this.extractTag(xmlAssinado, 'mod');
    if (!modelo) {
      throw new NFeError('XML sem <mod>: modelo do documento nao identificado');
    }
    const tpEmis = this.extractTag(xmlAssinado, 'tpEmis');
    if (!tpEmis) {
      throw new NFeError('XML sem <tpEmis>: tipo de emissao nao identificado');
    }
    if (tpEmis === '1') {
      throw new NFeError('Retransmissao de contingencia exige tpEmis diferente de 1');
    }
    if (modelo === '65' && tpEmis !== '9') {
      throw new NFeError(
        'NFC-e (modelo 65) so admite tpEmis 1 (normal) ou 9 (contingencia offline)'
      );
    }
    if (modelo !== '65' && tpEmis === '9') {
      throw new NFeError('tpEmis 9 (contingencia offline) e exclusivo da NFC-e (modelo 65)');
    }
    if (!xmlAssinado.includes('<dhCont>') || !xmlAssinado.includes('<xJust>')) {
      throw new NFeError('Contingencia exige dhCont e xJust no XML assinado');
    }
    return xmlAssinado;
  }

  private extractTag(xml: string, tag: string): string | undefined {
    return xml.match(new RegExp(`<${tag}>([^<]+)</${tag}>`))?.[1];
  }

  private extractTpAmb(xml: string): '1' | '2' {
    return (xml.match(/<tpAmb>([^<]+)<\/tpAmb>/)?.[1] ?? '2') as '1' | '2';
  }

  private extractCDest(xml: string): string {
    const dest = xml.match(/<dest>([\s\S]*?)<\/dest>/)?.[1] ?? '';
    return dest.match(/<(?:CPF|CNPJ)>([^<]+)<\/(?:CPF|CNPJ)>/)?.[1] ?? '';
  }

  private buildNfeProc(signedNFe: string, protNFe?: string): string | undefined {
    if (!protNFe) return undefined;
    const nfeContent = signedNFe.replace(/<\?xml[^?]*\?>\s*/g, '');
    return (
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">' +
      nfeContent +
      protNFe +
      '</nfeProc>'
    );
  }
}
