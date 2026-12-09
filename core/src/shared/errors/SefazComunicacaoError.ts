import { DFeError } from './DFeError';
import { EtapaComunicacao } from './SefazTransportError';
import { classificarFalhaTransporte } from './classificar-falha-transporte';

/** O documento que estava sendo transmitido quando a comunicacao falhou. */
export type TentativaTransmissao = {
  /** Chave de acesso (44 digitos) extraida do `Id` do `infNFe` assinado. */
  readonly chaveAcesso: string;
  /** XML assinado exatamente como foi entregue ao transporte. */
  readonly xmlEnviado: string;
};

export type SefazComunicacaoErrorProps = TentativaTransmissao & {
  readonly etapa: EtapaComunicacao;
  readonly definitivo: boolean;
  readonly httpStatus?: number;
  readonly cStat?: string;
  /** Erro original (rede, TLS, HTTP, parse). */
  readonly causa?: unknown;
  /** Texto complementar para a mensagem (ex.: xMotivo do lote 103/105). */
  readonly detalhe?: string;
};

/**
 * Falha de comunicacao com a SEFAZ DEPOIS de iniciado o envio do documento
 * (R16): timeout, queda/reset de conexao, DNS, TLS, HTTP fora de 2xx,
 * resposta SOAP ilegivel/sem cStat, ou lote sem resultado final (103/105).
 *
 * Nao e rejeicao: a SEFAZ PODE ter recebido e autorizado o documento. Por
 * isso o erro carrega a chave e o XML assinado da tentativa — o chamador
 * deve CONSULTAR a chave antes de qualquer reemissao (sem isso, duplicidade).
 *
 * - `etapa`: onde falhou (`conexao` | `envio` | `resposta`);
 * - `definitivo`: true = nao adianta repetir nem contingenciar (HTTP 4xx,
 *   certificado do cliente recusado/expirado/ilegivel no TLS);
 * - `httpStatus`: status HTTP quando a SEFAZ respondeu fora de 2xx;
 * - `cStat`: cStat de lote nao final (103/105), quando houver;
 * - `causa`: o erro original (tambem em `cause` quando for um `Error`).
 */
export class SefazComunicacaoError extends DFeError {
  public readonly chaveAcesso: string;
  public readonly xmlEnviado: string;
  public readonly etapa: EtapaComunicacao;
  public readonly definitivo: boolean;
  public readonly httpStatus?: number;
  public readonly cStat?: string;
  public readonly causa?: unknown;

  constructor(props: SefazComunicacaoErrorProps) {
    super(montarMensagem(props), props.causa instanceof Error ? props.causa : undefined);
    this.name = 'SefazComunicacaoError';
    this.chaveAcesso = props.chaveAcesso;
    this.xmlEnviado = props.xmlEnviado;
    this.etapa = props.etapa;
    this.definitivo = props.definitivo;
    this.httpStatus = props.httpStatus;
    this.cStat = props.cStat;
    this.causa = props.causa;
  }

  /**
   * Monta o erro a partir do que um `SefazTransport.send` lancou, classificando
   * etapa/definitivo/httpStatus (ver `classificarFalhaTransporte`).
   */
  static deFalhaDeTransporte(
    causa: unknown,
    tentativa: TentativaTransmissao
  ): SefazComunicacaoError {
    const c = classificarFalhaTransporte(causa);
    return new SefazComunicacaoError({
      chaveAcesso: tentativa.chaveAcesso,
      xmlEnviado: tentativa.xmlEnviado,
      etapa: c.etapa,
      definitivo: c.definitivo,
      httpStatus: c.httpStatus,
      causa
    });
  }
}

function montarMensagem(props: SefazComunicacaoErrorProps): string {
  const marcas = [`etapa ${props.etapa}`];
  if (props.httpStatus !== undefined) marcas.push(`HTTP ${props.httpStatus}`);
  if (props.cStat !== undefined) marcas.push(`cStat ${props.cStat}`);
  if (props.definitivo) marcas.push('definitivo');

  const textos: string[] = [];
  if (props.detalhe) textos.push(props.detalhe);
  const causa = mensagemDaCausa(props.causa);
  if (causa) textos.push(causa);

  return (
    `Falha de comunicacao com a SEFAZ (${marcas.join(', ')}) — chave ${props.chaveAcesso}` +
    (textos.length > 0 ? `: ${textos.join(' — ')}` : '')
  );
}

function mensagemDaCausa(causa: unknown): string | undefined {
  if (causa instanceof Error) return causa.message;
  if (typeof causa === 'string') return causa;
  return undefined;
}
