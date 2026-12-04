import { XmlBuilder } from '@nfe/contracts/XmlBuilder';
import { XmlSigner } from '@nfe/contracts/XmlSigner';
import { CertificateProvider } from '@nfe/contracts/CertificateProvider';
import { NFeProps } from '@nfe/domain/entities/NFe';
import { errosCClassTrib } from '@nfe/domain/cclasstrib';
import { errosCRT } from '@nfe/domain/crt-regras';
import { errosNFCe } from '@nfe/domain/nfce-regras';
import { errosDevolucao } from '@nfe/domain/devolucao-regras';
import { errosContingencia } from '@nfe/domain/contingencia-regras';
import { NFeError } from '@nfe/shared/errors/NFeError';
import { NFeEnvironment } from '@nfe/core/types';
import { getNFCeQRCodeUrl, getNFCeConsultaUrl } from '@nfe/shared/constants/nfce-urls';
import { SefazEnvironment } from '@nfe/shared/constants/sefaz-urls';
import { insertInfNFeSupl } from '@nfe/shared/helpers/nfce-qrcode';
import { stripAccents } from '@nfe/infra/xml/xml-helper';

export type ContingenciaResult = {
  readonly chaveAcesso: string;
  readonly xmlAssinado: string;
  readonly qrCodeUrl?: string;
  readonly dataContingencia: Date;
};

type GerarContingenciaDeps = {
  readonly xmlBuilder: XmlBuilder;
  readonly xmlSigner: XmlSigner;
  readonly certificate: CertificateProvider;
  readonly environment: NFeEnvironment;
  readonly uf: string;
  readonly cIdToken?: string;
  readonly csc?: string;
};

function toSefazEnv(env: NFeEnvironment): SefazEnvironment {
  return env === 'homologation' ? 'homologacao' : 'producao';
}

/**
 * Gera NFC-e/NF-e em contingencia sem transmitir para a SEFAZ.
 * O app consumidor persiste `xmlAssinado` e transmite depois,
 * respeitando o prazo da UF (ex: MT = 1o dia util subsequente).
 * Nao faz reenvio automatico nem controla prazo/fila.
 */
export class GerarContingenciaUseCase {
  constructor(private readonly deps: GerarContingenciaDeps) {}

  async execute(nfe: NFeProps): Promise<ContingenciaResult> {
    const tipoEmissao = nfe.identificacao.tipoEmissao ?? 1;
    if (tipoEmissao === 1) {
      throw new NFeError('Gerar contingencia exige tipoEmissao diferente de 1');
    }
    this.validate(nfe);

    const { xmlBuilder, xmlSigner, certificate, environment, uf, cIdToken, csc } = this.deps;
    const modelo = nfe.identificacao.modelo ?? '55';

    let xml = xmlBuilder.build(nfe);
    const cert = await certificate.load();
    if (modelo === '65') {
      xml = stripAccents(xml);
    }
    let signedXml = xmlSigner.sign(xml, cert);

    let qrCodeUrl: string | undefined;
    if (modelo === '65') {
      if (!cIdToken || !csc) {
        throw new NFeError('cIdToken e csc sao obrigatorios para NFC-e (modelo 65)');
      }
      const sefazEnv = toSefazEnv(environment);
      const tpAmb = String(nfe.identificacao.ambiente ?? 2) as '1' | '2';
      const dest = nfe.destinatario;
      signedXml = insertInfNFeSupl(signedXml, {
        urlQRCode: getNFCeQRCodeUrl(uf, sefazEnv),
        urlChave: getNFCeConsultaUrl(uf, sefazEnv),
        tpAmb,
        tpEmis: tipoEmissao,
        cDest: dest?.cpf ?? dest?.cnpj ?? '',
        cIdToken,
        csc
      });
      const qrMatch = signedXml.match(/<qrCode>\s*(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?\s*<\/qrCode>/);
      qrCodeUrl = qrMatch?.[1];
    }

    const chave = signedXml.match(/Id="NFe(\d{44})"/)?.[1];
    if (!chave) {
      throw new NFeError('XML assinado sem chave de acesso em infNFe[@Id]');
    }

    return {
      chaveAcesso: chave,
      xmlAssinado: signedXml,
      qrCodeUrl,
      dataContingencia: nfe.identificacao.dataHoraContingencia ?? new Date()
    };
  }

  private validate(nfe: NFeProps): void {
    const validadores: Array<() => string[]> = [
      (): string[] => {
        const id = nfe.identificacao;
        const erros: string[] = [];
        if (id.finalidade === 5 && !id.tipoNotaCredito) {
          erros.push('Nota de credito (finNFe=5) exige tipoNotaCredito (tpNFCredito)');
        }
        if (id.finalidade === 6 && !id.tipoNotaDebito) {
          erros.push('Nota de debito (finNFe=6) exige tipoNotaDebito (tpNFDebito)');
        }
        return erros;
      },
      (): string[] => errosDevolucao(nfe),
      (): string[] => errosCRT(nfe),
      (): string[] => errosCClassTrib(nfe),
      (): string[] => errosNFCe(nfe),
      (): string[] => errosContingencia(nfe)
    ];
    const erros = validadores.flatMap((fn) => fn());
    if (erros.length > 0) {
      throw new NFeError(erros.join('; '));
    }
  }
}
