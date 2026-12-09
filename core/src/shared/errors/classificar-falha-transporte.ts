import { EtapaComunicacao, SefazTransportError } from './SefazTransportError';

export type ClassificacaoFalhaTransporte = {
  readonly etapa: EtapaComunicacao;
  readonly definitivo: boolean;
  readonly httpStatus?: number;
  readonly codigo?: string;
};

/**
 * Alertas TLS em que o servidor recusou o certificado do cliente (mTLS) ou o
 * handshake: certificado expirado/revogado/desconhecido, CA nao aceita,
 * certificado exigido. Repetir com o mesmo certificado nao resolve.
 */
const ALERTA_TLS_CERTIFICADO_CLIENTE =
  /^ERR_SSL_(?:SSLV3|TLSV1|TLSV13)_ALERT_(?:BAD_CERTIFICATE|UNSUPPORTED_CERTIFICATE|CERTIFICATE_[A-Z_]+|UNKNOWN_CA|ACCESS_DENIED|HANDSHAKE_FAILURE|DECRYPT_ERROR)$/;

/** Certificado/chave do cliente inutilizavel ao montar o contexto TLS (PFX, senha, algoritmo). */
const CERTIFICADO_LOCAL_INUTILIZAVEL = /^ERR_OSSL_(?:PKCS12|EVP|X509|ASN1|PEM)_/;
const MENSAGEM_CERTIFICADO_LOCAL = /mac verify failure|unsupported pkcs12|bad decrypt/i;

/** Falhas antes de qualquer byte chegar a SEFAZ: nome, rota, porta. */
const CODIGOS_CONEXAO = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'EHOSTDOWN',
  'ENETUNREACH',
  'ENETDOWN',
  'EADDRNOTAVAIL'
]);

/**
 * Verificacao do certificado DO SERVIDOR (so ocorre com rejectUnauthorized).
 * Nao e o certificado do emitente: tipico de proxy/portal interceptando a
 * rede ou cadeia de confianca local desatualizada — trata como conexao,
 * nao definitivo.
 */
const CODIGOS_CERTIFICADO_SERVIDOR = new Set([
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'CERT_REVOKED',
  'CERT_UNTRUSTED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'ERR_TLS_CERT_ALTNAME_INVALID'
]);

/**
 * Classifica um codigo de erro de rede/TLS do Node. Retorna `undefined`
 * quando o codigo nao diz nada sobre a etapa (ex.: ECONNRESET, que depende
 * de quando aconteceu — quem chama decide pela etapa observada).
 */
export function classificarCodigoDeRede(
  codigo: string | undefined,
  mensagem?: string
): { readonly etapa: EtapaComunicacao; readonly definitivo: boolean } | undefined {
  if (codigo && ALERTA_TLS_CERTIFICADO_CLIENTE.test(codigo)) {
    return { etapa: 'conexao', definitivo: true };
  }
  if (codigo && CERTIFICADO_LOCAL_INUTILIZAVEL.test(codigo)) {
    return { etapa: 'conexao', definitivo: true };
  }
  if (mensagem && MENSAGEM_CERTIFICADO_LOCAL.test(mensagem)) {
    return { etapa: 'conexao', definitivo: true };
  }
  if (codigo && (CODIGOS_CONEXAO.has(codigo) || CODIGOS_CERTIFICADO_SERVIDOR.has(codigo))) {
    return { etapa: 'conexao', definitivo: false };
  }
  return undefined;
}

/**
 * Classifica qualquer falha lancada por um `SefazTransport` (o padrao ou um
 * customizado) em etapa/definitivo/httpStatus:
 * 1. `SefazTransportError` (transporte padrao) → usa o que o transporte observou;
 * 2. erro com status HTTP fora de 2xx (`httpStatus`/`statusCode`/`status`/
 *    `response.status`) → `resposta`, definitivo so para 4xx;
 * 3. codigo de rede/TLS conhecido (no erro ou no `cause`) → tabela acima;
 * 4. qualquer outro → `etapaPadrao` (default `envio`), nao definitivo.
 */
export function classificarFalhaTransporte(
  falha: unknown,
  etapaPadrao: EtapaComunicacao = 'envio'
): ClassificacaoFalhaTransporte {
  if (falha instanceof SefazTransportError) {
    return {
      etapa: falha.etapa,
      definitivo: falha.definitivo,
      httpStatus: falha.httpStatus,
      codigo: falha.codigo
    };
  }

  const httpStatus = statusHttpDe(falha);
  if (httpStatus !== undefined) {
    return { etapa: 'resposta', definitivo: ehHttp4xx(httpStatus), httpStatus };
  }

  const codigo = codigoDe(falha);
  const porCodigo = classificarCodigoDeRede(codigo, mensagemDe(falha));
  if (porCodigo) {
    return { ...porCodigo, codigo };
  }
  return { etapa: etapaPadrao, definitivo: false, codigo };
}

export function ehHttp4xx(status: number): boolean {
  return status >= 400 && status < 500;
}

export function ehHttpForaDe2xx(status: number): boolean {
  if (!Number.isInteger(status) || status < 100 || status > 599) return false;
  return status < 200 || status >= 300;
}

function propriedade(obj: unknown, nome: string): unknown {
  if (typeof obj !== 'object' || obj === null) return undefined;
  return (obj as Record<string, unknown>)[nome];
}

function statusHttpDe(falha: unknown): number | undefined {
  const candidatos = [
    propriedade(falha, 'httpStatus'),
    propriedade(falha, 'statusCode'),
    propriedade(falha, 'status'),
    propriedade(propriedade(falha, 'response'), 'status')
  ];
  for (const c of candidatos) {
    if (typeof c === 'number' && ehHttpForaDe2xx(c)) return c;
  }
  return undefined;
}

function codigoDe(falha: unknown): string | undefined {
  let atual: unknown = falha;
  for (let i = 0; i < 3 && atual; i++) {
    const codigo = propriedade(atual, 'code');
    if (typeof codigo === 'string' && codigo) return codigo;
    atual = propriedade(atual, 'cause');
  }
  return undefined;
}

function mensagemDe(falha: unknown): string | undefined {
  let atual: unknown = falha;
  const partes: string[] = [];
  for (let i = 0; i < 3 && atual; i++) {
    const msg = propriedade(atual, 'message');
    if (typeof msg === 'string') partes.push(msg);
    atual = propriedade(atual, 'cause');
  }
  return partes.length > 0 ? partes.join(' | ') : undefined;
}
