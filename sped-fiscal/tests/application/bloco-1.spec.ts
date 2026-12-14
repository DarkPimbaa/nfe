import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RecebimentoEletronicoProps } from '@sped/index';
import { ISENTO, cupom } from '../helpers/cenarios';
import { RESPOSTAS_NAO, codigos, entradaBase, gerar, textoDe } from '../helpers/entrada';

const ADQUIRENTE: RecebimentoEletronicoProps = {
  instituicao: {
    cnpj: '55.666.777/0001-05',
    nome: 'ADQUIRENTE FICTICIA SA',
    codigoMunicipio: '2704302'
  },
  totalVendasCentavos: 150000,
  totalServicosCentavos: 0,
  totalOutrosCentavos: 0
};
const COM_ELETRONICO = { ...RESPOSTAS_NAO, pagamentosEletronicos: 'S' as const };

describe('Bloco 1', () => {
  it('1010 com as 13 respostas, na ordem do leiaute', () => {
    const r = gerar(entradaBase({ respostas1010: { ...RESPOSTAS_NAO } }));
    assert.deepEqual(textoDe(r, '1001'), ['|1001|0|']);
    assert.deepEqual(textoDe(r, '1010'), ['|1010|N|N|N|N|N|N|N|N|N|N|N|N|N|']);
    assert.deepEqual(textoDe(r, '1990'), ['|1990|3|']);
  });

  it('1010 incompleto bloqueia: nenhuma resposta vira "N" por padrao', () => {
    const { documentosEmPapel, giaf4, ...incompletas } = RESPOSTAS_NAO;
    const r = gerar(entradaBase({ respostas1010: incompletas }));
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['RESPOSTA_DO_1010_AUSENTE']);
    assert.match(r.bloqueantes[0].mensagem, /documentosEmPapel \(IND_FORM\), giaf4 \(IND_GIAF4\)/);
    assert.equal(documentosEmPapel + giaf4, 'NN');

    const semRespostas = gerar(entradaBase({ respostas1010: undefined }));
    assert.deepEqual(codigos(semRespostas), ['RESPOSTA_DO_1010_AUSENTE']);
  });

  it('resposta "S" que exige registro fora do escopo bloqueia', () => {
    const r = gerar(entradaBase({ respostas1010: { ...RESPOSTAS_NAO, combustiveis: 'S' } }));
    assert.deepEqual(codigos(r), ['REGISTRO_DO_BLOCO_1_FORA_DO_ESCOPO']);
    assert.match(r.bloqueantes[0].mensagem, /1300/);
  });

  it('1601 por instituicao de pagamento, com o 0150 da instituicao', () => {
    const r = gerar(
      entradaBase({
        respostas1010: COM_ELETRONICO,
        saidas: [cupom(1, [ISENTO], { pagamentos: [{ tPag: '03' }] })],
        recebimentosEletronicos: [
          ADQUIRENTE,
          {
            instituicao: {
              cnpj: '66777888000106',
              nome: 'BANCO IMAGINARIO SA',
              codigoMunicipio: '3550308'
            },
            intermediador: {
              cnpj: '77888999000107',
              nome: 'MARKETPLACE DE MENTIRA LTDA',
              codigoMunicipio: '3550308'
            },
            totalVendasCentavos: 2000,
            totalServicosCentavos: 300,
            totalOutrosCentavos: 45
          }
        ]
      })
    );
    assert.deepEqual(textoDe(r, '1010'), ['|1010|N|N|N|N|N|N|S|N|N|N|N|N|N|']);
    assert.deepEqual(textoDe(r, '1601'), [
      '|1601|55666777000105||1500,00|0,00|0,00|',
      '|1601|66777888000106|77888999000107|20,00|3,00|0,45|'
    ]);
    assert.deepEqual(textoDe(r, '0150'), [
      '|0150|55666777000105|ADQUIRENTE FICTICIA SA|1058|55666777000105|||2704302||||||',
      '|0150|66777888000106|BANCO IMAGINARIO SA|1058|66777888000106|||3550308||||||',
      '|0150|77888999000107|MARKETPLACE DE MENTIRA LTDA|1058|77888999000107|||3550308||||||'
    ]);
    assert.deepEqual(textoDe(r, '1990'), ['|1990|5|']);
  });

  it('nota com cartao ou Pix (dinamico ou estatico) e lista vazia bloqueia', () => {
    for (const tPag of ['03', '04', '17', '20']) {
      const r = gerar(
        entradaBase({
          respostas1010: COM_ELETRONICO,
          saidas: [cupom(1, [ISENTO], { pagamentos: [{ tPag }] })]
        })
      );
      assert.deepEqual(codigos(r), ['RECEBIMENTOS_ELETRONICOS_AUSENTES'], `tPag ${tPag}`);
    }
  });

  it('dinheiro e boleto nao exigem recebimentos eletronicos', () => {
    const r = gerar(
      entradaBase({
        saidas: [
          cupom(1, [ISENTO], { pagamentos: [{ tPag: '01' }] }),
          cupom(2, [ISENTO], { pagamentos: [{ tPag: '15' }] })
        ]
      })
    );
    assert.notEqual(r.arquivo, null);
    assert.equal(textoDe(r, '1601').length, 0);
  });

  it('cupom cancelado com cartao nao exige recebimentos eletronicos', () => {
    const r = gerar(
      entradaBase({ saidas: [cupom(1, [ISENTO], { pagamentos: [{ tPag: '03' }] }, 'cancelada')] })
    );
    assert.notEqual(r.arquivo, null);
  });

  it('resposta incoerente com os recebimentos bloqueia', () => {
    const negou = gerar(entradaBase({ recebimentosEletronicos: [ADQUIRENTE] }));
    assert.deepEqual(codigos(negou), ['RESPOSTA_DO_1010_INCOERENTE']);

    const semLista = gerar(entradaBase({ respostas1010: COM_ELETRONICO }));
    assert.deepEqual(codigos(semLista), ['RECEBIMENTOS_ELETRONICOS_AUSENTES']);

    const repetido = gerar(
      entradaBase({
        respostas1010: COM_ELETRONICO,
        recebimentosEletronicos: [ADQUIRENTE, ADQUIRENTE]
      })
    );
    assert.deepEqual(codigos(repetido), ['RECEBIMENTO_ELETRONICO_REPETIDO']);
  });
});
