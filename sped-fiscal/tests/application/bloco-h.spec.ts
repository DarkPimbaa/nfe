import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { InventarioProps } from '@sped/index';
import { codigos, entradaBase, ficha, gerar, textoDe } from '../helpers/entrada';

const FICHAS = [ficha('P1'), ficha('P2', { unidadeEstoque: 'KG' })];

function inventario(conta: string | undefined): InventarioProps {
  return {
    data: '2026-12-31',
    itens: [
      {
        codigoItem: 'P1',
        unidade: 'UN',
        quantidade: '10',
        valorUnitario: '25',
        valorItemCentavos: 25000,
        contaContabil: '1.1.03.001'
      },
      {
        codigoItem: 'P2',
        unidade: 'KG',
        quantidade: '2.5',
        valorUnitario: '40.123456',
        valorItemCentavos: 10031,
        contaContabil: conta
      }
    ]
  };
}

describe('Bloco H', () => {
  it('sem inventario na entrada: bloco sem dados', () => {
    const r = gerar(entradaBase());
    assert.deepEqual(textoDe(r, 'H001'), ['|H001|1|']);
    assert.deepEqual(textoDe(r, 'H990'), ['|H990|2|']);
  });

  it('inventario com conta contabil: H005 motivo 01 e H010 com propriedade 0', () => {
    const r = gerar(entradaBase({ inventario: inventario('1.1.03.002'), itens: FICHAS }));
    assert.deepEqual(textoDe(r, 'H001'), ['|H001|0|']);
    assert.deepEqual(textoDe(r, 'H005'), ['|H005|31122026|350,31|01|']);
    assert.deepEqual(textoDe(r, 'H010'), [
      '|H010|P1|UN|10,000|25,000000|250,00|0|||1.1.03.001||',
      '|H010|P2|KG|2,500|40,123456|100,31|0|||1.1.03.002||'
    ]);
    assert.deepEqual(textoDe(r, 'H990'), ['|H990|5|']);
    // Os itens do inventario entram no 0200 e as unidades no 0190; nao ha 0500.
    assert.equal(textoDe(r, '0200').length, 2);
    assert.deepEqual(textoDe(r, '0190'), ['|0190|KG|Quilograma|', '|0190|UN|Unidade|']);
    assert.equal(textoDe(r, '0500').length, 0);
  });

  it('inventario sem conta contabil bloqueia no perfil A', () => {
    const r = gerar(entradaBase({ inventario: inventario(undefined), itens: FICHAS }));
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['CONTA_CONTABIL_AUSENTE']);
    assert.match(r.bloqueantes[0].mensagem, /P2/);
  });

  it('inventario zerado: H005 com zero e sem H010', () => {
    const r = gerar(entradaBase({ inventario: { data: '2026-12-31', itens: [] } }));
    assert.deepEqual(textoDe(r, 'H005'), ['|H005|31122026|0,00|01|']);
    assert.equal(textoDe(r, 'H010').length, 0);
  });

  it('bloqueia item sem ficha, unidade diferente da de estoque e casas alem do leiaute', () => {
    const base = inventario('1.1.03.002');
    const semFicha = gerar(entradaBase({ inventario: base, itens: [FICHAS[0]] }));
    assert.deepEqual(codigos(semFicha), ['ITEM_SEM_FICHA']);

    const outraUnidade = gerar(
      entradaBase({ inventario: base, itens: [FICHAS[0], ficha('P2', { unidadeEstoque: 'UN' })] })
    );
    assert.deepEqual(codigos(outraUnidade), ['UNIDADE_DO_INVENTARIO_DIFERENTE']);

    const casas = gerar(
      entradaBase({
        inventario: { ...base, itens: [{ ...base.itens[0], quantidade: '1.2345' }] },
        itens: FICHAS
      })
    );
    assert.deepEqual(codigos(casas), ['VALOR_NAO_CABE_NO_CAMPO']);
  });

  it('inventario apresentado depois do segundo mes subsequente bloqueia', () => {
    const r = gerar(
      entradaBase({
        inventario: { ...inventario('1.1.03.002'), data: '2026-10-31' },
        itens: FICHAS
      })
    );
    assert.deepEqual(codigos(r), ['INVENTARIO_FORA_DO_PRAZO']);
  });
});
