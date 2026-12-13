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

/**
 * Autorizacao de uso do documento (protNFe): a nota esta armazenada na SEFAZ
 * e NAO deve ser corrigida nem transmitida de novo.
 * - 100 = Autorizado o uso da NF-e;
 * - 120 = Autorizado o uso da NF-e, com alerta (NT 2026.002 v1.00, item 2.1 —
 *   alertas em cMsg/xMsg do protocolo; tambem e o retorno do documento
 *   autorizado fora de prazo que contenha alertas);
 * - 150 = Autorizado o uso da NF-e, autorizacao fora de prazo (regras B09-20,
 *   NF-e 55 recebida com mais de 7 dias de atraso, e B09-40, NFC-e de
 *   contingencia transmitida apos 24 horas).
 * Tratar 120/150 como rejeicao deixa um documento valido sem registro.
 */
export const CSTAT_AUTORIZACAO_USO: readonly string[] = ['100', '120', '150'];

/** true quando o cStat do protocolo e autorizacao de uso (100, 120 ou 150). */
export function ehAutorizacaoDeUso(cStat: string | null | undefined): boolean {
  return cStat !== null && cStat !== undefined && CSTAT_AUTORIZACAO_USO.includes(cStat.trim());
}

/** true quando o cStat indica servico da SEFAZ paralisado (108/109). */
export function ehServicoParalisado(cStat: string | null | undefined): boolean {
  return cStat !== null && cStat !== undefined && CSTAT_SERVICO_PARALISADO.includes(cStat.trim());
}

/** true quando o cStat e de lote recebido/em processamento, sem resultado final (103/105). */
export function ehLoteSemResultado(cStat: string | null | undefined): boolean {
  return cStat !== null && cStat !== undefined && CSTAT_LOTE_SEM_RESULTADO.includes(cStat.trim());
}
