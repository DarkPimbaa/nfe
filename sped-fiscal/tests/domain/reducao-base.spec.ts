import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentesDaBase, calcularReducaoDeBase } from '@sped/index';

function item(extra: Partial<ComponentesDaBase>): ComponentesDaBase {
  return {
    cst: '20',
    vProdCentavos: 10000,
    vFreteCentavos: 0,
    vSegCentavos: 0,
    vOutroCentavos: 0,
    vDescCentavos: 0,
    vIPICentavos: 0,
    vBCCentavos: 9000,
    pRedBC: '10.00',
    ...extra
  };
}

describe('VL_RED_BC por item (base cheia - vBC, conferida pelo pRedBC)', () => {
  it('CST 20 simples: 100,00 com 10% de reducao e base de 90,00', () => {
    assert.deepEqual(calcularReducaoDeBase(item({})), {
      resultado: 'calculada',
      valorCentavos: 1000,
      baseCheiaCentavos: 10000,
      ipiNaBase: false
    });
  });

  it('CST 20 com frete, seguro, outras despesas e desconto na base cheia', () => {
    // 200,00 + 20,00 + 5,00 + 3,00 - 10,00 = 218,00; x (1 - 41,67%) = 127,1594
    const r = calcularReducaoDeBase(
      item({
        vProdCentavos: 20000,
        vFreteCentavos: 2000,
        vSegCentavos: 500,
        vOutroCentavos: 300,
        vDescCentavos: 1000,
        vBCCentavos: 12716,
        pRedBC: '41.6700'
      })
    );
    assert.deepEqual(r, {
      resultado: 'calculada',
      valorCentavos: 9084,
      baseCheiaCentavos: 21800,
      ipiNaBase: false
    });
  });

  it('CST 70 com ST: so entra a reducao da base propria (pRedBC)', () => {
    // A base e o imposto da ST nem chegam a funcao: pRedBCST nao entra.
    const r = calcularReducaoDeBase(item({ cst: '70', vProdCentavos: 20000, vBCCentavos: 18000 }));
    assert.deepEqual(r, {
      resultado: 'calculada',
      valorCentavos: 2000,
      baseCheiaCentavos: 20000,
      ipiNaBase: false
    });
  });

  it('entrada com IPI fora da base do ICMS', () => {
    const r = calcularReducaoDeBase(
      item({ vProdCentavos: 100000, vIPICentavos: 5000, vBCCentavos: 80000, pRedBC: '20.00' })
    );
    assert.deepEqual(r, {
      resultado: 'calculada',
      valorCentavos: 20000,
      baseCheiaCentavos: 100000,
      ipiNaBase: false
    });
  });

  it('entrada com IPI dentro da base: so fecha com o IPI, entao usa essa base', () => {
    const r = calcularReducaoDeBase(
      item({ vProdCentavos: 100000, vIPICentavos: 5000, vBCCentavos: 84000, pRedBC: '20.00' })
    );
    assert.deepEqual(r, {
      resultado: 'calculada',
      valorCentavos: 21000,
      baseCheiaCentavos: 105000,
      ipiNaBase: true
    });
  });

  it('pRedBC de 100%: a base cheia inteira e valor nao tributado', () => {
    const r = calcularReducaoDeBase(item({ vBCCentavos: 0, pRedBC: '100.00' }));
    assert.equal(r.resultado, 'calculada');
    assert.equal(r.resultado === 'calculada' && r.valorCentavos, 10000);
  });

  it('item inconsistente: base reduzida x % de reducao nao fecha, sem chute', () => {
    const r = calcularReducaoDeBase(item({ vBCCentavos: 8000 }));
    assert.equal(r.resultado, 'inconsistente');
    assert.match(r.resultado === 'inconsistente' ? r.motivo : '', /10000 centavos.*8000 centavos/);

    const comIpi = calcularReducaoDeBase(item({ vBCCentavos: 8000, vIPICentavos: 500 }));
    assert.equal(comIpi.resultado, 'inconsistente');
    assert.match(comIpi.resultado === 'inconsistente' ? comIpi.motivo : '', /ou 10500 com o IPI/);
  });

  it('tolerancia de R$ 0,01 na conferencia, nem um centavo a mais', () => {
    // 10,01 x (1 - 33,33%) = 6,673667: aceita 6,67 e 6,68 (diferenca <= 0,01), recusa 6,69.
    const base = { vProdCentavos: 1001, pRedBC: '33.33' };
    assert.equal(calcularReducaoDeBase(item({ ...base, vBCCentavos: 667 })).resultado, 'calculada');
    assert.equal(calcularReducaoDeBase(item({ ...base, vBCCentavos: 668 })).resultado, 'calculada');
    assert.equal(
      calcularReducaoDeBase(item({ ...base, vBCCentavos: 669 })).resultado,
      'inconsistente'
    );
    assert.equal(
      calcularReducaoDeBase(item({ ...base, vBCCentavos: 666 })).resultado,
      'inconsistente'
    );
  });

  it('arredondamento por item: a soma dos itens difere da conta feita no agregado', () => {
    const um = calcularReducaoDeBase(
      item({ vProdCentavos: 1001, vBCCentavos: 667, pRedBC: '33.33' })
    );
    assert.equal(um.resultado === 'calculada' && um.valorCentavos, 334);
    // Dois itens iguais somam 6,68; 20,02 x 33,33% no agregado daria 6,67.
    assert.equal(2 * 334, 668);
    assert.equal(Math.round(2002 * 0.3333), 667);
  });

  it('CST 20 ou 70 sem pRedBC, ou com pRedBC invalido, e inconsistente', () => {
    assert.equal(calcularReducaoDeBase(item({ pRedBC: null })).resultado, 'inconsistente');
    assert.equal(calcularReducaoDeBase(item({ pRedBC: 'abc' })).resultado, 'inconsistente');
    assert.equal(calcularReducaoDeBase(item({ pRedBC: '100.01' })).resultado, 'inconsistente');
    assert.equal(
      calcularReducaoDeBase(item({ cst: '70', pRedBC: null })).resultado,
      'inconsistente'
    );
  });

  it('pRedBC zerado com base cheia: valor zero (a linha do C190 e que recusa)', () => {
    const r = calcularReducaoDeBase(item({ vBCCentavos: 10000, pRedBC: '0.00' }));
    assert.equal(r.resultado === 'calculada' && r.valorCentavos, 0);
  });

  it('vBC maior que a base cheia nunca vira reducao negativa', () => {
    const r = calcularReducaoDeBase(item({ vBCCentavos: 10001, pRedBC: '0.00' }));
    assert.equal(r.resultado, 'inconsistente');
  });

  it('CST 90: mesma formula com pRedBC; sem pRedBC, zero', () => {
    const com = calcularReducaoDeBase(item({ cst: '90', vBCCentavos: 5000, pRedBC: '50.00' }));
    assert.equal(com.resultado === 'calculada' && com.valorCentavos, 5000);
    const naoFecha = calcularReducaoDeBase(item({ cst: '90', vBCCentavos: 4000, pRedBC: '50.00' }));
    assert.equal(naoFecha.resultado, 'inconsistente');
    for (const pRedBC of [null, '', '0.00']) {
      assert.deepEqual(calcularReducaoDeBase(item({ cst: '90', vBCCentavos: 0, pRedBC })), {
        resultado: 'nao_se_aplica',
        valorCentavos: 0
      });
    }
  });

  it('CST 51 com pRedBC nao tem regra decidida; sem pRedBC, zero', () => {
    const r = calcularReducaoDeBase(item({ cst: '51' }));
    assert.equal(r.resultado, 'sem_regra');
    assert.equal(
      calcularReducaoDeBase(item({ cst: '51', pRedBC: null })).resultado,
      'nao_se_aplica'
    );
  });

  it('demais CST nao tem reducao, mesmo com pRedBC no XML', () => {
    for (const cst of ['00', '10', '40', '41', '60']) {
      assert.deepEqual(calcularReducaoDeBase(item({ cst })), {
        resultado: 'nao_se_aplica',
        valorCentavos: 0
      });
    }
  });
});
