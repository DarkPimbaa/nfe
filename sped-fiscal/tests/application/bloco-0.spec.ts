import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { COMPRA_TRIBUTADA, compra, cupom, ISENTO } from '../helpers/cenarios';
import { codigos, entradaBase, ficha, gerar, linhasDe, textoDe } from '../helpers/entrada';
import { FORNECEDOR_AL, LOJA } from '../helpers/xml';

const P1 = ficha('P1', { fatoresConversao: [{ unidade: 'CX', fator: '12' }] });
const ITEM = { ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' };

describe('Bloco 0', () => {
  it('0000: versao 021, finalidade, periodo, entidade, perfil A e atividade 1', () => {
    assert.deepEqual(textoDe(gerar(entradaBase()), '0000'), [
      '|0000|021|0|01012027|31012027|LOJA EXEMPLO COMERCIO LTDA|11222333000181||AL|240000019|' +
        '2704302|||A|1|'
    ]);
    const substituto = gerar(entradaBase({ finalidade: 'substituto' }));
    assert.equal(linhasDe(substituto)[0].campos[1], '1');
  });

  it('0000: CNPJ alfanumerico passa sem validacao de "so digitos"', () => {
    const base = entradaBase();
    const alfanumerico = '12.ABC.345/01DE-35';
    const r = gerar({ ...base, emitente: { ...base.emitente, cnpj: alfanumerico } });
    assert.equal(linhasDe(r)[0].campos[5], '12ABC34501DE35');
  });

  it('0001, 0005 e 0100: abertura, dados complementares e contabilista', () => {
    const r = gerar(entradaBase());
    assert.deepEqual(textoDe(r, '0001'), ['|0001|0|']);
    assert.deepEqual(textoDe(r, '0005'), [
      '|0005|LOJA EXEMPLO|57000000|AVENIDA DO COMERCIO|500||CENTRO|8230000000||' +
        'fiscal@lojaexemplo.example|'
    ]);
    assert.deepEqual(textoDe(r, '0100'), [
      '|0100|CONTADOR FICTICIO DA SILVA|11122233396|AL000000O0|||||||||' +
        'contador@escritorio.example|2704302|'
    ]);
    assert.deepEqual(textoDe(r, '0990'), ['|0990|5|']);
  });

  it('sem contabilista bloqueia', () => {
    const r = gerar(entradaBase({ contabilista: undefined }));
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['CONTABILISTA_AUSENTE']);
  });

  it('0150: um por participante, com o fornecedor da entrada', () => {
    const r = gerar(entradaBase({ entradas: [compra(1, [ITEM]), compra(2, [ITEM])], itens: [P1] }));
    assert.deepEqual(textoDe(r, '0150'), [
      `|0150|${FORNECEDOR_AL.cnpj}|${FORNECEDOR_AL.nome}|1058|${FORNECEDOR_AL.cnpj}||` +
        `${FORNECEDOR_AL.ie}|2704302||RUA DAS FLORES|100||CENTRO|`
    ]);
    assert.equal(textoDe(r, '0175').length, 0);
  });

  it('0175: mesmo participante com dado diferente no mes; o 0150 fica com o ultimo', () => {
    const mudou = { ...FORNECEDOR_AL, logradouro: 'AVENIDA NOVA' };
    const r = gerar(
      entradaBase({
        entradas: [
          compra(1, [ITEM], FORNECEDOR_AL, {}, '2027-01-05'),
          compra(2, [ITEM], mudou, {}, '2027-01-20')
        ],
        itens: [P1]
      })
    );
    assert.equal(linhasDe(r).find((l) => l.reg === '0150')?.campos[8], 'AVENIDA NOVA');
    assert.deepEqual(textoDe(r, '0175'), ['|0175|20012027|10|RUA DAS FLORES|']);
    const linhas = linhasDe(r).map((l) => l.reg);
    assert.equal(linhas[linhas.indexOf('0175') - 1], '0150');
  });

  it('0150: outra inscricao estadual do mesmo CNPJ e outro participante, sem 0175', () => {
    const outraIe = { ...FORNECEDOR_AL, ie: '240000094' };
    const r = gerar(
      entradaBase({ entradas: [compra(1, [ITEM]), compra(2, [ITEM], outraIe)], itens: [P1] })
    );
    const codigosDeParticipante = linhasDe(r)
      .filter((l) => l.reg === '0150')
      .map((l) => l.campos[0]);
    assert.deepEqual(codigosDeParticipante, [
      FORNECEDOR_AL.cnpj,
      `${FORNECEDOR_AL.cnpj}-240000094`
    ]);
    assert.equal(textoDe(r, '0175').length, 0);
  });

  it('0190, 0200 e 0220: so o que e usado; conversao da unidade do documento', () => {
    const r = gerar(
      entradaBase({
        entradas: [compra(1, [ITEM])],
        itens: [
          { ...P1, codigoBarras: '7890000000017', cest: '03.007.00', genero: '22' },
          ficha('SEMUSO')
        ]
      })
    );
    assert.deepEqual(textoDe(r, '0190'), ['|0190|CX|Caixa|', '|0190|UN|Unidade|']);
    assert.deepEqual(textoDe(r, '0200'), [
      '|0200|P1|MERCADORIA DE TESTE P1|7890000000017||UN|00|22021000||22||20,00|0300700|'
    ]);
    assert.deepEqual(textoDe(r, '0220'), ['|0220|CX|12,000000||']);
  });

  it('0220 nunca converte a unidade de estoque para ela mesma', () => {
    const r = gerar(
      entradaBase({
        entradas: [compra(1, [{ ...ITEM, uCom: 'un' }])],
        itens: [ficha('P1', { fatoresConversao: [{ unidade: 'UN', fator: '1' }] })]
      })
    );
    assert.equal(textoDe(r, '0220').length, 0);
    assert.deepEqual(textoDe(r, '0190'), ['|0190|UN|Unidade|']);
  });

  it('0190: descricao do ERP prevalece; unidade desconhecida sem descricao bloqueia', () => {
    const doc = compra(1, [{ ...ITEM, uCom: 'BARRIL' }]);
    const itens = [ficha('P1', { fatoresConversao: [{ unidade: 'BARRIL', fator: '50' }] })];
    assert.deepEqual(codigos(gerar(entradaBase({ entradas: [doc], itens }))), [
      'UNIDADE_SEM_DESCRICAO'
    ]);
    const r = gerar(
      entradaBase({
        entradas: [doc],
        itens,
        unidades: [
          { codigo: 'barril', descricao: 'Barril de 50 litros' },
          { codigo: 'UN', descricao: 'Unidade simples' }
        ]
      })
    );
    assert.deepEqual(textoDe(r, '0190'), [
      '|0190|BARRIL|Barril de 50 litros|',
      '|0190|UN|Unidade simples|'
    ]);
  });

  it('0205: historico de descricao enviado pelo ERP', () => {
    const comHistorico = ficha('P1', {
      fatoresConversao: [{ unidade: 'CX', fator: '12' }],
      historicoDescricao: [
        { descricaoAnterior: 'NOME ANTIGO', dataInicial: '2026-01-01', dataFinal: '2027-01-14' }
      ]
    });
    const r = gerar(entradaBase({ entradas: [compra(1, [ITEM])], itens: [comHistorico] }));
    assert.deepEqual(textoDe(r, '0205'), ['|0205|NOME ANTIGO|01012026|14012027||']);
    const regs = linhasDe(r).map((l) => l.reg);
    assert.deepEqual(regs.slice(regs.indexOf('0200'), regs.indexOf('0200') + 3), [
      '0200',
      '0205',
      '0220'
    ]);

    const invalido = ficha('P1', {
      fatoresConversao: [{ unidade: 'CX', fator: '12' }],
      historicoDescricao: [
        { descricaoAnterior: 'NOME ANTIGO', dataInicial: '2026-01-01', dataFinal: '2027-01-31' }
      ]
    });
    assert.deepEqual(
      codigos(gerar(entradaBase({ entradas: [compra(1, [ITEM])], itens: [invalido] }))),
      ['HISTORICO_DE_DESCRICAO_INVALIDO']
    );
  });

  it('ficha com NCM fora do formato bloqueia', () => {
    const r = gerar(
      entradaBase({ entradas: [compra(1, [ITEM])], itens: [{ ...P1, ncm: '2202' }] })
    );
    assert.deepEqual(codigos(r), ['FICHA_DO_ITEM_INVALIDA']);
  });

  it('cupom nao cria participante nem item no bloco 0', () => {
    const r = gerar(entradaBase({ saidas: [cupom(1, [ISENTO])] }));
    assert.equal(textoDe(r, '0150').length + textoDe(r, '0200').length, 0);
    assert.equal(LOJA.uf, 'AL');
  });
});
