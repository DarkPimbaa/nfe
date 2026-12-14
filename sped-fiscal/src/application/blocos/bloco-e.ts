import { Pendencias } from '@sped/application/Pendencias';
import { ObrigacaoDaUf, TabelasFiscais, TipoDeObrigacao } from '@sped/contracts/TabelasFiscais';
import {
  AjusteDaApuracao,
  fecharApuracao,
  saldoDevedorAntesDasDeducoes
} from '@sped/domain/apuracao-icms';
import { calcularFecoep } from '@sped/domain/fecoep';
import { Registro, registro } from '@sped/domain/registro';
import { ResumoApuracao } from '@sped/domain/resultado';
import { formatarCentavos } from '@sped/shared/decimal';
import { formatarData, formatarPeriodo } from '@sped/shared/formato';

export type DadosDoBlocoE = {
  readonly uf: string;
  readonly dataInicial: string;
  readonly dataFinal: string;
  /** Soma do VL_ICMS dos C190 de saida. */
  readonly totalDebitosCentavos: number;
  /** Soma do VL_ICMS dos C190 de entrada. */
  readonly totalCreditosCentavos: number;
  readonly saldoCredorAnteriorCentavos: number;
  readonly fcpSaidasCentavos: number;
  readonly fcpEntradasCreditadasCentavos: number;
};

export type BlocoE = {
  readonly registros: Registro[];
  readonly apuracao: ResumoApuracao;
};

type AjusteDoE111 = AjusteDaApuracao & { readonly indicadorDeBeneficio: string };

function e116(
  dados: DadosDoBlocoE,
  obrigacao: TipoDeObrigacao,
  rotulo: string,
  valorCentavos: number,
  tabelas: TabelasFiscais,
  pendencias: Pendencias
): Registro | null {
  const linha: ObrigacaoDaUf | null = tabelas.obrigacaoDaUf(dados.uf, obrigacao, dados.dataFinal);
  const mes = dados.dataFinal.slice(0, 7);
  const vencimento = tabelas.vencimentoDaObrigacao(dados.uf, obrigacao, mes);
  const faltas: string[] = [];
  if (linha === null) faltas.push('linha da obrigacao');
  if (linha !== null && linha.codigoObrigacao === null) faltas.push('codigo da obrigacao (COD_OR)');
  if (linha !== null && linha.codigoReceita === null) faltas.push('codigo de receita (COD_REC)');
  if (vencimento === null) faltas.push(`vencimento do mes ${mes} (DT_VCTO)`);
  if (faltas.length > 0 || linha === null || vencimento === null) {
    pendencias.bloquear({
      codigo: 'E116_SEM_TABELA',
      mensagem:
        `Ha ${formatarCentavos(valorCentavos)} de ${rotulo} a recolher, mas a tabela de ` +
        `obrigacoes de ${dados.uf} nao tem: ${faltas.join('; ')}` +
        (linha?.pendencia ? `. Pendente: ${linha.pendencia}` : ''),
      registro: 'E116',
      referencia: obrigacao,
      fonte: linha?.fonte
    });
    return null;
  }
  return registro(
    'E116',
    linha.codigoObrigacao ?? '',
    formatarCentavos(valorCentavos),
    formatarData(vencimento.dataDeVencimento),
    linha.codigoReceita ?? '',
    '',
    '',
    '',
    '',
    formatarPeriodo(dados.dataFinal)
  );
}

/**
 * Bloco E: apuracao do ICMS - operacoes proprias (E100, E110, E111, E116).
 * Registra pendencia bloqueante quando ha valor a recolher e a tabela da UF
 * nao tem o codigo ou o vencimento.
 */
export function montarBlocoE(
  dados: DadosDoBlocoE,
  tabelas: TabelasFiscais,
  pendencias: Pendencias
): BlocoE {
  const base = {
    totalDebitosCentavos: dados.totalDebitosCentavos,
    totalCreditosCentavos: dados.totalCreditosCentavos,
    saldoCredorAnteriorCentavos: dados.saldoCredorAnteriorCentavos
  };
  const saldoDevedor = saldoDevedorAntesDasDeducoes({ ...base, ajustes: [] });
  const fecoep = calcularFecoep({
    fcpSaidasCentavos: dados.fcpSaidasCentavos,
    fcpEntradasCreditadasCentavos: dados.fcpEntradasCreditadasCentavos,
    saldoDevedorCentavos: saldoDevedor
  });

  const ajustes: AjusteDoE111[] = [];
  if (fecoep.aRecolherCentavos > 0) {
    for (const uso of ['FECOEP_DEDUCAO', 'FECOEP_DEBITO_ESPECIAL'] as const) {
      const ajuste = tabelas.ajusteDaUf(dados.uf, uso, dados.dataFinal);
      if (ajuste === null) {
        pendencias.bloquear({
          codigo: 'E111_SEM_TABELA',
          mensagem:
            `Ha ${formatarCentavos(fecoep.aRecolherCentavos)} de fundo de combate a pobreza a ` +
            `recolher, mas a tabela de ajustes de ${dados.uf} nao tem o codigo de ${uso}`,
          registro: 'E111',
          referencia: uso
        });
        continue;
      }
      ajustes.push({
        codigo: ajuste.codigo,
        valorCentavos: fecoep.aRecolherCentavos,
        indicadorDeBeneficio: ajuste.indicadorDeBeneficio
      });
    }
  } else if (fecoep.adicionalCentavos > 0) {
    pendencias.avisar({
      codigo: 'FECOEP_SEM_RECOLHIMENTO',
      mensagem:
        `Adicional do fundo de combate a pobreza de ${formatarCentavos(fecoep.adicionalCentavos)} ` +
        'no periodo, sem saldo devedor do ICMS: nada a recolher ao fundo',
      registro: 'E111',
      fonte: 'IN SEF/AL 6/2017, arts. 6o e 7o (lida em espelho)'
    });
  }
  if (fecoep.aRecolherCentavos > 0 && fecoep.aRecolherCentavos < fecoep.adicionalCentavos) {
    pendencias.avisar({
      codigo: 'FECOEP_LIMITADO_AO_SALDO_DEVEDOR',
      mensagem:
        `Adicional do fundo de ${formatarCentavos(fecoep.adicionalCentavos)} limitado ao saldo ` +
        `devedor de ${formatarCentavos(saldoDevedor)}`,
      registro: 'E111',
      fonte: 'IN SEF/AL 6/2017, arts. 6o e 7o (lida em espelho)'
    });
  }

  const fechada = fecharApuracao({ ...base, ajustes });
  const apuracao: ResumoApuracao = {
    ...fechada,
    fcpSaidasCentavos: dados.fcpSaidasCentavos,
    fcpEntradasCreditadasCentavos: dados.fcpEntradasCreditadasCentavos,
    fecoepARecolherCentavos: fecoep.aRecolherCentavos
  };

  const registros: Registro[] = [
    registro('E001', '0'),
    registro('E100', formatarData(dados.dataInicial), formatarData(dados.dataFinal)),
    registro(
      'E110',
      formatarCentavos(apuracao.totalDebitosCentavos),
      formatarCentavos(apuracao.ajustesDebitoDocumentoCentavos),
      formatarCentavos(apuracao.totalAjustesDebitoCentavos),
      formatarCentavos(apuracao.estornosCreditoCentavos),
      formatarCentavos(apuracao.totalCreditosCentavos),
      formatarCentavos(apuracao.ajustesCreditoDocumentoCentavos),
      formatarCentavos(apuracao.totalAjustesCreditoCentavos),
      formatarCentavos(apuracao.estornosDebitoCentavos),
      formatarCentavos(apuracao.saldoCredorAnteriorCentavos),
      formatarCentavos(apuracao.saldoDevedorApuradoCentavos),
      formatarCentavos(apuracao.totalDeducoesCentavos),
      formatarCentavos(apuracao.icmsARecolherCentavos),
      formatarCentavos(apuracao.saldoCredorATransportarCentavos),
      formatarCentavos(apuracao.debitosEspeciaisCentavos)
    )
  ];
  for (const ajuste of ajustes) {
    registros.push(
      registro(
        'E111',
        ajuste.codigo,
        '',
        formatarCentavos(ajuste.valorCentavos),
        ajuste.indicadorDeBeneficio
      )
    );
  }
  if (apuracao.icmsARecolherCentavos > 0) {
    const linha = e116(
      dados,
      'ICMS_NORMAL',
      'ICMS',
      apuracao.icmsARecolherCentavos,
      tabelas,
      pendencias
    );
    if (linha) registros.push(linha);
  }
  if (apuracao.debitosEspeciaisCentavos > 0) {
    const linha = e116(
      dados,
      'FECOEP',
      'fundo de combate a pobreza',
      apuracao.debitosEspeciaisCentavos,
      tabelas,
      pendencias
    );
    if (linha) registros.push(linha);
  }
  return { registros, apuracao };
}
