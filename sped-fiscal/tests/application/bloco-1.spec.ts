import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RecebimentoEletronicoProps } from '@sped/index';
import { ISENTO, cupom, venda } from '../helpers/cenarios';
import { RESPOSTAS_NAO, codigos, entradaBase, gerar, textoDe } from '../helpers/entrada';
import { CLIENTE } from '../helpers/xml';

const ADQUIRENTE: RecebimentoEletronicoProps = {
  instituicao: {
    cnpj: '55.666.777/0001-05',
    nome: 'ADQUIRENTE FICTICIA SA',
    codigoMunicipio: '2704302',
    logradouro: 'AVENIDA DAS MAQUININHAS',
    numero: '10',
    bairro: 'CENTRO'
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
              codigoMunicipio: '3550308',
              logradouro: 'RUA DO BANCO'
            },
            intermediador: {
              cnpj: '77888999000107',
              nome: 'MARKETPLACE DE MENTIRA LTDA',
              codigoMunicipio: '3550308',
              logradouro: 'RUA DO MERCADO',
              complemento: 'SALA 2'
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
      '|0150|55666777000105|ADQUIRENTE FICTICIA SA|1058|55666777000105|||2704302||' +
        'AVENIDA DAS MAQUININHAS|10||CENTRO|',
      '|0150|66777888000106|BANCO IMAGINARIO SA|1058|66777888000106|||3550308||RUA DO BANCO||||',
      '|0150|77888999000107|MARKETPLACE DE MENTIRA LTDA|1058|77888999000107|||3550308||' +
        'RUA DO MERCADO||SALA 2||'
    ]);
    assert.deepEqual(textoDe(r, '1990'), ['|1990|5|']);
  });

  it('instituicao sem logradouro bloqueia: o END do 0150 e obrigatorio', () => {
    const { logradouro, ...semLogradouro } = ADQUIRENTE.instituicao;
    assert.equal(logradouro, 'AVENIDA DAS MAQUININHAS');
    for (const instituicao of [semLogradouro, { ...semLogradouro, logradouro: '   ' }]) {
      const r = gerar(
        entradaBase({
          respostas1010: COM_ELETRONICO,
          recebimentosEletronicos: [{ ...ADQUIRENTE, instituicao }]
        })
      );
      assert.equal(r.arquivo, null);
      assert.deepEqual(codigos(r), ['INSTITUICAO_SEM_ENDERECO']);
      assert.equal(r.bloqueantes[0].registro, '0150');
      assert.equal(r.bloqueantes[0].referencia, ADQUIRENTE.instituicao.cnpj);
      assert.match(r.bloqueantes[0].mensagem, /Instituicao de pagamento "ADQUIRENTE FICTICIA SA"/);
      assert.match(r.bloqueantes[0].fonte ?? '', /registro 0150, campo 10 \(p\. 34\)/);
    }
  });

  it('intermediador sem logradouro bloqueia do mesmo jeito', () => {
    const r = gerar(
      entradaBase({
        respostas1010: COM_ELETRONICO,
        recebimentosEletronicos: [
          {
            ...ADQUIRENTE,
            intermediador: {
              cnpj: '77888999000107',
              nome: 'MARKETPLACE DE MENTIRA LTDA',
              codigoMunicipio: '3550308'
            }
          }
        ]
      })
    );
    assert.deepEqual(codigos(r), ['INSTITUICAO_SEM_ENDERECO']);
    assert.match(r.bloqueantes[0].mensagem, /Intermediador "MARKETPLACE DE MENTIRA LTDA"/);
    assert.equal(r.bloqueantes[0].referencia, '77888999000107');
  });

  it('instituicao que ja e participante por nota usa o 0150 da nota, sem exigir endereco', () => {
    const { logradouro, numero, bairro, ...semEndereco } = ADQUIRENTE.instituicao;
    assert.equal([logradouro, numero, bairro].length, 3);
    const r = gerar(
      entradaBase({
        respostas1010: COM_ELETRONICO,
        saidas: [venda(40, [ISENTO], { dest: { ...CLIENTE, cnpj: '55666777000105' } })],
        recebimentosEletronicos: [{ ...ADQUIRENTE, instituicao: semEndereco }]
      })
    );
    assert.notEqual(r.arquivo, null);
    assert.deepEqual(textoDe(r, '0150'), [
      `|0150|55666777000105|${CLIENTE.nome}|1058|55666777000105||${CLIENTE.ie}|` +
        `${CLIENTE.cMun}||RUA DAS FLORES|100||CENTRO|`
    ]);
    assert.deepEqual(textoDe(r, '1601'), ['|1601|55666777000105||1500,00|0,00|0,00|']);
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

  it('instituicao alterada no periodo: 0150 com o cadastro do fim e 0175 com o anterior', () => {
    const atual = ADQUIRENTE.instituicao;
    const r = gerar(
      entradaBase({
        respostas1010: COM_ELETRONICO,
        recebimentosEletronicos: [
          {
            ...ADQUIRENTE,
            instituicao: {
              ...atual,
              alteracoes: [
                {
                  data: '2027-01-10',
                  anterior: { ...atual, nome: 'ADQUIRENTE ANTIGA SA', logradouro: 'RUA VELHA' }
                },
                { data: '2027-01-20', anterior: { ...atual, logradouro: 'RUA VELHA' } }
              ]
            }
          }
        ]
      })
    );
    assert.notEqual(r.arquivo, null);
    assert.deepEqual(textoDe(r, '0150'), [
      '|0150|55666777000105|ADQUIRENTE FICTICIA SA|1058|55666777000105|||2704302||' +
        'AVENIDA DAS MAQUININHAS|10||CENTRO|'
    ]);
    assert.deepEqual(textoDe(r, '0175'), [
      '|0175|10012027|03|ADQUIRENTE ANTIGA SA|',
      '|0175|20012027|10|RUA VELHA|'
    ]);
  });

  it('duas alteracoes do mesmo campo no mesmo dia viram um 0175 so', () => {
    const atual = ADQUIRENTE.instituicao;
    const r = gerar(
      entradaBase({
        respostas1010: COM_ELETRONICO,
        recebimentosEletronicos: [
          {
            ...ADQUIRENTE,
            instituicao: {
              ...atual,
              alteracoes: [
                { data: '2027-01-15', anterior: { ...atual, nome: 'NOME A' } },
                { data: '2027-01-15', anterior: { ...atual, nome: 'NOME B' } }
              ]
            }
          }
        ]
      })
    );
    assert.deepEqual(textoDe(r, '0175'), ['|0175|15012027|03|NOME A|']);
  });

  it('alteracao no 1o dia do periodo sai com DT_ALT do 1o dia', () => {
    const atual = ADQUIRENTE.instituicao;
    const r = gerar(
      entradaBase({
        respostas1010: COM_ELETRONICO,
        recebimentosEletronicos: [
          {
            ...ADQUIRENTE,
            instituicao: {
              ...atual,
              alteracoes: [{ data: '2027-01-01', anterior: { ...atual, nome: 'NOME DE DEZEMBRO' } }]
            }
          }
        ]
      })
    );
    assert.notEqual(r.arquivo, null);
    assert.deepEqual(textoDe(r, '0175'), ['|0175|01012027|03|NOME DE DEZEMBRO|']);
  });

  it('alteracoes fora de ordem bloqueiam', () => {
    const atual = ADQUIRENTE.instituicao;
    const r = gerar(
      entradaBase({
        respostas1010: COM_ELETRONICO,
        recebimentosEletronicos: [
          {
            ...ADQUIRENTE,
            instituicao: {
              ...atual,
              alteracoes: [
                { data: '2027-01-20', anterior: { ...atual, nome: 'B' } },
                { data: '2027-01-10', anterior: { ...atual, nome: 'A' } }
              ]
            }
          }
        ]
      })
    );
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['ALTERACOES_FORA_DE_ORDEM']);
  });

  it('alteracao de instituicao fora do periodo bloqueia', () => {
    const atual = ADQUIRENTE.instituicao;
    const r = gerar(
      entradaBase({
        respostas1010: COM_ELETRONICO,
        recebimentosEletronicos: [
          {
            ...ADQUIRENTE,
            instituicao: {
              ...atual,
              alteracoes: [{ data: '2027-02-01', anterior: { ...atual, nome: 'OUTRO' } }]
            }
          }
        ]
      })
    );
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['ALTERACAO_FORA_DO_PERIODO']);
  });

  it('instituicao que ja e participante por nota ignora as alteracoes do cadastro', () => {
    const { logradouro, numero, bairro, ...semEndereco } = ADQUIRENTE.instituicao;
    assert.equal([logradouro, numero, bairro].length, 3);
    const r = gerar(
      entradaBase({
        respostas1010: COM_ELETRONICO,
        saidas: [venda(40, [ISENTO], { dest: { ...CLIENTE, cnpj: '55666777000105' } })],
        recebimentosEletronicos: [
          {
            ...ADQUIRENTE,
            instituicao: {
              ...semEndereco,
              alteracoes: [{ data: '2027-01-10', anterior: { ...semEndereco, nome: 'OUTRO NOME' } }]
            }
          }
        ]
      })
    );
    assert.notEqual(r.arquivo, null);
    assert.equal(textoDe(r, '0150').length, 1);
    assert.deepEqual(textoDe(r, '0175'), []);
  });
});
