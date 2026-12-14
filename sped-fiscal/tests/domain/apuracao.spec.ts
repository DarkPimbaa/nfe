import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fecharApuracao, saldoDevedorAntesDasDeducoes } from '@sped/domain/apuracao-icms';
import { calcularFecoep } from '@sped/domain/fecoep';

describe('apuracao do ICMS (E110)', () => {
  it('saldo devedor: debitos maiores que creditos e saldo anterior', () => {
    const a = fecharApuracao({
      totalDebitosCentavos: 100000,
      totalCreditosCentavos: 60000,
      saldoCredorAnteriorCentavos: 5000,
      ajustes: []
    });
    assert.equal(a.saldoDevedorApuradoCentavos, 35000);
    assert.equal(a.icmsARecolherCentavos, 35000);
    assert.equal(a.saldoCredorATransportarCentavos, 0);
    assert.equal(a.debitosEspeciaisCentavos, 0);
  });

  it('saldo credor: campo 11 zerado e valor absoluto a transportar', () => {
    const a = fecharApuracao({
      totalDebitosCentavos: 10000,
      totalCreditosCentavos: 60000,
      saldoCredorAnteriorCentavos: 5000,
      ajustes: []
    });
    assert.equal(a.saldoDevedorApuradoCentavos, 0);
    assert.equal(a.icmsARecolherCentavos, 0);
    assert.equal(a.saldoCredorATransportarCentavos, 55000);
  });

  it('classifica os ajustes pelo quarto caractere do codigo', () => {
    const a = fecharApuracao({
      totalDebitosCentavos: 100000,
      totalCreditosCentavos: 60000,
      saldoCredorAnteriorCentavos: 0,
      ajustes: [
        { codigo: 'AL040001', valorCentavos: 3000 },
        { codigo: 'AL050001', valorCentavos: 3000 }
      ]
    });
    assert.equal(a.saldoDevedorApuradoCentavos, 40000);
    assert.equal(a.totalDeducoesCentavos, 3000);
    assert.equal(a.icmsARecolherCentavos, 37000);
    assert.equal(a.debitosEspeciaisCentavos, 3000);
    assert.equal(a.totalAjustesDebitoCentavos, 0);
    assert.equal(a.totalAjustesCreditoCentavos, 0);
  });

  it('saldo devedor antes das deducoes nunca e negativo', () => {
    const dados = { totalDebitosCentavos: 1, saldoCredorAnteriorCentavos: 0, ajustes: [] };
    assert.equal(saldoDevedorAntesDasDeducoes({ ...dados, totalCreditosCentavos: 5 }), 0);
    assert.equal(saldoDevedorAntesDasDeducoes({ ...dados, totalCreditosCentavos: 0 }), 1);
  });
});

describe('FECOEP (IN SEF/AL 6/2017, arts. 6o e 7o)', () => {
  it('adicional = FCP das saidas menos FCP das entradas creditadas', () => {
    const f = calcularFecoep({
      fcpSaidasCentavos: 5000,
      fcpEntradasCreditadasCentavos: 1000,
      saldoDevedorCentavos: 90000
    });
    assert.equal(f.adicionalCentavos, 4000);
    assert.equal(f.aRecolherCentavos, 4000);
  });

  it('recolhe o menor entre o adicional e o saldo devedor', () => {
    const f = calcularFecoep({
      fcpSaidasCentavos: 5000,
      fcpEntradasCreditadasCentavos: 0,
      saldoDevedorCentavos: 1200
    });
    assert.equal(f.aRecolherCentavos, 1200);
  });

  it('com saldo credor nao recolhe nada', () => {
    const f = calcularFecoep({
      fcpSaidasCentavos: 5000,
      fcpEntradasCreditadasCentavos: 0,
      saldoDevedorCentavos: 0
    });
    assert.equal(f.adicionalCentavos, 5000);
    assert.equal(f.aRecolherCentavos, 0);
  });

  it('adicional negativo ou zero nao recolhe nada', () => {
    const f = calcularFecoep({
      fcpSaidasCentavos: 1000,
      fcpEntradasCreditadasCentavos: 3000,
      saldoDevedorCentavos: 90000
    });
    assert.equal(f.adicionalCentavos, -2000);
    assert.equal(f.aRecolherCentavos, 0);
  });
});
