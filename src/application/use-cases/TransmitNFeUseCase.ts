import { XmlBuilder } from '@nfe/contracts/XmlBuilder';
import { XmlSigner } from '@nfe/contracts/XmlSigner';
import { CertificateProvider } from '@nfe/contracts/CertificateProvider';
import { SefazTransport } from '@nfe/contracts/SefazTransport';
import { NFeProps } from '@nfe/domain/entities/NFe';
import { errosCClassTrib } from '@nfe/domain/cclasstrib';
import { errosCRT } from '@nfe/domain/crt-regras';
import { errosNFCe } from '@nfe/domain/nfce-regras';
import { errosDevolucao } from '@nfe/domain/devolucao-regras';
import { NFeError } from '@nfe/shared/errors/NFeError';
import { TransmitResult, NFeEnvironment } from '@nfe/core/types';
import { SefazRejectError } from '@nfe/shared/errors/SefazRejectError';
import { getAutorizacaoUrl, SefazEnvironment } from '@nfe/shared/constants/sefaz-urls';
import { buildNFCeQRCodeUrl, buildInfNFeSupl } from '@nfe/shared/helpers/nfce-qrcode';
import { getNFCeQRCodeUrl, getNFCeConsultaUrl } from '@nfe/shared/constants/nfce-urls';
import {
  buildAutorizacaoEnvelope,
  extractSoapBody,
  parseAutorizacaoResponse,
  SOAP_ACTIONS
} from '@nfe/infra/sefaz/soap';
import { stripAccents } from '@nfe/infra/xml/xml-helper';

type TransmitDeps = {
  readonly xmlBuilder: XmlBuilder;
  readonly xmlSigner: XmlSigner;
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

export class TransmitNFeUseCase {
  constructor(private readonly deps: TransmitDeps) {}

  /**
   * Contrato de erro (estável, throw-only):
   * - resolve com `{ autorizada: true }` quando a SEFAZ retorna cStat 100;
   * - rejeição SEFAZ (lote cStat != 104 ou protNFe cStat != 100) lança
   *   `SefazRejectError` com `cStat`, `xMotivo` e `uf` preservados;
   * - falha de rede/timeout propaga o erro original (não vira `SefazRejectError`).
   * A lib nunca retorna `{ autorizada: false }` nesta versão — quem chama deve
   * tratar rejeição no `catch` e chamar `consultarProtocolo` antes de reemitir.
   */
  async execute(nfe: NFeProps): Promise<TransmitResult> {
    this.validateCreditoDebito(nfe);
    this.validateDevolucao(nfe);
    this.validateCRT(nfe);
    this.validateClassificacao(nfe);
    this.validateNFCe(nfe);

    const { xmlBuilder, xmlSigner, certificate, transport, environment, uf, cIdToken, csc } =
      this.deps;

    let xml = xmlBuilder.build(nfe);
    const cert = await certificate.load();
    const modelo = nfe.identificacao.modelo ?? '55';

    // NFC-e: remove acentos do XML antes de assinar.
    // Alguns endpoints NFC-e (ex: MT) rejeitam caracteres acentuados com erro 402.
    if (modelo === '65') {
      xml = stripAccents(xml);
    }

    let signedXml = xmlSigner.sign(xml, cert);

    const sefazEnv = toSefazEnv(environment);
    const url = getAutorizacaoUrl(uf, sefazEnv, modelo);

    // NFC-e: insere infNFeSupl ANTES do envio (apos Signature, antes de </NFe>)
    if (modelo === '65' && cIdToken && csc) {
      signedXml = this.insertInfNFeSuplBeforeSend(signedXml, nfe, sefazEnv, uf, cIdToken, csc);
    }

    const envelope = buildAutorizacaoEnvelope(signedXml);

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
      const nfeProc = this.buildNfeProc(signedXml, result.xmlProtocolado);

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

    throw new SefazRejectError(result.cStat, result.xMotivo, uf, signedXml);
  }

  /**
   * Regras de credito/debito da RTC (NT 2025.002), validadas antes de
   * assinar ou transmitir para falhar rapido com mensagem clara em vez
   * da rejeicao da SEFAZ.
   */
  private validateCreditoDebito(nfe: NFeProps): void {
    const id = nfe.identificacao;
    if (!id) return;

    if (id.finalidade === 5 && !id.tipoNotaCredito) {
      throw new NFeError('Nota de credito (finNFe=5) exige tipoNotaCredito (tpNFCredito)');
    }
    if (id.finalidade === 6 && !id.tipoNotaDebito) {
      throw new NFeError('Nota de debito (finNFe=6) exige tipoNotaDebito (tpNFDebito)');
    }

    const exigeRefItem =
      id.tipoNotaCredito === '06' ||
      id.tipoNotaDebito === '03' ||
      id.tipoNotaDebito === '04';
    const temRefItem = (nfe.produtos ?? []).some((p) => p?.dfeReferenciado !== undefined);

    // VC02-10 (Rej. 1038).
    if (exigeRefItem && !temRefItem) {
      throw new NFeError(
        'tpNFCredito 06 e tpNFDebito 03/04 exigem DFeReferenciado em ao menos um item (VC02-10)'
      );
    }
    // VC02-07 (Rej. 1042).
    if (id.finalidade === 5 && id.tipoNotaCredito !== '06' && temRefItem) {
      throw new NFeError(
        'Nota de credito (finNFe=5) nao pode referenciar por item, exceto tpNFCredito 06 (VC02-07)'
      );
    }
  }

  /**
   * Regras de devolucao/referenciamento (NT 2026.009 e NT 2025.002 v1.53).
   * Falha rapido antes de assinar ou transmitir.
   */
  private validateDevolucao(nfe: NFeProps): void {
    const erros = errosDevolucao(nfe);
    if (erros.length > 0) {
      throw new NFeError(erros.join('; '));
    }
  }

  /**
   * CRT x CST/CSOSN (N12-20/N12a-10, Rej. 590/591) + MEI (NT 2024.001, Rej. 782).
   * Falha rapido antes de montar o XML, assinar ou transmitir.
   */
  private validateCRT(nfe: NFeProps): void {
    const erros = errosCRT(nfe);
    if (erros.length > 0) {
      throw new NFeError(erros.join('; '));
    }
  }

  /**
   * Par CST x cClassTrib x modelo (UB14-10/20/25, Rej. 1023/1024/1025).
   */
  private validateClassificacao(nfe: NFeProps): void {
    const erros = errosCClassTrib(nfe);
    if (erros.length > 0) {
      throw new NFeError(erros.join('; '));
    }
  }

  /** Vedacoes proprias da NFC-e (modelo 65). */
  private validateNFCe(nfe: NFeProps): void {
    const erros = errosNFCe(nfe);
    if (erros.length > 0) {
      throw new NFeError(erros.join('; '));
    }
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

  private insertInfNFeSuplBeforeSend(
    signedXml: string,
    nfe: NFeProps,
    sefazEnv: SefazEnvironment,
    uf: string,
    cIdToken: string,
    csc: string
  ): string {
    const idMatch = signedXml.match(/Id="NFe(\d{44})"/);
    if (!idMatch) return signedXml;

    const chNFe = idMatch[1];
    const tpAmb = String(nfe.identificacao.ambiente ?? 2) as '1' | '2';
    const tpEmis = nfe.identificacao.tipoEmissao ?? 1;
    const urlQRCode = getNFCeQRCodeUrl(uf, sefazEnv);
    const urlChave = getNFCeConsultaUrl(uf, sefazEnv);

    const dest = nfe.destinatario;
    const cDest = dest?.cpf ?? dest?.cnpj ?? '';

    const digValMatch = signedXml.match(/<DigestValue>([^<]+)<\/DigestValue>/);
    const dhEmi = signedXml.match(/<dhEmi>([^<]+)<\/dhEmi>/)?.[1] ?? '';
    const vNF = signedXml.match(/<vNF>([^<]+)<\/vNF>/)?.[1] ?? '0.00';
    const vICMS = signedXml.match(/<vICMS>([^<]+)<\/vICMS>/)?.[1] ?? '0.00';

    const qrCodeUrl = buildNFCeQRCodeUrl({
      urlQRCode,
      chNFe,
      tpAmb,
      cDest,
      cIdToken,
      csc,
      tpEmis,
      dhEmi,
      vNF,
      vICMS,
      digVal: digValMatch?.[1]
    });

    const infNFeSupl = buildInfNFeSupl(qrCodeUrl, urlChave);
    // infNFeSupl deve ficar entre </infNFe> e <Signature> conforme schema NFe 4.00
    return signedXml.replace('<Signature', infNFeSupl + '<Signature');
  }
}
