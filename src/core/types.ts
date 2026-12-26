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

/** Nota assinada, prestes a ser enviada. */
export type TentativaDeEnvio = {
  readonly chaveAcesso: string;
  /** XML assinado (com infNFeSupl na NFC-e): os bytes que vao a SEFAZ. */
  readonly xmlEnviado: string;
};

export type TransmitOptions = {
  /**
   * Chamado depois de assinar e ANTES de enviar: guarde a chave e o XML aqui
   * para conseguir consultar a nota se o processo cair no meio do envio. Se
   * lancar erro, nada e enviado e o erro sobe como veio.
   */
  readonly aoAssinar?: (tentativa: TentativaDeEnvio) => void | Promise<void>;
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
