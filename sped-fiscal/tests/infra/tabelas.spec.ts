import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AJUSTES_DE_AL,
  DADOS_PADRAO_DAS_TABELAS,
  LinhaComVigencia,
  MEIOS_DE_PAGAMENTO_ELETRONICOS,
  OBRIGACOES_DE_AL,
  TabelasFiscaisPadrao,
  UNIDADES_DE_MEDIDA,
  VENCIMENTOS_DE_AL,
  VERSOES_DO_LEIAUTE
} from '@sped/index';

describe('tabelas da lib', () => {
  it('toda linha tem vigencia e fonte citada', () => {
    const linhas: LinhaComVigencia[] = [
      ...VERSOES_DO_LEIAUTE,
      ...AJUSTES_DE_AL,
      ...OBRIGACOES_DE_AL,
      ...MEIOS_DE_PAGAMENTO_ELETRONICOS,
      ...UNIDADES_DE_MEDIDA
    ];
    assert.ok(linhas.length > 0);
    for (const linha of linhas) {
      assert.match(linha.vigenciaInicio, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(linha.vigenciaFim === null || /^\d{4}-\d{2}-\d{2}$/.test(linha.vigenciaFim));
      assert.ok(linha.fonte.length > 20, 'fonte citada');
    }
    for (const vencimento of VENCIMENTOS_DE_AL) assert.ok(vencimento.fonte.length > 20);
  });

  it('leiaute 021 vale de 01/01/2027 a 31/12/2027 e nada alem disso', () => {
    const tabelas = new TabelasFiscaisPadrao();
    assert.equal(tabelas.versaoDoLeiaute('2027-01-31')?.codigo, '021');
    assert.equal(tabelas.versaoDoLeiaute('2027-12-31')?.codigo, '021');
    assert.equal(tabelas.versaoDoLeiaute('2026-12-31'), null);
    assert.equal(tabelas.versaoDoLeiaute('2028-01-31'), null);
  });

  it('so Alagoas tem tabelas proprias', () => {
    const tabelas = new TabelasFiscaisPadrao();
    assert.equal(tabelas.ufSuportada('AL'), true);
    assert.equal(tabelas.ufSuportada('MT'), false);
  });

  it('ajustes do FECOEP: AL040001 (deducao) e AL050001 (debito especial)', () => {
    const tabelas = new TabelasFiscaisPadrao();
    assert.equal(tabelas.ajusteDaUf('AL', 'FECOEP_DEDUCAO', '2027-01-31')?.codigo, 'AL040001');
    assert.equal(
      tabelas.ajusteDaUf('AL', 'FECOEP_DEBITO_ESPECIAL', '2027-01-31')?.codigo,
      'AL050001'
    );
    assert.equal(tabelas.ajusteDaUf('AL', 'FECOEP_DEDUCAO', '2021-12-31'), null);
    for (const ajuste of AJUSTES_DE_AL) assert.doesNotMatch(ajuste.codigo, /9999$/);
  });

  it('o que nao tem fonte confirmada fica null, nunca com codigo generico', () => {
    const tabelas = new TabelasFiscaisPadrao();
    const icms = tabelas.obrigacaoDaUf('AL', 'ICMS_NORMAL', '2027-01-31');
    assert.equal(icms?.codigoObrigacao, '000');
    assert.equal(icms?.codigoReceita, null);
    assert.ok(icms?.pendencia);
    const fecoep = tabelas.obrigacaoDaUf('AL', 'FECOEP', '2027-01-31');
    assert.equal(fecoep?.codigoReceita, '5005-9');
    assert.equal(fecoep?.codigoObrigacao, null);
    assert.equal(tabelas.vencimentoDaObrigacao('AL', 'ICMS_NORMAL', '2027-01'), null);
    assert.equal(DADOS_PADRAO_DAS_TABELAS.vencimentos.length, 0);
  });

  it('meios eletronicos: cartao de credito, de debito, Pix dinamico e Pix estatico', () => {
    const tabelas = new TabelasFiscaisPadrao();
    for (const tPag of ['03', '04', '17', '20']) {
      assert.ok(tabelas.meioDePagamentoEletronico(tPag, '2027-01-31'), tPag);
    }
    for (const tPag of ['01', '02', '05', '15', '90', '99']) {
      assert.equal(tabelas.meioDePagamentoEletronico(tPag, '2027-01-31'), null, tPag);
    }
  });

  it('aceita tabela injetada no lugar da padrao', () => {
    const tabelas = new TabelasFiscaisPadrao({
      vencimentos: [
        {
          uf: 'AL',
          obrigacao: 'ICMS_NORMAL',
          mesDeReferencia: '2027-01',
          dataDeVencimento: '2027-02-10',
          fonte: 'Linha ficticia de teste'
        }
      ]
    });
    assert.equal(
      tabelas.vencimentoDaObrigacao('AL', 'ICMS_NORMAL', '2027-01')?.dataDeVencimento,
      '2027-02-10'
    );
    assert.equal(tabelas.vencimentoDaObrigacao('AL', 'ICMS_NORMAL', '2027-02'), null);
  });
});
