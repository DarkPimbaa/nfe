import { A1CertificateProvider } from '@nfe/infra/certificate/A1CertificateProvider';
import { DefaultXmlBuilder } from '@nfe/infra/xml/DefaultXmlBuilder';
import { DefaultXmlSigner } from '@nfe/infra/xml/DefaultXmlSigner';
import { NodeHttpSefazTransport } from '@nfe/infra/sefaz/NodeHttpSefazTransport';
import { CertificateProvider, CertificateInfo } from '@nfe/contracts/CertificateProvider';
import { parseCertificateInfo } from '@brasil-fiscal/core';
import { XmlBuilder } from '@nfe/contracts/XmlBuilder';
import { XmlSigner } from '@nfe/contracts/XmlSigner';
import { SefazTransport } from '@nfe/contracts/SefazTransport';
import { TransmitNFeUseCase } from '@nfe/application/use-cases/TransmitNFeUseCase';
import { ConsultProtocolUseCase } from '@nfe/application/use-cases/ConsultProtocolUseCase';
import { CancelaNFeUseCase } from '@nfe/application/use-cases/CancelaNFeUseCase';
import { CancelaSubstituicaoUseCase } from '@nfe/application/use-cases/CancelaSubstituicaoUseCase';
import { CartaCorrecaoUseCase } from '@nfe/application/use-cases/CartaCorrecaoUseCase';
import { InutilizaNFeUseCase } from '@nfe/application/use-cases/InutilizaNFeUseCase';
import { DistribuicaoDFeUseCase } from '@nfe/application/use-cases/DistribuicaoDFeUseCase';
import { ManifestacaoUseCase } from '@nfe/application/use-cases/ManifestacaoUseCase';
import { GerarContingenciaUseCase } from '@nfe/application/use-cases/GerarContingenciaUseCase';
import type { ContingenciaResult } from '@nfe/application/use-cases/GerarContingenciaUseCase';
import { RetransmitirContingenciaUseCase } from '@nfe/application/use-cases/RetransmitirContingenciaUseCase';
import { RetransmitirAssinadoUseCase } from '@nfe/application/use-cases/RetransmitirAssinadoUseCase';
import { GerarDanfeUseCase } from '@nfe/application/use-cases/GerarDanfeUseCase';
import { NFeEnvironment, TransmitResult, TransmitOptions, ConsultResult } from '@nfe/core/types';
import { NFeError } from '@nfe/shared/errors/NFeError';
import { NFeProps } from '@nfe/domain/entities/NFe';
import type { EventoResult } from '@nfe/application/use-cases/CancelaNFeUseCase';
import type { InutilizacaoResult } from '@nfe/application/use-cases/InutilizaNFeUseCase';
import type { DistribuicaoResult } from '@nfe/application/use-cases/DistribuicaoDFeUseCase';
import type { ManifestacaoResult } from '@nfe/application/use-cases/ManifestacaoUseCase';

export type NFeAmbiente = 'homologacao' | 'producao';

export type NFeCoreConfig = {
  readonly pfx: Buffer;
  readonly senha: string;
  readonly ambiente: NFeAmbiente;
  readonly uf: string;
  readonly xmlBuilder?: XmlBuilder;
  readonly xmlSigner?: XmlSigner;
  readonly transport?: SefazTransport;
  readonly certificate?: CertificateProvider;
  readonly cIdToken?: string;
  readonly csc?: string;
};

export type CancelaInput = {
  readonly chaveAcesso: string;
  readonly cnpj: string;
  readonly protocolo: string;
  readonly justificativa: string;
};

export type CancelaSubstituicaoInput = {
  readonly chaveAcesso: string;
  readonly cnpj: string;
  readonly protocolo: string;
  readonly justificativa: string;
  /** Chave da NFC-e substituta (modelo 65, diferente da cancelada). */
  readonly chaveSubstituta: string;
  readonly cOrgaoAutor?: string;
  readonly verAplic?: string;
};

export type CartaCorrecaoInput = {
  readonly chaveAcesso: string;
  readonly cnpj: string;
  readonly correcao: string;
  readonly sequencia?: number;
};

export type InutilizaInput = {
  readonly cnpj: string;
  readonly uf?: string;
  readonly ano: number;
  readonly serie: number;
  readonly numeroInicial: number;
  readonly numeroFinal: number;
  readonly justificativa: string;
  /** Modelo da faixa (default 55 = comportamento historico). */
  readonly modelo?: '55' | '65';
};

export type ManifestacaoInput = {
  readonly chaveAcesso: string;
  readonly cnpj: string;
  readonly justificativa?: string;
};

type Manifestar = {
  confirmar(input: ManifestacaoInput): Promise<ManifestacaoResult>;
  ciencia(input: ManifestacaoInput): Promise<ManifestacaoResult>;
  desconhecer(input: ManifestacaoInput): Promise<ManifestacaoResult>;
  naoRealizada(input: ManifestacaoInput): Promise<ManifestacaoResult>;
};

function toEnvironment(ambiente: NFeAmbiente): NFeEnvironment {
  return ambiente === 'homologacao' ? 'homologation' : 'production';
}

export class NFeCore {
  private readonly certificate: CertificateProvider;
  private readonly xmlBuilder: XmlBuilder;
  private readonly xmlSigner: XmlSigner;
  private readonly transport: SefazTransport;
  private readonly environment: NFeEnvironment;
  private readonly uf: string;
  private readonly cIdToken?: string;
  private readonly csc?: string;
  readonly manifestar: Manifestar;

  private constructor(config: NFeCoreConfig) {
    this.certificate = config.certificate ?? new A1CertificateProvider(config.pfx, config.senha);
    this.xmlBuilder = config.xmlBuilder ?? new DefaultXmlBuilder();
    this.xmlSigner = config.xmlSigner ?? new DefaultXmlSigner();
    this.transport = config.transport ?? new NodeHttpSefazTransport();
    this.environment = toEnvironment(config.ambiente);
    this.uf = config.uf;
    this.cIdToken = config.cIdToken;
    this.csc = config.csc;

    const manifestacaoUseCase = new ManifestacaoUseCase({
      certificate: this.certificate,
      transport: this.transport,
      xmlSigner: this.xmlSigner,
      environment: this.environment
    });

    this.manifestar = {
      confirmar: (input: ManifestacaoInput): Promise<ManifestacaoResult> =>
        manifestacaoUseCase.confirmar(input),
      ciencia: (input: ManifestacaoInput): Promise<ManifestacaoResult> =>
        manifestacaoUseCase.ciencia(input),
      desconhecer: (input: ManifestacaoInput): Promise<ManifestacaoResult> =>
        manifestacaoUseCase.desconhecer(input),
      naoRealizada: (input: ManifestacaoInput): Promise<ManifestacaoResult> =>
        manifestacaoUseCase.naoRealizada(input)
    };
  }

  static create(config: NFeCoreConfig): NFeCore {
    return new NFeCore(config);
  }

  /**
   * Dados do certificado configurado: titular, CNPJ/CPF, emissor, validade e
   * quantos dias faltam para vencer.
   */
  async certificado(): Promise<CertificateInfo> {
    const cert = await this.certificate.load();
    return cert.info ?? parseCertificateInfo(cert.certPem);
  }

  /**
   * Transmite a NFe/NFC-e para a SEFAZ (modo síncrono, `indSinc=1`).
   *
   * Contrato de erro (estável, throw-only):
   * - sucesso (cStat 100) → resolve com `{ autorizada: true, protocolo, ... }`;
   * - rejeição SEFAZ com cStat final → lança `SefazRejectError` (`cStat`/`xMotivo`/
   *   `uf`/`xmlEnviado`; 108/109 com `servicoParalisado: true`);
   * - falha depois de iniciado o envio (rede/timeout/TLS/HTTP fora de 2xx/resposta
   *   ilegível/lote 103-105) → lança `SefazComunicacaoError` com `chaveAcesso`,
   *   `xmlEnviado`, `etapa`, `definitivo`, `httpStatus?`, `cStat?` e `causa` (R16).
   * Nunca retorna `{ autorizada: false }` — trate rejeição no `catch` e chame
   * `consultarProtocolo(chave)` antes de reemitir (a numeração pode ter sido consumida).
   *
   * `opcoes.aoAssinar` recebe a chave e o XML assinado antes do envio.
   */
  async transmitir(nfe: NFeProps, opcoes: TransmitOptions = {}): Promise<TransmitResult> {
    const ambiente = (nfe.identificacao?.ambiente ??
      (this.environment === 'production' ? 1 : 2)) as 1 | 2;
    const modelo = nfe.identificacao.modelo ?? '55';
    if (modelo === '65' && (!this.cIdToken || !this.csc)) {
      throw new NFeError('cIdToken e csc sao obrigatorios para NFC-e (modelo 65)');
    }
    const nfeComAmbiente: NFeProps = {
      ...nfe,
      identificacao: {
        ...nfe.identificacao,
        ambiente
      }
    };

    const useCase = new TransmitNFeUseCase({
      xmlBuilder: this.xmlBuilder,
      xmlSigner: this.xmlSigner,
      certificate: this.certificate,
      transport: this.transport,
      environment: this.environment,
      uf: this.uf,
      cIdToken: this.cIdToken,
      csc: this.csc
    });
    return useCase.execute(nfeComAmbiente, opcoes);
  }

  /**
   * Gera NFC-e/NF-e em contingencia sem transmitir (offline).
   * Persista `xmlAssinado` e transmita depois dentro do prazo da UF
   * (ex: MT = ate o 1o dia util subsequente). Nao faz reenvio automatico.
   */
  async gerarContingencia(nfe: NFeProps): Promise<ContingenciaResult> {
    const ambiente = (nfe.identificacao?.ambiente ??
      (this.environment === 'production' ? 1 : 2)) as 1 | 2;
    const modelo = nfe.identificacao.modelo ?? '55';
    if (modelo === '65' && (!this.cIdToken || !this.csc)) {
      throw new NFeError('cIdToken e csc sao obrigatorios para NFC-e (modelo 65)');
    }
    const nfeComAmbiente: NFeProps = {
      ...nfe,
      identificacao: {
        ...nfe.identificacao,
        ambiente
      }
    };
    const useCase = new GerarContingenciaUseCase({
      xmlBuilder: this.xmlBuilder,
      xmlSigner: this.xmlSigner,
      certificate: this.certificate,
      environment: this.environment,
      uf: this.uf,
      cIdToken: this.cIdToken,
      csc: this.csc
    });
    return useCase.execute(nfeComAmbiente);
  }

  /**
   * Retransmite um XML ja assinado de contingencia sem reconstruir nem
   * reassinar (mesma chave, tpEmis, dhCont/xJust, dhEmi e DigestValue).
   * Persista o `xmlAssinado` gerado offline e chame este metodo quando a
   * rede voltar, dentro do prazo da UF. Fila, prazo e tela ficam no ERP.
   */
  async retransmitirContingencia(xmlAssinado: string): Promise<TransmitResult> {
    const useCase = new RetransmitirContingenciaUseCase({
      certificate: this.certificate,
      transport: this.transport,
      environment: this.environment,
      uf: this.uf,
      cIdToken: this.cIdToken,
      csc: this.csc
    });
    return useCase.execute(xmlAssinado);
  }

  /**
   * Reenvia um XML JA ASSINADO (emissao normal tpEmis 1 — modelos 55 e 65 — ou
   * contingencia) sem reconstruir nem reassinar: mesma chave, numero, dhEmi e
   * DigestValue; o <NFe> segue byte-identico (infNFeSupl inserido so na NFC-e
   * que nao o traga). Uso tipico: apos `SefazComunicacaoError`, consultar a
   * `chaveAcesso`; se a consulta responder 217 (nao consta), reenviar UMA vez o
   * `xmlEnviado` — se a SEFAZ ja tinha processado, ela responde duplicidade.
   *
   * Mesmo contrato de erro do `transmitir` (R16): `SefazComunicacaoError` do
   * inicio do envio ao fim do parse (inclui lote 103/105), `SefazRejectError`
   * com `xmlEnviado` para cStat final (108/109 com `servicoParalisado`).
   */
  async retransmitirAssinado(xmlAssinado: string): Promise<TransmitResult> {
    const useCase = new RetransmitirAssinadoUseCase({
      certificate: this.certificate,
      transport: this.transport,
      environment: this.environment,
      uf: this.uf,
      cIdToken: this.cIdToken,
      csc: this.csc
    });
    return useCase.execute(xmlAssinado);
  }

  async consultarProtocolo(chaveAcesso: string): Promise<ConsultResult> {
    const useCase = new ConsultProtocolUseCase({
      certificate: this.certificate,
      transport: this.transport,
      environment: this.environment
    });
    return useCase.execute(chaveAcesso);
  }

  async cancelar(input: CancelaInput): Promise<EventoResult> {
    const useCase = new CancelaNFeUseCase({
      certificate: this.certificate,
      transport: this.transport,
      xmlSigner: this.xmlSigner,
      environment: this.environment
    });
    return useCase.execute(input);
  }

  /**
   * Cancelamento por substituição de NFC-e (evento 110112, só modelo 65).
   * Cancela a NFC-e errada referenciando a NFC-e correta (`chaveSubstituta`).
   */
  async cancelarSubstituicao(input: CancelaSubstituicaoInput): Promise<EventoResult> {
    const useCase = new CancelaSubstituicaoUseCase({
      certificate: this.certificate,
      transport: this.transport,
      xmlSigner: this.xmlSigner,
      environment: this.environment
    });
    return useCase.execute(input);
  }

  async cartaCorrecao(input: CartaCorrecaoInput): Promise<EventoResult> {
    const useCase = new CartaCorrecaoUseCase({
      certificate: this.certificate,
      transport: this.transport,
      xmlSigner: this.xmlSigner,
      environment: this.environment
    });
    return useCase.execute(input);
  }

  async inutilizar(input: InutilizaInput): Promise<InutilizacaoResult> {
    const useCase = new InutilizaNFeUseCase({
      certificate: this.certificate,
      transport: this.transport,
      xmlSigner: this.xmlSigner,
      environment: this.environment
    });
    return useCase.execute({
      ...input,
      uf: input.uf ?? this.uf
    });
  }

  async distribuicaoPorNSU(cnpj: string, ultNSU?: string): Promise<DistribuicaoResult> {
    const useCase = new DistribuicaoDFeUseCase({
      certificate: this.certificate,
      transport: this.transport,
      environment: this.environment
    });
    return useCase.consultarPorNSU(cnpj, this.uf, ultNSU);
  }

  async distribuicaoPorChave(cnpj: string, chaveAcesso: string): Promise<DistribuicaoResult> {
    const useCase = new DistribuicaoDFeUseCase({
      certificate: this.certificate,
      transport: this.transport,
      environment: this.environment
    });
    return useCase.consultarPorChave(cnpj, this.uf, chaveAcesso);
  }

  async danfe(xmlAutorizado: string): Promise<Buffer> {
    const useCase = new GerarDanfeUseCase();
    return useCase.execute(xmlAutorizado);
  }
}
