import { DFeError } from './DFeError';

/**
 * Em que ponto da comunicacao com a SEFAZ a falha aconteceu:
 * - `conexao`: antes de a requisicao chegar a SEFAZ (DNS, TCP recusado,
 *   handshake TLS/mTLS). O documento nao foi entregue.
 * - `envio`: conexao aberta, requisicao enviada (ou em envio) e nenhuma
 *   resposta comecou a chegar. A SEFAZ PODE ter recebido e processado.
 * - `resposta`: a resposta comecou a chegar mas veio incompleta, com HTTP
 *   fora de 2xx, ilegivel ou sem resultado final. A SEFAZ PODE ter processado.
 */
export type EtapaComunicacao = 'conexao' | 'envio' | 'resposta';

export type SefazTransportErrorDetalhes = {
  readonly etapa: EtapaComunicacao;
  /**
   * true = falha deterministica, repetir/contingenciar nao resolve
   * (HTTP 4xx; certificado do cliente recusado/expirado/ilegivel no TLS).
   */
  readonly definitivo: boolean;
  /** Status HTTP quando a SEFAZ respondeu fora de 2xx. */
  readonly httpStatus?: number;
  /** Codigo do erro de rede/TLS do Node (ex.: ECONNRESET, ETIMEDOUT). */
  readonly codigo?: string;
};

/**
 * Falha de transporte (rede, TLS, HTTP) do `NodeHttpSefazTransport`.
 * Estende `DFeError` (compativel com quem ja trata `DFeError`) e carrega
 * a etapa da falha para o use case montar o erro de dominio adequado.
 */
export class SefazTransportError extends DFeError {
  public readonly etapa: EtapaComunicacao;
  public readonly definitivo: boolean;
  public readonly httpStatus?: number;
  public readonly codigo?: string;

  constructor(message: string, detalhes: SefazTransportErrorDetalhes, cause?: Error) {
    super(message, cause);
    this.name = 'SefazTransportError';
    this.etapa = detalhes.etapa;
    this.definitivo = detalhes.definitivo;
    this.httpStatus = detalhes.httpStatus;
    this.codigo = detalhes.codigo;
  }
}
