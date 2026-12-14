import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  campoParaCentavos,
  centavosOuZero,
  decimalParaCentavos,
  decimalPositivo,
  formatarCentavos,
  formatarDecimal,
  somarDecimais
} from '@sped/shared/decimal';
import { SpedFiscalError } from '@sped/shared/errors/SpedFiscalError';

describe('decimal (aritmetica sobre texto)', () => {
  it('converte texto do XML em centavos sem ponto flutuante', () => {
    assert.equal(decimalParaCentavos('1234.56'), 123456);
    assert.equal(decimalParaCentavos('0.1'), 10);
    assert.equal(decimalParaCentavos('19'), 1900);
    // 0.1 + 0.2 em ponto flutuante nao da 0.3; aqui a soma e de inteiros.
    assert.equal(decimalParaCentavos('0.10') + decimalParaCentavos('0.20'), 30);
    assert.equal(decimalParaCentavos('1.1000'), 110);
  });

  it('recusa valor com mais de 2 casas significativas ou que nao e decimal', () => {
    assert.throws(() => decimalParaCentavos('1.005'), SpedFiscalError);
    assert.throws(() => decimalParaCentavos('1,00'), SpedFiscalError);
    assert.throws(() => decimalParaCentavos('-1.00'), SpedFiscalError);
    assert.throws(() => decimalParaCentavos('abc'), SpedFiscalError);
  });

  it('trata ausente como zero', () => {
    assert.equal(centavosOuZero(null), 0);
    assert.equal(centavosOuZero(undefined), 0);
    assert.equal(centavosOuZero(''), 0);
    assert.equal(centavosOuZero('2.50'), 250);
  });

  it('formata com virgula decimal e sem separador de milhar', () => {
    assert.equal(formatarCentavos(0), '0,00');
    assert.equal(formatarCentavos(5), '0,05');
    assert.equal(formatarCentavos(123456789), '1234567,89');
    assert.throws(() => formatarCentavos(-1), SpedFiscalError);
    assert.throws(() => formatarCentavos(1.5), SpedFiscalError);
  });

  it('formata decimal com casas fixas e devolve null quando nao cabe', () => {
    assert.equal(formatarDecimal('12', 5), '12,00000');
    assert.equal(formatarDecimal('12.5', 3), '12,500');
    assert.equal(formatarDecimal('0.123456', 6), '0,123456');
    assert.equal(formatarDecimal('0.1234567', 6), null);
    assert.equal(formatarDecimal('1.2500', 2), '1,25');
  });

  it('soma aliquotas em texto', () => {
    assert.equal(somarDecimais('19.00', '1.00', 2), '20,00');
    assert.equal(somarDecimais('29', '2', 2), '31,00');
    assert.equal(somarDecimais('12.5', '0', 2), '12,50');
    assert.equal(somarDecimais('12.555', '0', 2), null);
    assert.equal(somarDecimais('0.005', '0.005', 2), '0,01');
  });

  it('le campo do leiaute de volta em centavos', () => {
    assert.equal(campoParaCentavos('1234,56'), 123456);
    assert.equal(campoParaCentavos(''), 0);
  });

  it('reconhece decimal positivo', () => {
    assert.equal(decimalPositivo('0.000001'), true);
    assert.equal(decimalPositivo('0.00'), false);
    assert.equal(decimalPositivo(null), false);
  });
});
