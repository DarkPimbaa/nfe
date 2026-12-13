import { TransmitResult } from '@nfe/core/types';
import {
  RetransmitirAssinadoDeps,
  RetransmitirAssinadoUseCase
} from '@nfe/application/use-cases/RetransmitirAssinadoUseCase';

type RetransmitirContingenciaDeps = RetransmitirAssinadoDeps;

/**
 * Retransmite um XML ja assinado de contingencia sem reconstruir nem reassinar.
 * O Fisco exige o mesmo documento impresso no caixa (mesma chave, tpEmis,
 * dhCont/xJust, dhEmi e DigestValue) — reconstruir geraria cNF/chave novos.
 * Quando o XML ja traz <infNFeSupl>, ele segue byte-identico; quando nao traz
 * (modelo 65), o bloco e inserido como no envio normal. Fila, prazo e tela
 * ficam no ERP.
 *
 * E o `RetransmitirAssinadoUseCase` restrito a contingencia (recusa tpEmis 1).
 * Contrato de erro (estavel, throw-only, igual ao transmitir):
 * - sucesso (cStat 100, 120 ou 150 — 150 e o retorno da contingencia
 *   transmitida apos 24 horas, regra B09-40) resolve com
 *   `{ autorizada: true, protocolo, ... }`;
 * - rejeicao SEFAZ com cStat final lanca `SefazRejectError` com
 *   `cStat`/`xMotivo`/`uf` e o XML enviado em `xmlEnviado` (108/109 com
 *   `servicoParalisado: true`);
 * - falha depois de iniciado o envio (rede, timeout, TLS, HTTP fora de 2xx,
 *   resposta ilegivel, lote 103/105) lanca `SefazComunicacaoError` com a chave
 *   e o XML da tentativa (R16) — o erro original fica em `causa`/`cause`.
 * Nunca retorna `{ autorizada: false }` — trate no `catch` e chame
 * `consultarProtocolo(chave)` antes de reemitir.
 */
export class RetransmitirContingenciaUseCase {
  constructor(private readonly deps: RetransmitirContingenciaDeps) {}

  async execute(xmlAssinado: string): Promise<TransmitResult> {
    return new RetransmitirAssinadoUseCase(this.deps, { somenteContingencia: true }).execute(
      xmlAssinado
    );
  }
}
