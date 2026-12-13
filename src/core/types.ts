import { CertificateProvider } from '@nfe/contracts/CertificateProvider';
import { SefazTransport } from '@nfe/contracts/SefazTransport';
import { XmlBuilder } from '@nfe/contracts/XmlBuilder';
import { XmlSigner } from '@nfe/contracts/XmlSigner';
import { SchemaValidator } from '@nfe/contracts/SchemaValidator';
import type { AlertaSefaz } from '@nfe/infra/sefaz/soap';

export type { AlertaSefaz };

export type NFeEnvironment = 'homologation' | 'production';

export type NFeConfig = {
  readonly certificate: CertificateProvider;
  readonly transport: SefazTransport;
  readonly environment: NFeEnvironment;
  readonly xmlBuilder?: XmlBuilder;
  readonly xmlSigner?: XmlSigner;
  readonly schemaValidator?: SchemaValidator;
};

export type TransmitResult = {
  readonly autorizada: boolean;
  readonly protocolo?: string;
  readonly chaveAcesso: string;
  /**
   * cStat real do protocolo. Autorizada nao e so 100: 150 = autorizada fora
   * de prazo, 120 = autorizada com alerta (ver `ehAutorizacaoDeUso`).
   */
  readonly codigoStatus: string;
  readonly motivo: string;
  readonly xmlProtocolado?: string;
  readonly dataAutorizacao?: Date;
  /** Alertas da SEFAZ no protocolo (cMsg/xMsg); ausente quando nao houver. */
  readonly alertas?: readonly AlertaSefaz[];
};

export type ConsultResult = {
  readonly codigoStatus: string;
  readonly motivo: string;
  readonly protocolo?: string;
  readonly dataAutorizacao?: Date;
  /** Bloco <protNFe> da SEFAZ (p/ montar o nfeProc em conciliações). */
  readonly xmlProtocolo?: string;
  /** Alertas da SEFAZ no protocolo (cMsg/xMsg); ausente quando nao houver. */
  readonly alertas?: readonly AlertaSefaz[];
};
