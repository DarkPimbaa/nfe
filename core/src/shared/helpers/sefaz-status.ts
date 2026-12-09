/**
 * Classificacao de cStat da SEFAZ que NAO sao rejeicao de documento.
 * Os codigos sao os mesmos em NF-e/NFC-e, CT-e e MDF-e (MOC, tabela de
 * codigos de status de lote/servico).
 */

/** 108 = Servico paralisado momentaneamente; 109 = paralisado sem previsao. */
export const CSTAT_SERVICO_PARALISADO: readonly string[] = ['108', '109'];

/**
 * 103 = Lote recebido com sucesso; 105 = Lote em processamento.
 * Nenhum dos dois e resultado final do documento: a SEFAZ pode autorizar
 * depois, entao o chamador precisa CONSULTAR antes de qualquer reemissao.
 */
export const CSTAT_LOTE_SEM_RESULTADO: readonly string[] = ['103', '105'];

/** true quando o cStat indica servico da SEFAZ paralisado (108/109). */
export function ehServicoParalisado(cStat: string | null | undefined): boolean {
  return cStat !== null && cStat !== undefined && CSTAT_SERVICO_PARALISADO.includes(cStat.trim());
}

/** true quando o cStat e de lote recebido/em processamento, sem resultado final (103/105). */
export function ehLoteSemResultado(cStat: string | null | undefined): boolean {
  return cStat !== null && cStat !== undefined && CSTAT_LOTE_SEM_RESULTADO.includes(cStat.trim());
}
