import { Pendencias } from '@sped/application/Pendencias';
import { ItemDaNota, NotaFiscalLida } from '@sped/domain/nota-fiscal';
import { FONTE_DA_REDUCAO_DE_BASE, calcularReducaoDeBase } from '@sped/domain/reducao-base';
import { identificacao } from './comum';
import { LinhaAnalitica } from './tipos';

/**
 * VL_RED_BC do item, em centavos, com os componentes do proprio XML. `cst` e a
 * tributacao da linha do C190 (na entrada, a do declarante). Devolve null e
 * registra a pendencia quando a base reduzida nao fecha com o % de reducao ou
 * quando a combinacao nao tem regra: nunca recusa pelo CST 20 em si.
 */
export function reducaoDoItem(
  nota: NotaFiscalLida,
  item: ItemDaNota,
  cst: string,
  pendencias: Pendencias
): number | null {
  const icms = item.impostos.icms;
  const reducao = calcularReducaoDeBase({
    cst,
    vProdCentavos: item.vProdCentavos,
    vFreteCentavos: item.vFreteCentavos,
    vSegCentavos: item.vSegCentavos,
    vOutroCentavos: item.vOutroCentavos,
    vDescCentavos: item.vDescCentavos,
    vIPICentavos: item.impostos.ipi.vIPICentavos,
    vBCCentavos: icms.vBCCentavos,
    pRedBC: icms.pRedBC
  });
  if (reducao.resultado === 'inconsistente') {
    pendencias.bloquear({
      codigo: 'REDUCAO_DE_BASE_NAO_FECHA',
      mensagem:
        `A nota ${nota.numero}, item ${item.numero} não fecha base reduzida × % de redução; ` +
        `confira com o contador: ${reducao.motivo} (${identificacao(nota)})`,
      registro: 'C190',
      referencia: nota.chave,
      fonte: FONTE_DA_REDUCAO_DE_BASE
    });
    return null;
  }
  if (reducao.resultado === 'sem_regra') {
    pendencias.bloquear({
      codigo: 'REDUCAO_DE_BASE_SEM_REGRA',
      mensagem: `Item ${item.numero}: ${reducao.motivo} (${identificacao(nota)})`,
      registro: 'C190',
      referencia: nota.chave,
      fonte: FONTE_DA_REDUCAO_DE_BASE
    });
    return null;
  }
  return reducao.valorCentavos;
}

/**
 * Guia 3.2.4, C190 campo 10 (p. 108): com COD_SIT 00/01, o VL_RED_BC deve ser
 * maior que zero quando a tributacao da linha e 20 ou 70. Linha que somou zero
 * (pRedBC zerado no XML) nao passa no PVA: recusa citando a nota.
 */
export function conferirReducaoDasLinhas(
  nota: NotaFiscalLida,
  linhas: readonly LinhaAnalitica[],
  pendencias: Pendencias
): void {
  for (const linha of linhas) {
    if (!/(20|70)$/.test(linha.cst) || linha.reducaoCentavos > 0) continue;
    pendencias.bloquear({
      codigo: 'REDUCAO_DE_BASE_ZERADA',
      mensagem:
        `A nota ${nota.numero} tem CST ${linha.cst} no CFOP ${linha.cfop} sem valor de redução ` +
        `de base (pRedBC zerado no XML); confira com o contador (${identificacao(nota)})`,
      registro: 'C190',
      referencia: nota.chave,
      fonte: FONTE_DA_REDUCAO_DE_BASE
    });
  }
}
