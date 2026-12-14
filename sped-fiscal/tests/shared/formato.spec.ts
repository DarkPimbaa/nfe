import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  codificarLatin1,
  dataValida,
  formatarData,
  formatarPeriodo,
  formatarTexto,
  montarLinha,
  restringirALatin1,
  semMascara,
  ultimoDiaDoMes
} from '@sped/shared/formato';

describe('formato do arquivo (NT 2026.001, itens 2.1.1 e 2.2)', () => {
  it('formata data como ddmmaaaa e periodo como mmaaaa', () => {
    assert.equal(formatarData('2027-01-31'), '31012027');
    assert.equal(formatarPeriodo('2027-01-31'), '012027');
    assert.throws(() => formatarData('2027-02-30'));
    assert.throws(() => formatarData('31/01/2027'));
  });

  it('valida data pelo calendario, sem relogio', () => {
    assert.equal(dataValida('2028-02-29'), true);
    assert.equal(dataValida('2027-02-29'), false);
    assert.equal(dataValida('2027-13-01'), false);
    assert.equal(ultimoDiaDoMes(2027, 2), 28);
    assert.equal(ultimoDiaDoMes(2027, 4), 30);
  });

  it('tira o delimitador e os caracteres de controle do conteudo', () => {
    assert.equal(formatarTexto('RUA A | LOTE 2\r\nFUNDOS\t'), 'RUA A LOTE 2 FUNDOS');
    assert.equal(formatarTexto(undefined), '');
    assert.equal(formatarTexto('ABCDEFGH', 5), 'ABCDE');
  });

  it('tira a mascara sem exigir so digitos (CNPJ alfanumerico)', () => {
    assert.equal(semMascara('11.222.333/0001-81'), '11222333000181');
    assert.equal(semMascara('12.abc.345/01de-35'), '12ABC34501DE35');
    assert.equal(semMascara('12.ABC.345/01DE-35').length, 14);
  });

  it('monta a linha com "|" no inicio e ao fim de cada campo', () => {
    assert.equal(montarLinha(['C190', '000', '', '0,00']), '|C190|000||0,00|');
  });

  it('codifica em ISO 8859-1: um byte por caractere', () => {
    const { bytes, substituidos } = codificarLatin1('AÇÃO é');
    assert.deepEqual([...bytes], [0x41, 0xc7, 0xc3, 0x4f, 0x20, 0xe9]);
    assert.equal(substituidos, 0);
  });

  it('troca por "?" o que nao existe no ISO 8859-1 e conta', () => {
    const { bytes, substituidos } = codificarLatin1('A–B€');
    assert.deepEqual([...bytes], [0x41, 0x3f, 0x42, 0x3f]);
    assert.equal(substituidos, 2);
    assert.equal(restringirALatin1('A–B€'), 'A?B?');
  });
});
