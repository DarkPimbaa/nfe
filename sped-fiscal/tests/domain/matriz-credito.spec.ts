import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  FatosDoItemDeEntrada,
  VERSAO_MATRIZ_CREDITO,
  decidirCreditoDeIcms
} from '@sped/domain/matriz-credito';

function fatos(extra: Partial<FatosDoItemDeEntrada>): FatosDoItemDeEntrada {
  return {
    cfopEntrada: '1102',
    tipoItem: '00',
    cst: '00',
    csosn: null,
    vICMSCentavos: 1900,
    vSTCentavos: 0,
    ...extra
  };
}

describe('matriz de credito do ICMS das entradas', () => {
  it('devolve a versao em toda decisao', () => {
    assert.match(VERSAO_MATRIZ_CREDITO, /^\d{4}\.\d{2}\.\d{2}-\d+$/);
    assert.equal(decidirCreditoDeIcms(fatos({})).versao, VERSAO_MATRIZ_CREDITO);
    assert.equal(
      decidirCreditoDeIcms(fatos({ cfopEntrada: '1556' })).versao,
      VERSAO_MATRIZ_CREDITO
    );
  });

  it('credita revenda (1.102/2.102, tipo 00) com CST 00 ou 20 e ICMS destacado', () => {
    for (const cfopEntrada of ['1102', '2102']) {
      for (const cst of ['00', '20']) {
        const d = decidirCreditoDeIcms(fatos({ cfopEntrada, cst }));
        assert.equal(d.resultado, 'credita');
        assert.equal(d.linha, 'REVENDA_TRIBUTADA');
        assert.equal(d.tributacaoDoDeclarante, cst);
        assert.equal(d.avisar, false);
      }
    }
  });

  it('nao credita CST 00 sem ICMS destacado (credito e o do XML, nunca recalculado)', () => {
    const d = decidirCreditoDeIcms(fatos({ vICMSCentavos: 0 }));
    assert.equal(d.resultado, 'nao_credita');
    assert.equal(d.linha, 'REVENDA_SEM_ICMS_DESTACADO');
  });

  it('nao credita, com aviso, CST 40, 41, 50, 51 e 90', () => {
    for (const cst of ['40', '41', '50', '51', '90']) {
      const d = decidirCreditoDeIcms(fatos({ cst, vICMSCentavos: 0 }));
      assert.equal(d.resultado, 'nao_credita');
      assert.equal(d.linha, 'REVENDA_SEM_TRIBUTACAO');
      assert.equal(d.avisar, true);
      assert.equal(d.tributacaoDoDeclarante, cst);
    }
  });

  it('nao credita, com aviso, bonificacao e outras entradas', () => {
    for (const cfopEntrada of ['1910', '2910', '1949', '2949']) {
      const d = decidirCreditoDeIcms(fatos({ cfopEntrada }));
      assert.equal(d.resultado, 'nao_credita');
      assert.equal(d.linha, 'BONIFICACAO_OU_OUTRAS_ENTRADAS');
      assert.equal(d.avisar, true);
    }
  });

  it('nao credita, com aviso, devolucao de venda', () => {
    for (const cfopEntrada of ['1202', '2202']) {
      const d = decidirCreditoDeIcms(fatos({ cfopEntrada }));
      assert.equal(d.resultado, 'nao_credita');
      assert.equal(d.linha, 'DEVOLUCAO_DE_VENDA');
      assert.equal(d.avisar, true);
    }
  });

  it('nao credita, com aviso, fornecedor do Simples (CSOSN)', () => {
    const d = decidirCreditoDeIcms(fatos({ cst: null, csosn: '101', vICMSCentavos: 0 }));
    assert.equal(d.resultado, 'nao_credita');
    assert.equal(d.linha, 'FORNECEDOR_DO_SIMPLES');
    assert.equal(d.avisar, true);
    assert.equal(d.tributacaoDoDeclarante, '90');
  });

  it('ST com a loja como substituida: sem credito e CST 60 sob o enfoque do declarante', () => {
    const casos: Array<Partial<FatosDoItemDeEntrada>> = [
      { cfopEntrada: '1403', cst: '10', vSTCentavos: 3000 },
      { cfopEntrada: '2403', cst: '70', vSTCentavos: 3000 },
      { cfopEntrada: '1403', cst: '60', vICMSCentavos: 0 },
      { cfopEntrada: '2403', cst: null, csosn: '202', vSTCentavos: 500 },
      { cfopEntrada: '1102', cst: '10', vSTCentavos: 3000 }
    ];
    for (const caso of casos) {
      const d = decidirCreditoDeIcms(fatos(caso));
      assert.equal(d.resultado, 'nao_credita');
      assert.equal(d.linha, 'ST_LOJA_SUBSTITUIDA');
      assert.equal(d.tributacaoDoDeclarante, '60');
    }
  });

  it('fica fora da matriz: importacao, uso/consumo, ativo e CFOP desconhecido', () => {
    for (const cfopEntrada of ['3102', '1556', '2556', '1551', '2551', '1101', '2152']) {
      const d = decidirCreditoDeIcms(fatos({ cfopEntrada }));
      assert.equal(d.resultado, 'fora_da_matriz', cfopEntrada);
      assert.equal(d.tributacaoDoDeclarante, null);
    }
  });

  it('fica fora da matriz: revenda de item que nao e mercadoria para revenda', () => {
    const d = decidirCreditoDeIcms(fatos({ tipoItem: '07' }));
    assert.equal(d.resultado, 'fora_da_matriz');
  });

  it('fica fora da matriz: CFOP de ST sem ST no XML e CST desconhecido', () => {
    assert.equal(decidirCreditoDeIcms(fatos({ cfopEntrada: '1403' })).resultado, 'fora_da_matriz');
    assert.equal(decidirCreditoDeIcms(fatos({ cst: '61' })).resultado, 'fora_da_matriz');
    assert.equal(
      decidirCreditoDeIcms(fatos({ cst: null, csosn: null })).resultado,
      'fora_da_matriz'
    );
  });

  it('fica fora da matriz: ST em operacao que nao e compra para revenda', () => {
    const d = decidirCreditoDeIcms(fatos({ cfopEntrada: '1910', cst: '10', vSTCentavos: 100 }));
    assert.equal(d.resultado, 'fora_da_matriz');
  });
});
