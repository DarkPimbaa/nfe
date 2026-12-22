import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EntradaEfdProps } from '@sped/index';
import {
  COMPRA_COM_ST,
  COMPRA_TRIBUTADA,
  TRIBUTADO,
  compra,
  cupom,
  venda
} from '../helpers/cenarios';
import { codigos, entradaBase, ficha, gerar, textoDe } from '../helpers/entrada';
import { FORNECEDOR_AL, FORNECEDOR_PE, LOJA } from '../helpers/xml';

const LOJA_SN = { ...LOJA, crt: '1' };
const SN = { emit: LOJA_SN };
const P1 = ficha('P1', { fatoresConversao: [{ unidade: 'CX', fator: '12' }] });
const V102 = { cfop: '5102', vProd: 10000, csosn: '102' };

function doSimples(extra: Partial<EntradaEfdProps> = {}): EntradaEfdProps {
  const base = entradaBase(extra);
  return { ...base, emitente: { ...base.emitente, crt: '1', entregaEfdContribuicoes: false } };
}

function linhas(r: ReturnType<typeof gerar>, reg: string): string[] {
  assert.deepEqual(codigos(r), []);
  return textoDe(r, reg);
}

describe('loja do Simples Nacional (CRT 1)', () => {
  it('mes sem movimento: bloco E com E100 e E110 zerados', () => {
    const r = gerar(doSimples());
    assert.deepEqual(linhas(r, 'E001'), ['|E001|0|']);
    assert.deepEqual(textoDe(r, 'E100'), ['|E100|01012027|31012027|']);
    assert.deepEqual(textoDe(r, 'E110'), [`|E110|${'0,00|'.repeat(14)}`]);
    assert.deepEqual(textoDe(r, 'E116'), []);
  });

  it('venda: C190 leva o CSOSN puro, com 3 posicoes, sem base nem imposto', () => {
    const r = gerar(
      doSimples({
        saidas: [
          cupom(1, [V102, { ...V102, vProd: 500, vOutro: 100, vDesc: 50 }], SN),
          cupom(2, [{ cfop: '5405', vProd: 5000, csosn: '500', vFCPSTRet: 50 }], SN),
          venda(3, [{ cfop: '5102', vProd: 700, csosn: '101' }], SN),
          cupom(4, [V102], SN, 'cancelada')
        ]
      })
    );
    assert.deepEqual(linhas(r, 'C190'), [
      '|C190|102|5102|0,00|105,50|0,00|0,00|0,00|0,00|0,00|0,00||',
      '|C190|500|5405|0,00|50,00|0,00|0,00|0,00|0,00|0,00|0,00||',
      '|C190|101|5102|0,00|7,00|0,00|0,00|0,00|0,00|0,00|0,00||'
    ]);
    assert.deepEqual(textoDe(r, 'C191'), ['|C191|||0,50|']);
    assert.equal(textoDe(r, 'C100').filter((l) => l.split('|')[6] === '02').length, 1);
  });

  it('compra: nunca credita, soma ST e IPI ao item e nao avisa credito perdido', () => {
    const r = gerar(
      doSimples({
        itens: [P1, ficha('P2')],
        entradas: [
          compra(10, [{ ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' }]),
          compra(11, [{ ...COMPRA_COM_ST, codigoItem: 'P2', cfopEntrada: '2403' }], FORNECEDOR_PE),
          // CFOP que a matriz do regime normal nao conhece: no Simples nao muda nada.
          compra(12, [{ ...TRIBUTADO, codigoItem: 'P2', cfopEntrada: '1101', tipoItem: '00' }]),
          // Reducao de base da nota do fornecedor nao vai para o arquivo.
          compra(13, [
            { ...TRIBUTADO, cst: '20', pRedBC: '33.33', codigoItem: 'P2', cfopEntrada: '1102' }
          ])
        ]
      })
    );
    assert.deepEqual(linhas(r, 'C190'), [
      '|C190|090|1102|0,00|1000,00|0,00|0,00|0,00|0,00|0,00|0,00||',
      '|C190|060|2403|0,00|237,00|0,00|0,00|0,00|0,00|0,00|0,00||',
      '|C190|090|1101|0,00|100,00|0,00|0,00|0,00|0,00|0,00|0,00||',
      '|C190|090|1102|0,00|100,00|0,00|0,00|0,00|0,00|0,00|0,00||'
    ]);
    assert.deepEqual(textoDe(r, 'E110'), [`|E110|${'0,00|'.repeat(14)}`]);
    assert.equal(
      r.avisos.some((a) => a.codigo === 'CREDITO_NAO_APROVEITADO'),
      false
    );
  });

  it('devolucao de venda, com e sem ST, entra zerada', () => {
    const extra = { ...SN, tpNF: '0', finNFe: '4' };
    const r = gerar(
      doSimples({
        saidas: [
          venda(20, [{ ...V102, cfop: '1202' }], extra),
          venda(21, [{ cfop: '1411', vProd: 5000, csosn: '500' }], extra)
        ]
      })
    );
    assert.deepEqual(linhas(r, 'C190'), [
      '|C190|090|1202|0,00|100,00|0,00|0,00|0,00|0,00|0,00|0,00||',
      '|C190|060|1411|0,00|50,00|0,00|0,00|0,00|0,00|0,00|0,00||'
    ]);
  });

  it('diferencial de aliquota: avisa sem falar de saldo credor', () => {
    const r = gerar(
      doSimples({
        itens: [ficha('P2', { tipoItem: '07' })],
        entradas: [
          compra(
            30,
            [{ ...TRIBUTADO, codigoItem: 'P2', cfopEntrada: '2556', tipoItem: '07' }],
            FORNECEDOR_PE
          )
        ]
      })
    );
    assert.deepEqual(codigos(r), []);
    const aviso = r.avisos.find((a) => a.codigo === 'DIFERENCIAL_DE_ALIQUOTA_NAO_CALCULADO');
    assert.match(aviso?.mensagem ?? '', /declare na DeSTDA ou lance no SPED .* nunca nos dois/);
    assert.doesNotMatch(aviso?.mensagem ?? '', /antes de transmitir/);
    assert.ok(aviso);
    assert.doesNotMatch(aviso.mensagem, /saldo credor/);
  });

  it('recusa nota de outro regime, CSOSN 900 e ST retida pela loja', () => {
    const casos: Array<[string[], EntradaEfdProps['saidas'][number]]> = [
      [['NOTA_DE_OUTRO_REGIME'], cupom(40, [TRIBUTADO])],
      [['NOTA_DE_OUTRO_REGIME'], cupom(41, [V102], { emit: { ...LOJA, crt: '4' } })],
      [['CSOSN_SEM_REGRA_NA_SAIDA'], cupom(42, [{ ...V102, csosn: '900' }], SN)],
      [['ST_RETIDA_NA_SAIDA'], venda(43, [{ ...V102, cfop: '5403', csosn: '202' }], SN)]
    ];
    for (const [esperado, saida] of casos) {
      const r = gerar(doSimples({ saidas: [saida] }));
      assert.equal(r.arquivo, null);
      assert.deepEqual(codigos(r), esperado);
    }
  });

  it('fornecedor do Simples entra com CST 90, nunca com CSOSN', () => {
    const r = gerar(
      doSimples({
        itens: [ficha('P2')],
        entradas: [
          compra(50, [{ ...V102, codigoItem: 'P2', cfopEntrada: '1102' }], {
            ...FORNECEDOR_AL,
            crt: '1'
          })
        ]
      })
    );
    assert.deepEqual(
      linhas(r, 'C170').map((l) => l.split('|')[10]),
      ['090']
    );
  });
});
