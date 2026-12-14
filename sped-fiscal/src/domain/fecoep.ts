/**
 * FECOEP (fundo de combate a pobreza de Alagoas) na apuracao propria.
 *
 * Fonte: Instrucao Normativa SEF/AL 6/2017, arts. 6o e 7o (com as redacoes das
 * IN 40/2018 e 54/2021), LIDA EM ESPELHO pelo ERP em 14/12/2026 e sujeita a
 * conferencia do consultor fiscal. Diario Oficial e portal da SEFAZ-AL nao
 * foram lidos.
 *
 * Regra:
 *  - adicional do periodo = FCP das saidas - FCP das entradas cujo imposto foi
 *    lancado a credito;
 *  - se o adicional for positivo e houver saldo devedor, recolhe-se ao fundo o
 *    MENOR entre o adicional e o saldo devedor: o valor vai como deducao
 *    (E111 AL040001) e como debito especial (E111 AL050001), com guia propria;
 *  - saldo credor (ou adicional zero ou negativo): nada a recolher.
 */

export type DadosDoFecoep = {
  readonly fcpSaidasCentavos: number;
  readonly fcpEntradasCreditadasCentavos: number;
  /** Saldo devedor do ICMS proprio antes das deducoes (E110 campo 11). */
  readonly saldoDevedorCentavos: number;
};

export type FecoepCalculado = {
  /** Saidas menos entradas creditadas; pode ser negativo. */
  readonly adicionalCentavos: number;
  /** Valor da deducao e do debito especial. Zero quando nao ha recolhimento. */
  readonly aRecolherCentavos: number;
};

export function calcularFecoep(dados: DadosDoFecoep): FecoepCalculado {
  const adicional = dados.fcpSaidasCentavos - dados.fcpEntradasCreditadasCentavos;
  if (adicional <= 0 || dados.saldoDevedorCentavos <= 0) {
    return { adicionalCentavos: adicional, aRecolherCentavos: 0 };
  }
  return {
    adicionalCentavos: adicional,
    aRecolherCentavos: Math.min(adicional, dados.saldoDevedorCentavos)
  };
}
