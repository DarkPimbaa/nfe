import { DFeError } from './DFeError';
import { ehServicoParalisado } from '../helpers/sefaz-status';

export class SefazRejectError extends DFeError {
  /**
   * true quando o cStat e 108/109 (servico da SEFAZ paralisado). Continua
   * sendo `SefazRejectError` (contrato R3), mas o chamador pode tratar como
   * indisponibilidade do servico e nao como rejeicao do documento.
   */
  public readonly servicoParalisado: boolean;

  constructor(
    public readonly cStat: string,
    public readonly xMotivo: string,
    public readonly uf?: string,
    /**
     * XML assinado que foi enviado (com infNFeSupl, sem protocolo).
     * Permite ao chamador guardar o XML mesmo na rejeição — essencial
     * p/ suporte comparar o que foi enviado com o que a SEFAZ esperava.
     */
    public readonly xmlEnviado?: string
  ) {
    super(`SEFAZ rejeitou o documento: [${cStat}] ${xMotivo}`);
    this.name = 'SefazRejectError';
    this.servicoParalisado = ehServicoParalisado(cStat);
  }
}
