import type { NFeProps } from './entities/NFe';

/**
 * Regras de contingencia (tpEmis + dhCont/xJust).
 *
 * - tpEmis 9 e exclusivo da NFC-e (modelo 65); NF-e (modelo 55) usa 1-7.
 * - NFC-e (modelo 65) so admite 1 (normal) ou 9 (offline).
 * - tpEmis != 1 exige dhCont + xJust (MOC, Rej. 242/243 e correlatas).
 * - dhCont nao pode ser posterior a dhEmi.
 *
 * Nao faz I/O: apenas valida o objeto em memoria.
 */
export function errosContingencia(nfe: NFeProps): string[] {
  const id = nfe.identificacao;
  if (!id) return [];
  const erros: string[] = [];
  const tipoEmissao = id.tipoEmissao ?? 1;
  const modelo = id.modelo ?? '55';

  if (modelo === '65') {
    if (tipoEmissao !== 1 && tipoEmissao !== 9) {
      erros.push('NFC-e (modelo 65) so admite tpEmis 1 (normal) ou 9 (contingencia offline)');
    }
  } else if (tipoEmissao === 9) {
    erros.push('tpEmis 9 (contingencia offline) e exclusivo da NFC-e (modelo 65)');
  }

  if (tipoEmissao === 1) {
    if (id.dataHoraContingencia !== undefined || id.justificativaContingencia !== undefined) {
      erros.push('dhCont/xJust so devem ser informados quando tpEmis indica contingencia');
    }
    return erros;
  }

  if (id.dataHoraContingencia === undefined) {
    erros.push('tpEmis ' + tipoEmissao + ' exige dataHoraContingencia (dhCont)');
  }
  if (id.justificativaContingencia === undefined) {
    erros.push('tpEmis ' + tipoEmissao + ' exige justificativaContingencia (xJust 15-256)');
  } else {
    const len = id.justificativaContingencia.length;
    if (len < 15 || len > 256) {
      erros.push('xJust deve ter entre 15 e 256 caracteres');
    }
  }

  if (
    id.dataHoraContingencia instanceof Date &&
    id.dataEmissao instanceof Date &&
    id.dataHoraContingencia.getTime() > id.dataEmissao.getTime()
  ) {
    erros.push('dhCont nao pode ser posterior a dhEmi');
  }

  return erros;
}
