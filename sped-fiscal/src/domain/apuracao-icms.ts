import { ResumoApuracao } from './resultado';

/**
 * Apuracao do ICMS - operacoes proprias (registro E110).
 *
 * Fonte das formulas: Guia Pratico da EFD ICMS/IPI 3.2.4, registro E110,
 * campos 04, 05, 08, 09, 11 a 15 (p. 227 a 229). A natureza de cada ajuste
 * vem do 4o caractere do codigo (NT 2026.001, tabela 5.1.1, p. 41).
 */

export type AjusteDaApuracao = {
  /** Codigo de 8 caracteres da tabela 5.1.1 da UF. */
  readonly codigo: string;
  readonly valorCentavos: number;
};

export type DadosDaApuracao = {
  /** Soma do VL_ICMS dos C190 de saida. */
  readonly totalDebitosCentavos: number;
  /** Soma do VL_ICMS dos C190 de entrada. */
  readonly totalCreditosCentavos: number;
  readonly saldoCredorAnteriorCentavos: number;
  readonly ajustes: readonly AjusteDaApuracao[];
};

export type ApuracaoFechada = Omit<
  ResumoApuracao,
  'fcpSaidasCentavos' | 'fcpEntradasCreditadasCentavos' | 'fecoepARecolherCentavos'
>;

function somaPorUtilizacao(ajustes: readonly AjusteDaApuracao[], utilizacao: string): number {
  return ajustes
    .filter((a) => a.codigo.charAt(2) === '0' && a.codigo.charAt(3) === utilizacao)
    .reduce((soma, a) => soma + a.valorCentavos, 0);
}

/**
 * Saldo devedor antes das deducoes (campo 11 do E110): base do limite do
 * FECOEP. Negativo vira zero.
 */
export function saldoDevedorAntesDasDeducoes(dados: DadosDaApuracao): number {
  const expressao = expressaoDoSaldo(dados);
  return expressao > 0 ? expressao : 0;
}

function expressaoDoSaldo(dados: DadosDaApuracao): number {
  const debitos =
    dados.totalDebitosCentavos +
    somaPorUtilizacao(dados.ajustes, '0') +
    somaPorUtilizacao(dados.ajustes, '1');
  const creditos =
    dados.totalCreditosCentavos +
    somaPorUtilizacao(dados.ajustes, '2') +
    somaPorUtilizacao(dados.ajustes, '3') +
    dados.saldoCredorAnteriorCentavos;
  return debitos - creditos;
}

export function fecharApuracao(dados: DadosDaApuracao): ApuracaoFechada {
  const expressao = expressaoDoSaldo(dados);
  const deducoes = somaPorUtilizacao(dados.ajustes, '4');
  const debitosEspeciais = somaPorUtilizacao(dados.ajustes, '5');
  const apurado = expressao > 0 ? expressao : 0;
  const liquido = expressao - deducoes;
  return {
    totalDebitosCentavos: dados.totalDebitosCentavos,
    ajustesDebitoDocumentoCentavos: 0,
    totalAjustesDebitoCentavos: somaPorUtilizacao(dados.ajustes, '0'),
    estornosCreditoCentavos: somaPorUtilizacao(dados.ajustes, '1'),
    totalCreditosCentavos: dados.totalCreditosCentavos,
    ajustesCreditoDocumentoCentavos: 0,
    totalAjustesCreditoCentavos: somaPorUtilizacao(dados.ajustes, '2'),
    estornosDebitoCentavos: somaPorUtilizacao(dados.ajustes, '3'),
    saldoCredorAnteriorCentavos: dados.saldoCredorAnteriorCentavos,
    saldoDevedorApuradoCentavos: apurado,
    totalDeducoesCentavos: deducoes,
    icmsARecolherCentavos: apurado - deducoes > 0 ? apurado - deducoes : 0,
    saldoCredorATransportarCentavos: liquido < 0 ? -liquido : 0,
    debitosEspeciaisCentavos: debitosEspeciais
  };
}
