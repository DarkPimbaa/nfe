import { XmlBuilder } from '@nfe/contracts/XmlBuilder';
import { XmlSigner } from '@nfe/contracts/XmlSigner';
import { CertificateProvider } from '@nfe/contracts/CertificateProvider';
import { SefazTransport } from '@nfe/contracts/SefazTransport';
import { NFeProps } from '@nfe/domain/entities/NFe';
import { errosCClassTrib } from '@nfe/domain/cclasstrib';
import { errosCRT } from '@nfe/domain/crt-regras';
import { errosNFCe } from '@nfe/domain/nfce-regras';
import { errosDevolucao } from '@nfe/domain/devolucao-regras';
import { errosContingencia } from '@nfe/domain/contingencia-regras';
import { NFeError } from '@nfe/shared/errors/NFeError';
import { ehAutorizacaoDeUso } from '@brasil-fiscal/core';
import { TransmitResult, TransmitOptions, NFeEnvironment } from '@nfe/core/types';
import { SefazRejectError } from '@nfe/shared/errors/SefazRejectError';
import { getAutorizacaoUrl, SefazEnvironment } from '@nfe/shared/constants/sefaz-urls';
import { insertInfNFeSupl } from '@nfe/shared/helpers/nfce-qrcode';
import { getNFCeQRCodeUrl, getNFCeConsultaUrl } from '@nfe/shared/constants/nfce-urls';
import { stripAccents } from '@nfe/infra/xml/xml-helper';
import {
  enviarAutorizacao,
  extrairChaveAcessoAssinada
} from '@nfe/application/enviar-autorizacao';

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
   * - resolve com `{ autorizada: true }` quando a SEFAZ autoriza o uso: cStat
   *   100, 120 (com alerta — ver `alertas`) ou 150 (fora de prazo); o
   *   `codigoStatus` devolvido e o real;
   * - rejeição SEFAZ com cStat final (lote != 103/104/105 ou protNFe que nao
   *   e autorizacao de uso)
   *   lança `SefazRejectError` com `cStat`, `xMotivo`, `uf` e `xmlEnviado`;
   *   108/109 seguem `SefazRejectError` com `servicoParalisado: true`;
   * - falha DEPOIS de iniciado o `transport.send` (rede, timeout, TLS, HTTP fora
   *   de 2xx, SOAP sem Body/cStat/protNFe, lote 103/105) lança
   *   `SefazComunicacaoError` com `chaveAcesso`, `xmlEnviado`, `etapa`,
   *   `definitivo`, `httpStatus?`, `cStat?` e `causa` (R16) — a SEFAZ pode ter
   *   autorizado: consulte a chave antes de qualquer reemissão;
   * - falha ANTES do envio (validação, build, certificado, assinatura, `aoAssinar`) mantém
   *   o tipo de erro de origem, sem chave.
   * A lib nunca retorna `{ autorizada: false }` nesta versão — quem chama deve
   * tratar rejeição no `catch` e chamar `consultarProtocolo` antes de reemitir.
   */
  async execute(nfe: NFeProps, opcoes: TransmitOptions = {}): Promise<TransmitResult> {
    this.validateCreditoDebito(nfe);
    this.validateDevolucao(nfe);
    this.validateCRT(nfe);
    this.validateClassificacao(nfe);
    this.validateNFCe(nfe);
    this.validateContingencia(nfe);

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

    // R16: a chave sai do XML assinado ANTES do envio — sem ela uma falha de
    // comunicacao seria irreconciliavel (a consulta e por chave).
    const chaveAcesso = extrairChaveAcessoAssinada(signedXml);
    await opcoes.aoAssinar?.({ chaveAcesso, xmlEnviado: signedXml });

    const result = await enviarAutorizacao({
      transport,
      url,
      pfx: cert.pfx,
      password: cert.password,
      chaveAcesso,
      xmlEnviado: signedXml
    });

    // Autorizacao de uso = 100, 120 (com alerta) ou 150 (fora de prazo).
    if (ehAutorizacaoDeUso(result.cStat)) {
      const nfeProc = this.buildNfeProc(signedXml, result.xmlProtocolado);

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
      id.tipoNotaCredito === '06' || id.tipoNotaDebito === '03' || id.tipoNotaDebito === '04';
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

  /** Contingencia: tpEmis x dhCont/xJust x modelo (55/65). */
  private validateContingencia(nfe: NFeProps): void {
    const erros = errosContingencia(nfe);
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
    const tpAmb = String(nfe.identificacao.ambiente ?? 2) as '1' | '2';
    const tpEmis = nfe.identificacao.tipoEmissao ?? 1;
    const dest = nfe.destinatario;
    return insertInfNFeSupl(signedXml, {
      urlQRCode: getNFCeQRCodeUrl(uf, sefazEnv),
      urlChave: getNFCeConsultaUrl(uf, sefazEnv),
      tpAmb,
      tpEmis,
      cDest: dest?.cpf ?? dest?.cnpj ?? '',
      cIdToken,
      csc
    });
  }
}
