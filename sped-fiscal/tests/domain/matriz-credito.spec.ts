import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  FatosDoItemDeEntrada,
  VERSAO_MATRIZ_CREDITO,
  decidirCreditoDeIcms,
  temSubstituicaoTributaria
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

  it('fica fora da matriz: importacao, industrializacao e CFOP desconhecido', () => {
    for (const cfopEntrada of ['3102', '3556', '1101', '2101', '1401', '1405', '1113', '2152']) {
      const d = decidirCreditoDeIcms(fatos({ cfopEntrada }));
      assert.equal(d.resultado, 'fora_da_matriz', cfopEntrada);
      assert.equal(d.tributacaoDoDeclarante, null);
    }
  });

  it('fica fora da matriz: revenda de item que nao e mercadoria para revenda', () => {
    const d = decidirCreditoDeIcms(fatos({ tipoItem: '07' }));
    assert.equal(d.resultado, 'fora_da_matriz');
  });

  it('CFOP de ST sem ST no XML: a nota se contradiz, entao nao credita e avisa', () => {
    for (const cfopEntrada of ['1403', '2403']) {
      const d = decidirCreditoDeIcms(fatos({ cfopEntrada }));
      assert.equal(d.resultado, 'nao_credita');
      assert.equal(d.linha, 'ST_SEM_IMPOSTO_RETIDO_NO_XML');
      assert.equal(d.avisar, true);
      assert.equal(d.tributacaoDoDeclarante, '90');
      const outroTipo = decidirCreditoDeIcms(fatos({ cfopEntrada, tipoItem: '07' }));
      assert.equal(outroTipo.resultado, 'fora_da_matriz');
    }
  });

  it('uso e consumo: sem credito, qualquer que seja o tipo da ficha', () => {
    for (const cfopEntrada of ['1556', '2556', '1407', '2407']) {
      for (const tipoItem of ['00', '07']) {
        for (const cst of ['00', '20']) {
          const d = decidirCreditoDeIcms(fatos({ cfopEntrada, tipoItem, cst }));
          assert.equal(d.resultado, 'nao_credita', cfopEntrada);
          assert.equal(d.linha, 'USO_E_CONSUMO');
          assert.equal(d.avisar, true);
          // Guia 3.2.4, C170 campo 10, exemplo 1.
          assert.equal(d.tributacaoDoDeclarante, '90');
        }
      }
    }
  });

  it('bem do ativo: sem credito no arquivo e aviso do CIAP ao contador', () => {
    for (const cfopEntrada of ['1551', '2551', '1406', '2406']) {
      const d = decidirCreditoDeIcms(fatos({ cfopEntrada, tipoItem: '08' }));
      assert.equal(d.resultado, 'nao_credita', cfopEntrada);
      assert.equal(d.linha, 'ATIVO_IMOBILIZADO');
      assert.equal(d.avisar, true);
      assert.match(d.motivo, /CIAP/);
      assert.equal(d.tributacaoDoDeclarante, '90');
    }
  });

  it('uso e ativo: CST do declarante quando o fornecedor nao tributou, e do Simples ou reteve ST', () => {
    for (const cfopEntrada of ['1556', '2551']) {
      for (const cst of ['40', '41', '50', '51', '90']) {
        const d = decidirCreditoDeIcms(fatos({ cfopEntrada, cst, vICMSCentavos: 0 }));
        assert.equal(d.tributacaoDoDeclarante, cst);
      }
      const simples = decidirCreditoDeIcms(fatos({ cfopEntrada, cst: null, csosn: '102' }));
      assert.equal(simples.tributacaoDoDeclarante, '90');
    }
    for (const cfopEntrada of ['1407', '2406', '1556', '1551']) {
      const d = decidirCreditoDeIcms(fatos({ cfopEntrada, cst: '10', vSTCentavos: 300 }));
      assert.equal(d.resultado, 'nao_credita');
      assert.equal(d.tributacaoDoDeclarante, '60');
    }
    const semCst = decidirCreditoDeIcms(fatos({ cfopEntrada: '1556', cst: null, csosn: null }));
    assert.equal(semCst.resultado, 'fora_da_matriz');
    const cst61 = decidirCreditoDeIcms(fatos({ cfopEntrada: '1556', cst: '61' }));
    assert.equal(cst61.resultado, 'fora_da_matriz');
  });

  it('bonificacao com ST: sem credito, CST 60', () => {
    for (const cfopEntrada of ['1910', '2910']) {
      const d = decidirCreditoDeIcms(fatos({ cfopEntrada, cst: '10', vSTCentavos: 100 }));
      assert.equal(d.resultado, 'nao_credita');
      assert.equal(d.linha, 'BONIFICACAO_OU_OUTRAS_ENTRADAS');
      assert.equal(d.tributacaoDoDeclarante, '60');
      assert.equal(d.avisar, true);
    }
  });

  it('temSubstituicaoTributaria: CST, CSOSN ou imposto retido (com FCP-ST)', () => {
    const base = { cst: '00', csosn: null, vSTCentavos: 0 };
    assert.equal(temSubstituicaoTributaria(base), false);
    for (const cst of ['10', '30', '60', '70']) {
      assert.equal(temSubstituicaoTributaria({ ...base, cst }), true, cst);
    }
    for (const csosn of ['201', '202', '203', '500']) {
      assert.equal(temSubstituicaoTributaria({ ...base, cst: null, csosn }), true, csosn);
    }
    assert.equal(temSubstituicaoTributaria({ ...base, vSTCentavos: 1 }), true);
  });

  it('fica fora da matriz: CST desconhecido ou ausente', () => {
    assert.equal(decidirCreditoDeIcms(fatos({ cst: '61' })).resultado, 'fora_da_matriz');
    assert.equal(
      decidirCreditoDeIcms(fatos({ cst: null, csosn: null })).resultado,
      'fora_da_matriz'
    );
  });

  it('fica fora da matriz: ST em operacao que nao e compra para revenda', () => {
    for (const cfopEntrada of ['1202', '1949']) {
      const d = decidirCreditoDeIcms(fatos({ cfopEntrada, cst: '10', vSTCentavos: 100 }));
      assert.equal(d.resultado, 'fora_da_matriz', cfopEntrada);
    }
  });
});
