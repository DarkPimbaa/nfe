import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EntradaEfdProps } from '@sped/index';
import {
  DecisaoDeCredito,
  decidirCreditoDeIcms,
  decidirEntradaDoSimples
} from '@sped/domain/matriz-credito';
import { TRIBUTADO, compra, cupom, venda } from '../helpers/cenarios';
import { codigos, entradaBase, ficha, gerar, textoDe } from '../helpers/entrada';
import { ItemDeTeste, LOJA } from '../helpers/xml';

/** Botijao P13 a R$ 110,00: 13 kg x 1,47 = 19,11 de ICMS cobrado antes. */
const GAS: ItemDeTeste = {
  cfop: '5656',
  ncm: '27111910',
  vProd: 11000,
  cst: '61',
  mono: { q: '13.0000', adRem: '1.4700', v: 1911 }
};
const COMPRA_DE_GAS: ItemDeTeste = {
  ...GAS,
  cfop: '5655',
  qCom: '100.0000',
  vProd: 800000,
  mono: { q: '1300.0000', adRem: '1.4700', v: 191100 }
};
const BASE = { tipoItem: '00', cst: '61', csosn: null, vICMSCentavos: 0, vSTCentavos: 0 };

function doSimples(extra: Partial<EntradaEfdProps>): EntradaEfdProps {
  const base = entradaBase(extra);
  return { ...base, emitente: { ...base.emitente, crt: '1', entregaEfdContribuicoes: false } };
}

describe('gas de cozinha: ICMS monofasico cobrado anteriormente (CST 61)', () => {
  it('saida: C190 com valor da operacao e sem base, aliquota ou imposto', () => {
    const r = gerar(
      entradaBase({
        saidas: [cupom(1, [GAS]), venda(2, [{ ...GAS, cfop: '5655', vProd: 950000 }])]
      })
    );
    assert.deepEqual(codigos(r), []);
    assert.deepEqual(textoDe(r, 'C190'), [
      '|C190|061|5656|0,00|110,00|0,00|0,00|0,00|0,00|0,00|0,00||',
      '|C190|061|5655|0,00|9500,00|0,00|0,00|0,00|0,00|0,00|0,00||'
    ]);
    assert.deepEqual(textoDe(r, 'E110'), [`|E110|${'0,00|'.repeat(14)}`]);
  });

  it('saida mista: so o item tributado gera debito', () => {
    const r = gerar(entradaBase({ saidas: [cupom(1, [GAS, TRIBUTADO])] }));
    assert.deepEqual(codigos(r), []);
    assert.equal(textoDe(r, 'C190').length, 2);
    assert.equal(textoDe(r, 'E110')[0].split('|')[2], '20,00');
  });

  it('saida com CST 61 e ICMS proprio destacado se contradiz: bloqueia', () => {
    const r = gerar(
      entradaBase({ saidas: [cupom(1, [{ ...GAS, vBC: 11000, pICMS: '19.00', vICMS: 2090 }])] })
    );
    assert.ok(codigos(r).includes('MONOFASICO_COM_ICMS_DESTACADO'));
  });

  it('CST 02, 15 e 53 seguem sem regra na saida', () => {
    for (const cst of ['02', '15', '53']) {
      const r = gerar(entradaBase({ saidas: [venda(1, [{ ...GAS, cst }])] }));
      assert.ok(codigos(r).includes('CST_SEM_REGRA_NA_SAIDA'), cst);
    }
  });

  it('compra para revenda (1.652): zerada, CST 61, sem credito', () => {
    const r = gerar(
      entradaBase({
        itens: [ficha('GAS')],
        entradas: [compra(9, [{ ...COMPRA_DE_GAS, codigoItem: 'GAS', cfopEntrada: '1652' }])]
      })
    );
    assert.deepEqual(codigos(r), []);
    assert.deepEqual(textoDe(r, 'C190'), [
      '|C190|061|1652|0,00|8000,00|0,00|0,00|0,00|0,00|0,00|0,00||'
    ]);
  });

  it('loja do Simples: o item com CST 61 nao e nota de outro regime', () => {
    const SN = { emit: { ...LOJA, crt: '1' } };
    const r = gerar(doSimples({ saidas: [cupom(1, [GAS], SN)] }));
    assert.deepEqual(codigos(r), []);
    assert.deepEqual(textoDe(r, 'C190'), [
      '|C190|061|5656|0,00|110,00|0,00|0,00|0,00|0,00|0,00|0,00||'
    ]);
  });

  it('devolucao de venda de gas (1.662 e 1.661) entra zerada', () => {
    const itens = [
      { ...GAS, cfop: '1662' },
      { ...GAS, cfop: '1661' }
    ];
    const r = gerar(entradaBase({ saidas: [venda(5, itens, { tpNF: '0', finNFe: '4' })] }));
    assert.deepEqual(codigos(r), []);
    assert.deepEqual(
      textoDe(r, 'C190').map((l) => l.split('|').slice(2, 4)),
      [
        ['061', '1661'],
        ['061', '1662']
      ]
    );
  });

  it('matriz: revenda, uso, CFOP errado e tipo trocado', () => {
    const d = (cfopEntrada: string, extra = {}): DecisaoDeCredito =>
      decidirCreditoDeIcms({ ...BASE, cfopEntrada, ...extra });
    for (const x of [d('1652'), d('2652'), d('1653', { tipoItem: '07' }), d('1653')]) {
      assert.equal(x.linha, 'MONOFASICO_COBRADO_ANTES');
      assert.equal(x.resultado, 'nao_credita');
      assert.equal(x.avisar, false);
      assert.equal(x.tributacaoDoDeclarante, '61');
    }
    for (const x of [
      d('1102'),
      d('1403'),
      d('1652', { tipoItem: '07' }),
      d('1652', { cst: '02' }),
      d('1653', { cst: '15' })
    ]) {
      assert.equal(x.resultado, 'fora_da_matriz');
    }
    assert.match(d('1102').motivo, /1652/);
    assert.equal(d('1910').tributacaoDoDeclarante, '61');
    assert.equal(
      decidirEntradaDoSimples({ ...BASE, cfopEntrada: '1652' }).tributacaoDoDeclarante,
      '61'
    );
  });

  it('matriz: combustivel com CST que nao e o monofasico passa sem credito e avisa o contador', () => {
    const d = (cfopEntrada: string, extra: object): DecisaoDeCredito =>
      decidirCreditoDeIcms({ ...BASE, cfopEntrada, ...extra });
    for (const [x, cst] of [
      [d('1652', { cst: '60' }), '60'],
      [d('1652', { cst: '00', vICMSCentavos: 1000 }), '90'],
      [d('1652', { cst: null, csosn: '500' }), '60'],
      [d('1653', { cst: '60', tipoItem: '07' }), '60']
    ] as const) {
      assert.equal(x.resultado, 'nao_credita');
      assert.equal(x.avisar, true);
      assert.equal(x.tributacaoDoDeclarante, cst);
    }
  });

  it('matriz: vasilhame (1.920/1.921) nao trava o mes nem credita', () => {
    for (const cfopEntrada of ['1920', '2920', '1921', '2921']) {
      const x = decidirCreditoDeIcms({ ...BASE, cfopEntrada, cst: '41' });
      assert.equal(x.linha, 'VASILHAME');
      assert.equal(x.resultado, 'nao_credita');
      assert.equal(x.tributacaoDoDeclarante, '41');
    }
  });
});
