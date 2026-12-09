import { request as httpsRequest } from 'node:https';
import type { ClientRequest } from 'node:http';
import type { Socket } from 'node:net';
import { URL } from 'node:url';
import { SefazTransport, SefazRequest, SefazResponse } from '@core/contracts/SefazTransport';
import { EtapaComunicacao, SefazTransportError } from '@core/shared/errors/SefazTransportError';
import {
  classificarCodigoDeRede,
  ehHttp4xx
} from '@core/shared/errors/classificar-falha-transporte';

type DetalheFalha = {
  readonly causa?: Error;
  readonly httpStatus?: number;
  readonly codigo?: string;
};

/**
 * Transporte HTTPS com mTLS para os webservices da SEFAZ.
 *
 * Toda falha sai como `SefazTransportError` (estende `DFeError`) com a etapa
 * observada (R16): `conexao` (antes do handshake TLS terminar), `envio`
 * (conectado, sem resposta ainda) ou `resposta` (resposta iniciada: HTTP fora
 * de 2xx, corpo interrompido). HTTP 4xx e certificado do cliente recusado/
 * ilegivel saem com `definitivo: true`.
 */
export class NodeHttpSefazTransport implements SefazTransport {
  private readonly timeout: number;
  private readonly rejectUnauthorized: boolean;

  constructor(options?: { timeout?: number; rejectUnauthorized?: boolean }) {
    this.timeout = options?.timeout ?? 30000;
    this.rejectUnauthorized = options?.rejectUnauthorized ?? false;
  }

  async send(req: SefazRequest): Promise<SefazResponse> {
    return new Promise((resolve, reject) => {
      let conectado = false;
      let respostaIniciada = false;
      let encerrado = false;

      const etapaAtual = (): EtapaComunicacao => {
        if (respostaIniciada) return 'resposta';
        return conectado ? 'envio' : 'conexao';
      };

      const falhar = (
        mensagem: string,
        etapaObservada: EtapaComunicacao,
        detalhe: DetalheFalha = {}
      ): void => {
        if (encerrado) return;
        encerrado = true;
        const codigo = detalhe.codigo ?? codigoDe(detalhe.causa);
        const porCodigo = classificarCodigoDeRede(codigo, detalhe.causa?.message);
        const definitivo =
          detalhe.httpStatus !== undefined
            ? ehHttp4xx(detalhe.httpStatus)
            : (porCodigo?.definitivo ?? false);
        reject(
          new SefazTransportError(
            mensagem,
            {
              etapa: porCodigo?.etapa ?? etapaObservada,
              definitivo,
              httpStatus: detalhe.httpStatus,
              codigo
            },
            detalhe.causa
          )
        );
      };

      let httpReq: ClientRequest;
      let utf8Buffer: Buffer;
      try {
        const url = new URL(req.url);

        // Garante UTF-8 limpo: normaliza Unicode (NFC), remove BOM e chars invalidos em XML 1.0
        const cleanXml = req.xml
          .normalize('NFC')
          .replace(/﻿/g, '')
          .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\x80-\x9F￾￿]/g, '');
        utf8Buffer = Buffer.from(cleanXml, 'utf-8');

        httpReq = httpsRequest(
          {
            hostname: url.hostname,
            port: url.port || 443,
            path: url.pathname + url.search,
            method: 'POST',
            headers: {
              'Content-Type': `application/soap+xml; charset=UTF-8; action="${req.soapAction}"`,
              SOAPAction: req.soapAction,
              'Content-Length': utf8Buffer.byteLength
            },
            pfx: req.pfx,
            passphrase: req.password,
            rejectUnauthorized: this.rejectUnauthorized,
            timeout: this.timeout
          },
          (res) => {
            respostaIniciada = true;
            const chunks: Buffer[] = [];

            res.on('data', (chunk: Buffer) => {
              chunks.push(chunk);
            });

            res.on('end', () => {
              if (encerrado) return;
              const body = Buffer.concat(chunks).toString('utf-8');
              const statusCode = res.statusCode ?? 0;

              if (statusCode < 200 || statusCode >= 300) {
                falhar(
                  `Erro HTTP ${statusCode} ao comunicar com SEFAZ: ${body.slice(0, 500)}`,
                  'resposta',
                  { httpStatus: statusCode }
                );
                return;
              }

              encerrado = true;
              resolve({ xml: body, statusCode });
            });

            // Status ja recebido fora de 2xx continua valendo se o corpo for interrompido.
            const statusForaDe2xx = (): number | undefined => {
              const s = res.statusCode;
              return s !== undefined && (s < 200 || s >= 300) ? s : undefined;
            };

            res.on('error', (err) => {
              falhar(`Erro ao ler resposta da SEFAZ: ${err.message}`, 'resposta', {
                causa: err,
                httpStatus: statusForaDe2xx()
              });
            });

            res.on('close', () => {
              if (!res.complete) {
                falhar('Conexao encerrada antes do fim da resposta da SEFAZ', 'resposta', {
                  codigo: 'ECONNRESET',
                  httpStatus: statusForaDe2xx()
                });
              }
            });
          }
        );
      } catch (err) {
        // Falha sincrona ao montar a requisicao/contexto TLS (URL invalida, PFX ilegivel).
        const causa = err instanceof Error ? err : new Error(String(err));
        falhar(`Erro de conexao com SEFAZ: ${causa.message}`, 'conexao', { causa });
        return;
      }

      httpReq.on('socket', (socket: Socket) => {
        // Socket reaproveitado (keep-alive) ja passou pelo handshake TLS.
        if (httpReq.reusedSocket) {
          conectado = true;
          return;
        }
        socket.once('secureConnect', () => {
          conectado = true;
        });
      });

      httpReq.on('timeout', () => {
        falhar('Timeout ao comunicar com SEFAZ', etapaAtual(), { codigo: 'ETIMEDOUT' });
        httpReq.destroy();
      });

      httpReq.on('error', (err) => {
        falhar(`Erro de conexao com SEFAZ: ${err.message}`, etapaAtual(), { causa: err });
      });

      httpReq.write(utf8Buffer);
      httpReq.end();
    });
  }
}

function codigoDe(err: Error | undefined): string | undefined {
  const codigo = (err as { code?: unknown } | undefined)?.code;
  return typeof codigo === 'string' && codigo ? codigo : undefined;
}
