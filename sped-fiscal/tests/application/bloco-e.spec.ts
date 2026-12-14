import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gerarEfdIcmsIpi } from '@sped/index';
import { COMPRA_TRIBUTADA, TRIBUTADO, compra, cupom } from '../helpers/cenarios';
import { codigos, entradaBase, ficha, gerar, textoDe } from '../helpers/entrada';

const P1 = ficha('P1', { fatoresConversao: [{ unidade: 'CX', fator: '12' }] });
const COMPRA = compra(1, [{ ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' }]);
/** Venda de R$ 5.000,00: ICMS 950,00 + FCP 50,00 = debito de 1.000,00. */
const VENDA_GRANDE = cupom(1, [
  { ...TRIBUTADO, vProd: 500000, vBC: 500000, vICMS: 95000, vFCP: 5000 }
]);

describe('Bloco E', () => {
  it('E001, E100 e E110 sempre presentes, mesmo sem movimento', () => {
    const r = gerar(entradaBase());
    assert.deepEqual(textoDe(r, 'E001'), ['|E001|0|']);
    assert.deepEqual(textoDe(r, 'E100'), ['|E100|01012027|31012027|']);
    assert.deepEqual(textoDe(r, 'E110'), [
      '|E110|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|'
    ]);
    assert.deepEqual(textoDe(r, 'E990'), ['|E990|4|']);
  });

  it('mes com saldo credor: transporta e nao gera E111 nem E116', () => {
    const r = gerar(
      entradaBase({
        entradas: [COMPRA],
        itens: [P1],
        saidas: [cupom(2, [TRIBUTADO])],
        saldoCredorAnteriorCentavos: 1500
      })
    );
    // debitos 20,00; creditos 200,00; saldo anterior 15,00; a transportar 195,00
    assert.deepEqual(textoDe(r, 'E110'), [
      '|E110|20,00|0,00|0,00|0,00|200,00|0,00|0,00|0,00|15,00|0,00|0,00|0,00|195,00|0,00|'
    ]);
    assert.equal(textoDe(r, 'E111').length + textoDe(r, 'E116').length, 0);
    assert.equal(r.resumo.apuracao?.saldoCredorATransportarCentavos, 19500);
  });

  it('saldo credor com FCP nas saidas: avisa que nada vai ao fundo', () => {
    const r = gerar(
      entradaBase({
        saidas: [cupom(2, [TRIBUTADO])],
        saldoCredorAnteriorCentavos: 100000
      })
    );
    assert.notEqual(r.arquivo, null);
    assert.deepEqual(
      r.avisos.map((a) => a.codigo),
      ['FECOEP_SEM_RECOLHIMENTO']
    );
    assert.equal(textoDe(r, 'E111').length, 0);
  });

  it('mes com saldo devedor e FCP: E111 AL040001 e AL050001, E116 do ICMS e do fundo', () => {
    const r = gerar(
      entradaBase({
        entradas: [COMPRA],
        itens: [P1],
        saidas: [VENDA_GRANDE],
        saldoCredorAnteriorCentavos: 5000
      })
    );
    // saldo devedor 1000 - 200 - 50 = 750,00; adicional = FCP saidas 50,00 - FCP creditado 10,00
    assert.deepEqual(textoDe(r, 'E110'), [
      '|E110|1000,00|0,00|0,00|0,00|200,00|0,00|0,00|0,00|50,00|750,00|40,00|710,00|0,00|40,00|'
    ]);
    assert.deepEqual(textoDe(r, 'E111'), ['|E111|AL040001||40,00|0|', '|E111|AL050001||40,00|0|']);
    assert.deepEqual(textoDe(r, 'E116'), [
      '|E116|000|710,00|10022027|TESTE-ICMS|||||012027|',
      '|E116|006|40,00|10022027|5005-9|||||012027|'
    ]);
    assert.deepEqual(r.resumo.apuracao, {
      totalDebitosCentavos: 100000,
      ajustesDebitoDocumentoCentavos: 0,
      totalAjustesDebitoCentavos: 0,
      estornosCreditoCentavos: 0,
      totalCreditosCentavos: 20000,
      ajustesCreditoDocumentoCentavos: 0,
      totalAjustesCreditoCentavos: 0,
      estornosDebitoCentavos: 0,
      saldoCredorAnteriorCentavos: 5000,
      saldoDevedorApuradoCentavos: 75000,
      totalDeducoesCentavos: 4000,
      icmsARecolherCentavos: 71000,
      saldoCredorATransportarCentavos: 0,
      debitosEspeciaisCentavos: 4000,
      fcpSaidasCentavos: 5000,
      fcpEntradasCreditadasCentavos: 1000,
      fecoepARecolherCentavos: 4000
    });
  });

  it('fundo limitado ao saldo devedor: recolhe o menor dos dois, com aviso', () => {
    const r = gerar(entradaBase({ saidas: [VENDA_GRANDE], saldoCredorAnteriorCentavos: 98000 }));
    // saldo devedor 1000 - 980 = 20,00; adicional 50,00 -> 20,00 ao fundo e nada de ICMS
    assert.deepEqual(textoDe(r, 'E110'), [
      '|E110|1000,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|980,00|20,00|20,00|0,00|0,00|20,00|'
    ]);
    assert.deepEqual(textoDe(r, 'E116'), ['|E116|006|20,00|10022027|5005-9|||||012027|']);
    assert.deepEqual(
      r.avisos.map((a) => a.codigo),
      ['FECOEP_LIMITADO_AO_SALDO_DEVEDOR']
    );
  });

  it('com a tabela padrao da lib, valor a recolher bloqueia ate a tabela ter codigo e vencimento', () => {
    const r = gerarEfdIcmsIpi(entradaBase({ saidas: [VENDA_GRANDE] }));
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['E116_SEM_TABELA', 'E116_SEM_TABELA']);
    assert.match(r.bloqueantes[0].mensagem, /codigo de receita \(COD_REC\)/);
    assert.match(r.bloqueantes[0].mensagem, /vencimento do mes 2027-01/);
    assert.match(r.bloqueantes[1].mensagem, /codigo da obrigacao \(COD_OR\)/);
    // Mesmo recusando, o resumo traz a apuracao para conferencia.
    assert.equal(r.resumo.apuracao?.icmsARecolherCentavos, 95000);
    assert.equal(r.resumo.apuracao?.debitosEspeciaisCentavos, 5000);
  });
});
