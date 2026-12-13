import { CertificateProvider } from '@nfe/contracts/CertificateProvider';
import { SefazTransport } from '@nfe/contracts/SefazTransport';
import { NFeError } from '@nfe/shared/errors/NFeError';
import { ehAutorizacaoDeUso } from '@brasil-fiscal/core';
import { TransmitResult, NFeEnvironment } from '@nfe/core/types';
import { SefazRejectError } from '@nfe/shared/errors/SefazRejectError';
import { getAutorizacaoUrl, SefazEnvironment } from '@nfe/shared/constants/sefaz-urls';
import { insertInfNFeSupl } from '@nfe/shared/helpers/nfce-qrcode';
import { getNFCeQRCodeUrl, getNFCeConsultaUrl } from '@nfe/shared/constants/nfce-urls';
import { enviarAutorizacao, extrairChaveAcessoAssinada } from '@nfe/application/enviar-autorizacao';

export type RetransmitirAssinadoDeps = {
  readonly certificate: CertificateProvider;
  readonly transport: SefazTransport;
  readonly environment: NFeEnvironment;
  readonly uf: string;
  readonly cIdToken?: string;
  readonly csc?: string;
};

export type RetransmitirAssinadoOpcoes = {
  /** Recusa tpEmis 1 (uso do `RetransmitirContingenciaUseCase`). */
  readonly somenteContingencia?: boolean;
};

function toSefazEnv(env: NFeEnvironment): SefazEnvironment {
  return env === 'homologation' ? 'homologacao' : 'producao';
}

/**
 * Reenvia um XML JA ASSINADO para a autorizacao, sem reconstruir nem reassinar
 * (mesma chave, numero, tpEmis, dhEmi, dhCont/xJust e DigestValue).
 *
 * Aceita emissao normal (tpEmis 1, modelos 55 e 65) e contingencia (tpEmis != 1
 * com dhCont/xJust; tpEmis 9 so no modelo 65). Uso tipico com tpEmis 1: depois
 * de um `SefazComunicacaoError`, a consulta da `chaveAcesso` responde 217
 * (nao consta) e o chamador reenvia UMA vez o `xmlEnviado` da tentativa — se a
 * SEFAZ ja tinha processado, ela responde duplicidade e o chamador concilia.
 *
 * Quando o XML ja traz <infNFeSupl>, ele segue byte-identico; quando nao traz
 * (modelo 65), o bloco e inserido como no envio normal (exige cIdToken/csc).
 *
 * Contrato de erro (estavel, throw-only, igual ao transmitir — R16):
 * - sucesso (cStat 100, 120 ou 150) resolve com `{ autorizada: true, protocolo, ... }`;
 * - rejeicao SEFAZ com cStat final lanca `SefazRejectError` com
 *   `cStat`/`xMotivo`/`uf` e o XML enviado em `xmlEnviado` (108/109 com
 *   `servicoParalisado: true`);
 * - falha depois de iniciado o envio (rede, timeout, TLS, HTTP fora de 2xx,
 *   resposta ilegivel, lote 103/105) lanca `SefazComunicacaoError` com a chave
 *   e o XML da tentativa — o erro original fica em `causa`/`cause`;
 * - XML invalido para reenvio lanca `NFeError` sem chamar a rede.
 * Nunca retorna `{ autorizada: false }`.
 */
export class RetransmitirAssinadoUseCase {
  constructor(
    private readonly deps: RetransmitirAssinadoDeps,
    private readonly opcoes: RetransmitirAssinadoOpcoes = {}
  ) {}

  async execute(xmlAssinado: string): Promise<TransmitResult> {
    const xml = this.validateSignedXml(xmlAssinado);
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
    const chaveAcesso = extrairChaveAcessoAssinada(xmlToSend);

    const result = await enviarAutorizacao({
      transport,
      url,
      pfx: cert.pfx,
      password: cert.password,
      chaveAcesso,
      xmlEnviado: xmlToSend
    });

    // Autorizacao de uso = 100, 120 (com alerta) ou 150 (fora de prazo — o
    // caso tipico do reenvio: B09-20 na NF-e 55, B09-40 na contingencia).
    if (ehAutorizacaoDeUso(result.cStat)) {
      const nfeProc = this.buildNfeProc(xmlToSend, result.xmlProtocolado);

      return {
        autorizada: true,
        protocolo: result.nProt,
        chaveAcesso: result.chNFe ?? '',
        codigoStatus: result.cStat,
        motivo: result.xMotivo,
        xmlProtocolado: nfeProc,
        dataAutorizacao: result.dhRecbto ? new Date(result.dhRecbto) : undefined,
        alertas: result.alertas
      };
    }

    throw new SefazRejectError(result.cStat, result.xMotivo, uf, xmlToSend);
  }

  /**
   * Garante que o documento e um XML assinado reenviavel, sem alterar nenhum
   * byte. Retorna o proprio XML validado.
   */
  private validateSignedXml(xmlAssinado: string): string {
    const contingencia = this.opcoes.somenteContingencia === true;
    if (!xmlAssinado || !xmlAssinado.includes('<infNFe')) {
      throw new NFeError(
        contingencia
          ? 'XML invalido: esperado XML assinado de contingencia com <infNFe>'
          : 'XML invalido: esperado XML assinado com <infNFe>'
      );
    }
    if (!xmlAssinado.match(/<infNFe\b[^>]*\bId="NFe(\d{44})"/)) {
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
    if (contingencia && tpEmis === '1') {
      throw new NFeError('Retransmissao de contingencia exige tpEmis diferente de 1');
    }
    if (modelo === '65' && tpEmis !== '1' && tpEmis !== '9') {
      throw new NFeError(
        'NFC-e (modelo 65) so admite tpEmis 1 (normal) ou 9 (contingencia offline)'
      );
    }
    if (modelo !== '65' && tpEmis === '9') {
      throw new NFeError('tpEmis 9 (contingencia offline) e exclusivo da NFC-e (modelo 65)');
    }
    if (tpEmis !== '1' && (!xmlAssinado.includes('<dhCont>') || !xmlAssinado.includes('<xJust>'))) {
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
