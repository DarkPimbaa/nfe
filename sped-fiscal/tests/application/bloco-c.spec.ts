import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gerarEfdIcmsIpi } from '@sped/index';
import {
  COMPRA_COM_ST,
  COMPRA_TRIBUTADA,
  ISENTO,
  RETIDO,
  TRIBUTADO,
  chaveDoCupom,
  compra,
  cupom,
  notaDeCompra,
  notaDeVenda,
  venda
} from '../helpers/cenarios';
import { codigos, entradaBase, ficha, gerar, linhasDe } from '../helpers/entrada';
import { CLIENTE, FORNECEDOR_AL, FORNECEDOR_PE, chaveDe } from '../helpers/xml';

const VAZIOS = (quantidade: number): string[] => new Array<string>(quantidade).fill('');
const P1 = ficha('P1', { fatoresConversao: [{ unidade: 'CX', fator: '12' }] });

describe('C100 + C190 + C191 de saida', () => {
  it('cupom (NFC-e) com dois C190 e C191, sem C170, sem participante e sem ST/IPI/PIS/COFINS', () => {
    const r = gerar(entradaBase({ saidas: [cupom(15, [TRIBUTADO, RETIDO, TRIBUTADO])] }));
    const docs = linhasDe(r).filter((l) => /^C1/.test(l.reg));
    assert.deepEqual(
      docs.map((l) => l.reg),
      ['C100', 'C190', 'C191', 'C190', 'C191']
    );
    assert.deepEqual(docs[0].campos, [
      '1',
      '0',
      '',
      '65',
      '00',
      '001',
      '15',
      chaveDoCupom(15),
      '10012027',
      '10012027',
      '250,00',
      '0',
      '0,00',
      '0,00',
      '250,00',
      '9',
      '0,00',
      '0,00',
      '0,00',
      '200,00',
      // VL_ICMS = vICMS 38,00 + vFCP 2,00
      '40,00',
      ...VAZIOS(7)
    ]);
    // ALIQ_ICMS = pICMS 19 + pFCP 1; VL_ICMS inclui o FCP.
    assert.deepEqual(docs[1].campos, [
      '000',
      '5102',
      '20,00',
      '200,00',
      '200,00',
      '40,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      ''
    ]);
    assert.deepEqual(docs[2].campos, ['2,00', '', '']);
    assert.deepEqual(docs[3].campos, [
      '060',
      '5405',
      '0,00',
      '50,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      ''
    ]);
    assert.deepEqual(docs[4].campos, ['', '', '0,50']);
    assert.equal(linhasDe(r).filter((l) => l.reg === '0150').length, 0);
  });

  it('linha sem FCP nao gera C191', () => {
    const r = gerar(entradaBase({ saidas: [cupom(16, [ISENTO])] }));
    const docs = linhasDe(r).filter((l) => /^C1/.test(l.reg));
    assert.deepEqual(
      docs.map((l) => l.reg),
      ['C100', 'C190']
    );
    assert.deepEqual(docs[1].campos.slice(0, 6), ['040', '5102', '0,00', '30,00', '0,00', '0,00']);
  });

  it('cancelada: so os 8 campos da excecao, sem filhos e fora da apuracao', () => {
    const r = gerar(
      entradaBase({
        saidas: [cupom(17, [TRIBUTADO], {}, 'cancelada'), cupom(18, [ISENTO])]
      })
    );
    const linhas = linhasDe(r);
    const cancelada = linhas.findIndex((l) => l.reg === 'C100' && l.campos[4] === '02');
    assert.deepEqual(linhas[cancelada].campos, [
      '1',
      '0',
      '',
      '65',
      '02',
      '001',
      '17',
      chaveDoCupom(17),
      ...VAZIOS(20)
    ]);
    assert.equal(linhas[cancelada + 1].reg, 'C100');
    assert.equal(r.resumo.apuracao?.totalDebitosCentavos, 0);
  });

  it('NF-e 55 propria: participante no 0150, sem C170, ST e IPI zerados', () => {
    const r = gerar(
      entradaBase({ saidas: [venda(10, [TRIBUTADO], { modFrete: '1', dataSaida: '2027-01-13' })] })
    );
    const linhas = linhasDe(r);
    const c100 = linhas.find((l) => l.reg === 'C100');
    assert.deepEqual(c100?.campos, [
      '1',
      '0',
      CLIENTE.cnpj,
      '55',
      '00',
      '001',
      '10',
      chaveDe(notaDeVenda(10, [])),
      '12012027',
      '13012027',
      '100,00',
      '0',
      '0,00',
      '0,00',
      '100,00',
      '1',
      '0,00',
      '0,00',
      '0,00',
      '100,00',
      '20,00',
      '0,00',
      '0,00',
      '0,00',
      // Quem entrega a EFD-Contribuicoes deixa PIS e COFINS vazios.
      ...VAZIOS(4)
    ]);
    assert.equal(linhas.filter((l) => l.reg === 'C170').length, 0);
    assert.deepEqual(linhas.find((l) => l.reg === '0150')?.campos, [
      CLIENTE.cnpj,
      CLIENTE.nome,
      '1058',
      CLIENTE.cnpj,
      '',
      CLIENTE.ie,
      CLIENTE.cMun,
      '',
      'RUA DAS FLORES',
      '100',
      '',
      'CENTRO'
    ]);
  });

  it('NF-e 55 de quem nao entrega a EFD-Contribuicoes leva PIS e COFINS do XML', () => {
    const base = entradaBase({ saidas: [venda(11, [TRIBUTADO])] });
    const r = gerar({ ...base, emitente: { ...base.emitente, entregaEfdContribuicoes: false } });
    const c100 = linhasDe(r).find((l) => l.reg === 'C100');
    assert.deepEqual(c100?.campos.slice(24), ['0,02', '0,08', '', '']);
  });

  it('indicador de pagamento vem do indPag do XML', () => {
    const r = gerar(
      entradaBase({
        saidas: [
          venda(12, [ISENTO], { pagamentos: [{ tPag: '15', indPag: '1' }] }),
          venda(13, [ISENTO], { pagamentos: [{ tPag: '90' }] })
        ]
      })
    );
    const pagamentos = linhasDe(r)
      .filter((l) => l.reg === 'C100')
      .map((l) => l.campos[11]);
    assert.deepEqual(pagamentos, ['1', '2']);
  });
});

describe('C100 + C170 + C190 de entrada de terceiros', () => {
  it('entrada com credito: imposto destacado (com FCP), item da loja e data de entrada do ERP', () => {
    const r = gerar(
      entradaBase({
        entradas: [compra(1001, [{ ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' }])],
        itens: [P1]
      })
    );
    const docs = linhasDe(r).filter((l) => /^C1/.test(l.reg));
    assert.deepEqual(
      docs.map((l) => l.reg),
      ['C100', 'C170', 'C190', 'C191']
    );
    assert.deepEqual(docs[0].campos, [
      '0',
      '1',
      FORNECEDOR_AL.cnpj,
      '55',
      '00',
      '001',
      '1001',
      chaveDe(notaDeCompra(1001, [])),
      '04012027',
      '05012027',
      '1000,00',
      '0',
      '0,00',
      '0,00',
      '1000,00',
      '9',
      '0,00',
      '0,00',
      '0,00',
      '1000,00',
      '200,00',
      '0,00',
      '0,00',
      '0,00',
      ...VAZIOS(4)
    ]);
    assert.deepEqual(docs[1].campos, [
      '1',
      'P1',
      '',
      '10,00000',
      'CX',
      '1000,00',
      '0,00',
      '0',
      '000',
      '1102',
      '',
      '1000,00',
      '20,00',
      '200,00',
      ...VAZIOS(23)
    ]);
    assert.deepEqual(docs[2].campos, [
      '000',
      '1102',
      '20,00',
      '1000,00',
      '1000,00',
      '200,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      ''
    ]);
    assert.deepEqual(docs[3].campos, ['10,00', '', '']);
    assert.equal(r.resumo.apuracao?.totalCreditosCentavos, 20000);
    assert.equal(r.resumo.apuracao?.fcpEntradasCreditadasCentavos, 1000);
    assert.equal(r.avisos.length, 0);
  });

  it('entrada sem credito: base, aliquota e imposto zerados, com aviso', () => {
    const r = gerar(
      entradaBase({
        entradas: [
          compra(1002, [
            {
              cfop: '5102',
              vProd: 8000,
              cst: '40',
              orig: '1',
              codigoItem: 'P2',
              cfopEntrada: '1102'
            }
          ])
        ],
        itens: [ficha('P2')]
      })
    );
    const linhas = linhasDe(r);
    const c170 = linhas.find((l) => l.reg === 'C170');
    assert.deepEqual(c170?.campos.slice(8, 14), ['140', '1102', '', '0,00', '0,00', '0,00']);
    const c190 = linhas.find((l) => l.reg === 'C190');
    assert.deepEqual(c190?.campos.slice(0, 6), ['140', '1102', '0,00', '80,00', '0,00', '0,00']);
    assert.equal(linhas.filter((l) => l.reg === 'C191').length, 0);
    assert.equal(r.resumo.apuracao?.totalCreditosCentavos, 0);
    assert.deepEqual(
      r.avisos.map((a) => a.codigo),
      ['CREDITO_NAO_APROVEITADO']
    );
  });

  it('fornecedor do Simples: sem credito, com aviso', () => {
    const r = gerar(
      entradaBase({
        entradas: [
          compra(
            1003,
            [{ cfop: '5102', vProd: 8000, csosn: '101', codigoItem: 'P2', cfopEntrada: '1102' }],
            { ...FORNECEDOR_AL, crt: '1' }
          )
        ],
        itens: [ficha('P2')]
      })
    );
    assert.equal(linhasDe(r).find((l) => l.reg === 'C170')?.campos[8], '090');
    assert.match(r.avisos[0].mensagem, /Simples Nacional/);
  });

  it('entrada fora da matriz bloqueia e nao devolve arquivo', () => {
    const r = gerar(
      entradaBase({
        entradas: [
          compra(1004, [
            {
              ...COMPRA_TRIBUTADA,
              uCom: 'UN',
              codigoItem: 'P3',
              cfopEntrada: '1556',
              tipoItem: '07'
            }
          ])
        ],
        itens: [ficha('P3', { tipoItem: '07' })]
      })
    );
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['ITEM_FORA_DA_MATRIZ_DE_CREDITO']);
    assert.match(r.bloqueantes[0].mensagem, /1556/);
    assert.equal(r.resumo.versaoMatrizCredito, r.bloqueantes[0].fonte?.replace(/^.*versao /, ''));
  });

  it('ST (com FCP-ST) e IPI sem credito somam ao valor do item e da mercadoria', () => {
    const r = gerar(
      entradaBase({
        entradas: [
          compra(2002, [{ ...COMPRA_COM_ST, codigoItem: 'P4', cfopEntrada: '2403' }], FORNECEDOR_PE)
        ],
        itens: [ficha('P4')]
      })
    );
    const linhas = linhasDe(r);
    const c100 = linhas.find((l) => l.reg === 'C100');
    // VL_DOC 237,00; VL_MERC = 200,00 + ST 30,00 + FCP-ST 2,00 + IPI 5,00
    assert.equal(c100?.campos[10], '237,00');
    assert.equal(c100?.campos[14], '237,00');
    assert.deepEqual(c100?.campos.slice(19, 24), ['0,00', '0,00', '0,00', '0,00', '0,00']);
    const c170 = linhas.find((l) => l.reg === 'C170');
    assert.equal(c170?.campos[5], '237,00');
    // CST sob o enfoque do declarante: mercadoria recebida com ST retida = 60.
    assert.deepEqual(c170?.campos.slice(8, 14), ['060', '2403', '', '0,00', '0,00', '0,00']);
    // ST, IPI, PIS e COFINS do C170 nao sao informados.
    assert.deepEqual(c170?.campos.slice(14), VAZIOS(23));
    assert.deepEqual(linhas.find((l) => l.reg === 'C190')?.campos, [
      '060',
      '2403',
      '0,00',
      '237,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      ''
    ]);
    assert.equal(linhas.filter((l) => l.reg === 'C191').length, 0);
  });

  it('compra interestadual nao bloqueia: avisa que o ICMS antecipado ficou fora do arquivo', () => {
    const nota = notaDeCompra(2003, [], FORNECEDOR_PE);
    const r = gerar(
      entradaBase({
        entradas: [
          compra(
            2003,
            [
              {
                cfop: '6102',
                vProd: 50000,
                cst: '00',
                vBC: 50000,
                pICMS: '12.00',
                vICMS: 6000,
                codigoItem: 'P2',
                cfopEntrada: '2102'
              }
            ],
            FORNECEDOR_PE
          ),
          compra(1005, [{ ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' }])
        ],
        itens: [P1, ficha('P2')]
      })
    );
    assert.notEqual(r.arquivo, null);
    const avisos = r.avisos.filter((a) => a.codigo === 'ICMS_ANTECIPADO_NAO_ESCRITURADO');
    assert.equal(avisos.length, 1);
    assert.match(
      avisos[0].mensagem,
      /ICMS antecipado \(Lei 6\.474\/2004\) não escriturado neste arquivo/
    );
    assert.ok(avisos[0].mensagem.includes(chaveDe(nota)));
    assert.ok(!avisos[0].mensagem.includes(chaveDe(notaDeCompra(1005, []))));
    assert.equal(linhasDe(r).filter((l) => l.reg === 'E111' || l.reg === 'E116').length, 0);
    assert.equal(r.resumo.apuracao?.totalCreditosCentavos, 26000);
  });

  it('item sem ficha, sem vinculo ou com tipo divergente bloqueia', () => {
    const semFicha = gerar(
      entradaBase({
        entradas: [
          compra(1006, [{ ...COMPRA_TRIBUTADA, codigoItem: 'NAOEXISTE', cfopEntrada: '1102' }])
        ]
      })
    );
    assert.deepEqual(codigos(semFicha), ['ITEM_SEM_FICHA']);

    const doc = compra(1007, [{ ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' }]);
    const semVinculo = gerar(
      entradaBase({
        entradas: [{ ...doc, itens: [{ ...doc.itens[0], numeroItem: 9 }] }],
        itens: [P1]
      })
    );
    assert.deepEqual(codigos(semVinculo), ['ITEM_SEM_VINCULO', 'ITEM_SEM_VINCULO']);

    const divergente = gerar(entradaBase({ entradas: [doc], itens: [{ ...P1, tipoItem: '07' }] }));
    assert.deepEqual(codigos(divergente), ['TIPO_DO_ITEM_DIVERGENTE']);
  });

  it('unidade do documento diferente da de estoque exige fator de conversao (0220)', () => {
    const r = gerar(
      entradaBase({
        entradas: [compra(1008, [{ ...COMPRA_TRIBUTADA, codigoItem: 'P5', cfopEntrada: '1102' }])],
        itens: [ficha('P5')]
      })
    );
    assert.deepEqual(codigos(r), ['FATOR_DE_CONVERSAO_AUSENTE']);
  });

  it('CST 20 bloqueia enquanto o VL_RED_BC nao tem formula decidida', () => {
    const r = gerar(
      entradaBase({
        entradas: [
          compra(1009, [
            {
              ...COMPRA_TRIBUTADA,
              cst: '20',
              pRedBC: '10.00',
              codigoItem: 'P1',
              cfopEntrada: '1102'
            }
          ])
        ],
        itens: [P1],
        saidas: [cupom(19, [{ ...TRIBUTADO, cst: '20', pRedBC: '10.00' }])]
      })
    );
    assert.deepEqual(codigos(r), ['REDUCAO_DE_BASE_SEM_REGRA', 'REDUCAO_DE_BASE_SEM_REGRA']);
  });

  it('a tabela padrao da lib tambem escritura entradas (sem valor a recolher)', () => {
    const r = gerarEfdIcmsIpi(
      entradaBase({
        entradas: [compra(1010, [{ ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' }])],
        itens: [P1]
      })
    );
    assert.notEqual(r.arquivo, null);
    assert.equal(r.resumo.apuracao?.saldoCredorATransportarCentavos, 20000);
  });
});
