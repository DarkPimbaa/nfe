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
import {
  CLIENTE,
  FORNECEDOR_AL,
  FORNECEDOR_PE,
  ItemDeTeste,
  LOJA,
  NotaDeTeste,
  chaveDe,
  montarNota
} from '../helpers/xml';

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

  it('compra de uso e consumo: sai com CST 90, sem base, aliquota nem credito', () => {
    const r = gerar(
      entradaBase({
        entradas: [
          compra(1005, [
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
    assert.deepEqual(codigos(r), []);
    const c170 = linhasDe(r).find((l) => l.reg === 'C170');
    assert.deepEqual(c170?.campos.slice(8, 14), ['090', '1556', '', '0,00', '0,00', '0,00']);
    assert.equal(r.resumo.apuracao?.totalCreditosCentavos, 0);
    // Compra interna: nao ha diferencial de aliquota a avisar.
    assert.deepEqual(
      r.avisos.map((a) => a.codigo),
      ['CREDITO_NAO_APROVEITADO']
    );
  });

  it('uso ou ativo de outro Estado: avisa o diferencial de aliquota com a lista das notas', () => {
    const comprar = (cfopEntrada: string, fornecedor = FORNECEDOR_PE): ReturnType<typeof gerar> =>
      gerar(
        entradaBase({
          entradas: [
            compra(
              1006,
              [
                {
                  ...COMPRA_TRIBUTADA,
                  uCom: 'UN',
                  codigoItem: 'P3',
                  cfopEntrada,
                  tipoItem: '07'
                }
              ],
              fornecedor
            )
          ],
          itens: [ficha('P3', { tipoItem: '07' })]
        })
      );
    for (const cfop of ['2556', '2551', '2407', '2406', '1556']) {
      const r = comprar(cfop);
      if (cfop[0] === '2') assert.deepEqual(codigos(r), [], cfop);
      const aviso = r.avisos.find((a) => a.codigo === 'DIFERENCIAL_DE_ALIQUOTA_NAO_CALCULADO');
      assert.ok(aviso, cfop);
      assert.match(aviso.mensagem, /NF-e 1006, série \d+, de PE, R\$ [\d.]+,\d\d, chave \d{44}/);
    }
    // A UF do emitente decide: do mesmo Estado nao ha diferencial.
    const aqui = comprar('1556', FORNECEDOR_AL);
    assert.ok(!aqui.avisos.some((x) => x.codigo === 'DIFERENCIAL_DE_ALIQUOTA_NAO_CALCULADO'));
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
              cfopEntrada: '1101',
              tipoItem: '01'
            }
          ])
        ],
        itens: [ficha('P3', { tipoItem: '01' })]
      })
    );
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['ITEM_FORA_DA_MATRIZ_DE_CREDITO']);
    assert.match(r.bloqueantes[0].mensagem, /1101/);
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
    // So o item do XML sem vinculo nenhum vem com o numero; o vinculo sobrando nao.
    assert.deepEqual(
      semVinculo.bloqueantes.map((b) => b.numeroItem),
      [undefined, 1]
    );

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

/** Venda com base reduzida em 10%: R$ 100,00, base 90,00, ICMS 17,10, FCP 0,90. */
const REDUZIDO: ItemDeTeste = {
  cfop: '5102',
  vProd: 10000,
  cst: '20',
  pRedBC: '10.00',
  vBC: 9000,
  pICMS: '19.00',
  vICMS: 1710,
  pFCP: '1.00',
  vFCP: 90
};
/** Compra com base reduzida em 20%: R$ 1.000,00, base 800,00, ICMS 96,00, IPI 50,00. */
const COMPRA_REDUZIDA: ItemDeTeste = {
  cfop: '6102',
  vProd: 100000,
  cst: '20',
  pRedBC: '20.00',
  vBC: 80000,
  pICMS: '12.00',
  vICMS: 9600,
  vIPI: 5000
};

describe('VL_RED_BC do C190 (CST 20, 70 e 90)', () => {
  it('saida com CST 20: escritura, com a reducao e a base do XML', () => {
    const r = gerar(entradaBase({ saidas: [cupom(20, [REDUZIDO])] }));
    assert.deepEqual(r.bloqueantes, []);
    assert.deepEqual(linhasDe(r).find((l) => l.reg === 'C190')?.campos, [
      '020',
      '5102',
      '20,00',
      '100,00',
      '90,00',
      '18,00',
      '0,00',
      '0,00',
      '10,00',
      '0,00',
      ''
    ]);
    assert.deepEqual(linhasDe(r).find((l) => l.reg === 'C191')?.campos, ['0,90', '', '']);
  });

  it('soma item a item: dois itens de 10,01 a 33,33% dao 6,68, nao 6,67', () => {
    const item = { ...REDUZIDO, vProd: 1001, pRedBC: '33.33', vBC: 667, vICMS: 127, vFCP: 7 };
    const r = gerar(entradaBase({ saidas: [cupom(21, [item, item])] }));
    const c190 = linhasDe(r).find((l) => l.reg === 'C190');
    assert.deepEqual(c190?.campos.slice(3, 9), ['20,02', '13,34', '2,68', '0,00', '0,00', '6,68']);
  });

  it('saida com frete e desconto: a base cheia usa os componentes do item', () => {
    // 200,00 + 20,00 - 10,00 = 210,00; x (1 - 41,67%) = 122,493
    const item = {
      ...REDUZIDO,
      vProd: 20000,
      vFrete: 2000,
      vDesc: 1000,
      pRedBC: '41.67',
      vBC: 12249,
      vICMS: 2327,
      pFCP: undefined,
      vFCP: undefined
    };
    const r = gerar(entradaBase({ saidas: [venda(22, [item, ISENTO])] }));
    assert.deepEqual(r.bloqueantes, []);
    const c190 = linhasDe(r).find((l) => l.reg === 'C190' && l.campos[0] === '020');
    assert.deepEqual(c190?.campos.slice(2, 9), [
      '19,00',
      '210,00',
      '122,49',
      '23,27',
      '0,00',
      '0,00',
      '87,51'
    ]);
    // A linha isenta do mesmo documento nao recebe reducao.
    const isenta = linhasDe(r).find((l) => l.reg === 'C190' && l.campos[0] === '040');
    assert.equal(isenta?.campos[8], '0,00');
  });

  it('CST 90: com pRedBC usa a mesma formula; sem pRedBC vai zerado', () => {
    const com = { ...REDUZIDO, cst: '90', pRedBC: '50.00', vBC: 5000, vICMS: 950, vFCP: 50 };
    const sem = { ...ISENTO, cst: '90', cfop: '5949' };
    const r = gerar(entradaBase({ saidas: [cupom(23, [com, sem])] }));
    assert.deepEqual(r.bloqueantes, []);
    const reducoes = linhasDe(r)
      .filter((l) => l.reg === 'C190')
      .map((l) => `${l.campos[1]}=${l.campos[8]}`);
    assert.deepEqual(reducoes, ['5102=50,00', '5949=0,00']);
  });

  it('entrada com CST 20 e credito: IPI fora da base do ICMS', () => {
    const r = gerar(
      entradaBase({
        entradas: [
          compra(
            3001,
            [{ ...COMPRA_REDUZIDA, codigoItem: 'P2', cfopEntrada: '2102' }],
            FORNECEDOR_PE
          )
        ],
        itens: [ficha('P2')]
      })
    );
    assert.deepEqual(r.bloqueantes, []);
    const linhas = linhasDe(r);
    assert.deepEqual(linhas.find((l) => l.reg === 'C170')?.campos.slice(5, 14), [
      '1050,00',
      '0,00',
      '0',
      '020',
      '2102',
      '',
      '800,00',
      '12,00',
      '96,00'
    ]);
    assert.deepEqual(linhas.find((l) => l.reg === 'C190')?.campos, [
      '020',
      '2102',
      '12,00',
      '1050,00',
      '800,00',
      '96,00',
      '0,00',
      '0,00',
      '200,00',
      '0,00',
      ''
    ]);
    assert.equal(r.resumo.apuracao?.totalCreditosCentavos, 9600);
  });

  it('entrada com CST 20 e IPI dentro da base: so fecha com o IPI', () => {
    const item = { ...COMPRA_REDUZIDA, vBC: 84000, vICMS: 10080 };
    const r = gerar(
      entradaBase({
        entradas: [
          compra(3002, [{ ...item, codigoItem: 'P2', cfopEntrada: '2102' }], FORNECEDOR_PE)
        ],
        itens: [ficha('P2')]
      })
    );
    assert.deepEqual(r.bloqueantes, []);
    const c190 = linhasDe(r).find((l) => l.reg === 'C190');
    assert.deepEqual(c190?.campos.slice(3, 9), [
      '1050,00',
      '840,00',
      '100,80',
      '0,00',
      '0,00',
      '210,00'
    ]);
  });

  it('entrada com CST 20 sem credito (bonificacao): mesma formula, base e imposto zerados', () => {
    const item = { ...COMPRA_REDUZIDA, cfop: '5910', vIPI: undefined };
    const r = gerar(
      entradaBase({
        entradas: [compra(3003, [{ ...item, codigoItem: 'P2', cfopEntrada: '1910' }])],
        itens: [ficha('P2')]
      })
    );
    assert.deepEqual(r.bloqueantes, []);
    assert.deepEqual(linhasDe(r).find((l) => l.reg === 'C190')?.campos, [
      '020',
      '1910',
      '0,00',
      '1000,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '200,00',
      '0,00',
      ''
    ]);
  });

  it('entrada com CST 70 do fornecedor: vira 060 do declarante, sem reducao no C190', () => {
    const item = {
      cfop: '6403',
      vProd: 20000,
      cst: '70',
      pRedBC: '10.00',
      vBC: 18000,
      pICMS: '12.00',
      vICMS: 2160,
      vBCST: 30000,
      vICMSST: 3000
    };
    const r = gerar(
      entradaBase({
        entradas: [
          compra(3004, [{ ...item, codigoItem: 'P4', cfopEntrada: '2403' }], FORNECEDOR_PE)
        ],
        itens: [ficha('P4')]
      })
    );
    assert.deepEqual(r.bloqueantes, []);
    assert.deepEqual(linhasDe(r).find((l) => l.reg === 'C190')?.campos, [
      '060',
      '2403',
      '0,00',
      '230,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      ''
    ]);
  });

  it('item que nao fecha recusa citando a nota e o item, na saida e na entrada', () => {
    const saida = gerar(
      entradaBase({
        saidas: [cupom(30, [ISENTO, { ...REDUZIDO, vBC: 8000, vICMS: 1520, vFCP: 80 }])]
      })
    );
    assert.equal(saida.arquivo, null);
    assert.deepEqual(codigos(saida), ['REDUCAO_DE_BASE_NAO_FECHA']);
    assert.match(
      saida.bloqueantes[0].mensagem,
      /^A nota 30, item 2 não fecha base reduzida × % de redução; confira com o contador/
    );
    assert.equal(saida.bloqueantes[0].referencia, chaveDoCupom(30));
    assert.match(saida.bloqueantes[0].fonte ?? '', /C190 campo 10/);

    const entrada = gerar(
      entradaBase({
        entradas: [
          compra(
            3005,
            [
              { ...COMPRA_REDUZIDA, vBC: 70000, vICMS: 8400, codigoItem: 'P2', cfopEntrada: '2102' }
            ],
            FORNECEDOR_PE
          )
        ],
        itens: [ficha('P2')]
      })
    );
    assert.equal(entrada.arquivo, null);
    assert.deepEqual(codigos(entrada), ['REDUCAO_DE_BASE_NAO_FECHA']);
    assert.match(entrada.bloqueantes[0].mensagem, /^A nota 3005, item 1 não fecha/);
    assert.match(entrada.bloqueantes[0].mensagem, /ou 105000 com o IPI/);
  });

  it('CST 20 com pRedBC zerado recusa: o Guia exige VL_RED_BC maior que zero', () => {
    const item = { ...REDUZIDO, pRedBC: '0.00', vBC: 10000, vICMS: 1900, vFCP: 100 };
    const r = gerar(entradaBase({ saidas: [cupom(31, [item])] }));
    assert.deepEqual(codigos(r), ['REDUCAO_DE_BASE_ZERADA']);
    assert.match(r.bloqueantes[0].mensagem, /^A nota 31 tem CST 020 no CFOP 5102/);
  });

  it('CST 51 com pRedBC continua sem regra e recusa', () => {
    const item = { ...ISENTO, cst: '51', pRedBC: '10.00' };
    const r = gerar(entradaBase({ saidas: [cupom(32, [item])] }));
    assert.deepEqual(codigos(r), ['REDUCAO_DE_BASE_SEM_REGRA']);
  });
});

/** Devolucao de venda de mercadoria: R$ 100,00 com ICMS 19,00 e FCP 1,00 destacados. */
const DEVOLVIDO: ItemDeTeste = { ...TRIBUTADO, cfop: '1202' };

/** NF-e 55 de entrada (tpNF 0) emitida pela propria loja, mandada em `saidas`. */
function devolucao(
  numero: number,
  itens: ItemDeTeste[],
  extra: Partial<NotaDeTeste> = {}
): ReturnType<typeof venda> {
  return venda(numero, itens, {
    tpNF: '0',
    finNFe: '4',
    pagamentos: [{ tPag: '90' }],
    ...extra
  });
}

describe('devolucao de venda emitida pela propria loja (tpNF 0, CFOP 1.202/2.202)', () => {
  it('interna (1.202): C100 de entrada com emissao propria + C190, sem credito e com aviso', () => {
    const r = gerar(entradaBase({ saidas: [devolucao(50, [DEVOLVIDO])] }));
    const docs = linhasDe(r).filter((l) => /^C1/.test(l.reg));
    assert.deepEqual(
      docs.map((l) => l.reg),
      ['C100', 'C190']
    );
    assert.deepEqual(docs[0].campos, [
      // IND_OPER 0 (entrada) e IND_EMIT 0 (emissao propria)
      '0',
      '0',
      CLIENTE.cnpj,
      '55',
      '00',
      '001',
      '50',
      chaveDe(notaDeVenda(50, [])),
      '12012027',
      '12012027',
      '100,00',
      '2',
      '0,00',
      '0,00',
      '100,00',
      '9',
      '0,00',
      '0,00',
      '0,00',
      // sem credito: base e imposto zerados, mesmo com ICMS destacado no XML
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      ...VAZIOS(4)
    ]);
    assert.deepEqual(docs[1].campos, [
      '000',
      '1202',
      '0,00',
      '100,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      ''
    ]);
    assert.equal(r.resumo.apuracao?.totalCreditosCentavos, 0);
    assert.equal(r.resumo.apuracao?.totalDebitosCentavos, 0);
    assert.deepEqual(
      r.avisos.map((a) => a.codigo),
      ['CREDITO_NAO_APROVEITADO']
    );
    assert.match(r.avisos[0].mensagem, /Item 1: Devolucao de venda \(CFOP 1202\): sem credito/);
    assert.match(
      r.avisos[0].mensagem,
      /devolucao de emissao propria, modelo 55, serie 1, numero 50/
    );
    assert.equal(r.avisos[0].registro, 'C190');
    assert.equal(textoDe0150(r), CLIENTE.cnpj);
  });

  it('interestadual (2.202): mesma linha, e entra na lista do ICMS antecipado', () => {
    const cliente = { ...FORNECEDOR_PE, nome: 'CLIENTE DE PERNAMBUCO LTDA' };
    const nota = { dest: cliente, idDest: '2' };
    const r = gerar(
      entradaBase({ saidas: [devolucao(51, [{ ...DEVOLVIDO, cfop: '2202' }], nota)] })
    );
    const linhas = linhasDe(r);
    assert.deepEqual(linhas.find((l) => l.reg === 'C100')?.campos.slice(0, 3), [
      '0',
      '0',
      cliente.cnpj
    ]);
    assert.deepEqual(linhas.find((l) => l.reg === 'C190')?.campos.slice(0, 6), [
      '000',
      '2202',
      '0,00',
      '100,00',
      '0,00',
      '0,00'
    ]);
    assert.deepEqual(r.avisos.map((a) => a.codigo).sort(), [
      'CREDITO_NAO_APROVEITADO',
      'ICMS_ANTECIPADO_NAO_ESCRITURADO'
    ]);
    const antecipado = r.avisos.find((a) => a.codigo === 'ICMS_ANTECIPADO_NAO_ESCRITURADO');
    assert.ok(antecipado?.mensagem.includes(chaveDe(notaDeVenda(51, []))));
  });

  it('no mesmo mes da venda: fica entre as entradas e nao mexe no debito nem no FECOEP', () => {
    const r = gerar(
      entradaBase({ saidas: [venda(52, [TRIBUTADO]), devolucao(53, [DEVOLVIDO])] })
      // a venda gera valor a recolher: usa as tabelas de teste do E116
    );
    const c100 = linhasDe(r).filter((l) => l.reg === 'C100');
    assert.deepEqual(
      c100.map((l) => [l.campos[0], l.campos[1], l.campos[6]]),
      [
        ['0', '0', '53'],
        ['1', '0', '52']
      ]
    );
    assert.equal(r.resumo.apuracao?.totalDebitosCentavos, 2000);
    assert.equal(r.resumo.apuracao?.totalCreditosCentavos, 0);
    assert.equal(linhasDe(r).filter((l) => l.reg === 'C191').length, 1);
    assert.equal(linhasDe(r).filter((l) => l.reg === 'C170').length, 0);
  });

  it('data de entrada: dhSaiEnt do XML quando valida; senao, a data de emissao', () => {
    const comData = gerar(
      entradaBase({ saidas: [devolucao(54, [DEVOLVIDO], { dataSaida: '2027-01-14' })] })
    );
    assert.deepEqual(
      linhasDe(comData)
        .find((l) => l.reg === 'C100')
        ?.campos.slice(8, 10),
      ['12012027', '14012027']
    );
    const foraDoMes = gerar(
      entradaBase({ saidas: [devolucao(54, [DEVOLVIDO], { dataSaida: '2027-02-02' })] })
    );
    assert.deepEqual(
      linhasDe(foraDoMes)
        .find((l) => l.reg === 'C100')
        ?.campos.slice(8, 10),
      ['12012027', '12012027']
    );
  });

  it('com base reduzida (CST 20): o VL_RED_BC segue a regra da reducao', () => {
    const item = { ...DEVOLVIDO, cst: '20', pRedBC: '10.00', vBC: 9000, vICMS: 1710, vFCP: 90 };
    const r = gerar(entradaBase({ saidas: [devolucao(55, [item])] }));
    assert.deepEqual(linhasDe(r).find((l) => l.reg === 'C190')?.campos, [
      '020',
      '1202',
      '0,00',
      '100,00',
      '0,00',
      '0,00',
      '0,00',
      '0,00',
      '10,00',
      '0,00',
      ''
    ]);
  });

  it('cancelada: os 8 campos da excecao, com IND_OPER de entrada', () => {
    const cancelada = {
      xml: montarNota({
        ...notaDeVenda(56, [DEVOLVIDO]),
        tpNF: '0',
        finNFe: '4'
      }),
      situacao: 'cancelada' as const
    };
    const r = gerar(entradaBase({ saidas: [cancelada] }));
    assert.deepEqual(linhasDe(r).find((l) => l.reg === 'C100')?.campos, [
      '0',
      '0',
      '',
      '55',
      '02',
      '001',
      '56',
      chaveDe(notaDeVenda(56, [])),
      ...VAZIOS(20)
    ]);
    assert.equal(linhasDe(r).filter((l) => l.reg === 'C190').length, 0);
    assert.deepEqual(r.avisos, []);
  });

  it('nota propria de entrada que nao e devolucao de venda continua bloqueando', () => {
    const casos: Array<[string, ReturnType<typeof venda>, RegExp]> = [
      [
        'compra emitida pela loja',
        devolucao(60, [{ ...DEVOLVIDO, cfop: '1102' }]),
        /item 1 com CFOP 1102/
      ],
      [
        'um item fora',
        devolucao(61, [DEVOLVIDO, { ...ISENTO, cfop: '1949' }]),
        /item 2 com CFOP 1949/
      ],
      [
        'devolucao de venda com ST (1.411)',
        devolucao(62, [{ ...RETIDO, cfop: '1411' }]),
        /item 1 com CFOP 1411/
      ],
      [
        'retorno interestadual',
        devolucao(63, [{ ...ISENTO, cfop: '2949' }], { dest: FORNECEDOR_PE, idDest: '2' }),
        /item 1 com CFOP 2949/
      ],
      ['NFC-e de entrada', cupom(64, [DEVOLVIDO], { tpNF: '0' }), /modelo 65/]
    ];
    for (const [caso, nota, mensagem] of casos) {
      const r = gerar(entradaBase({ saidas: [nota] }));
      assert.equal(r.arquivo, null, caso);
      assert.deepEqual(codigos(r), ['NOTA_PROPRIA_DE_ENTRADA'], caso);
      assert.match(r.bloqueantes[0].mensagem, mensagem, caso);
      assert.match(r.bloqueantes[0].mensagem, /so e escriturada quando e devolucao de venda/, caso);
    }
  });

  it('devolucao de venda com substituicao tributaria esta fora da matriz e bloqueia', () => {
    const casos: ItemDeTeste[] = [
      { ...RETIDO, cfop: '1202' },
      { ...DEVOLVIDO, cst: '10', vBCST: 15000, vICMSST: 900 }
    ];
    for (const item of casos) {
      const r = gerar(entradaBase({ saidas: [devolucao(65, [item])] }));
      assert.equal(r.arquivo, null);
      assert.deepEqual(codigos(r), ['ITEM_FORA_DA_MATRIZ_DE_CREDITO'], `CST ${item.cst}`);
      assert.match(r.bloqueantes[0].mensagem, /Item 1: devolucao de venda \(CFOP 1202\)/);
      assert.match(r.bloqueantes[0].fonte ?? '', /Matriz de credito versao 2026\.12\.29-3/);
    }
  });

  it('demais recusas de escopo valem tambem para a devolucao', () => {
    const interestadual = { dest: FORNECEDOR_PE, idDest: '2' };
    const casos: Array<[string, ReturnType<typeof venda>]> = [
      ['IPI_NA_SAIDA', devolucao(70, [{ ...DEVOLVIDO, vIPI: 500 }])],
      [
        'DIFAL_DE_SAIDA',
        devolucao(71, [{ ...DEVOLVIDO, cfop: '2202', difal: true }], interestadual)
      ],
      ['EMITENTE_DO_SIMPLES', devolucao(72, [{ cfop: '1202', vProd: 1000, csosn: '102' }])],
      ['FINALIDADE_FORA_DO_ESCOPO', devolucao(73, [DEVOLVIDO], { finNFe: '2' })],
      ['ICMS_DESONERADO_SEM_REGRA', devolucao(74, [{ ...ISENTO, cfop: '1202', vICMSDeson: 300 }])],
      ['NOTA_DE_HOMOLOGACAO', devolucao(75, [DEVOLVIDO], { tpAmb: '2' })],
      ['DESTINATARIO_AUSENTE', devolucao(76, [DEVOLVIDO], { dest: null })]
    ];
    for (const [codigo, nota] of casos) {
      const r = gerar(entradaBase({ saidas: [nota] }));
      assert.equal(r.arquivo, null, codigo);
      assert.deepEqual(codigos(r), [codigo]);
    }
  });

  it('nota de saida (tpNF 1) com CFOP de devolucao nao vira entrada', () => {
    const r = gerar(entradaBase({ saidas: [venda(77, [DEVOLVIDO])] }));
    assert.deepEqual(codigos(r), ['CFOP_INVALIDO_NA_SAIDA']);
  });

  it('nota da propria loja mandada em "entradas" bloqueia e aponta o canal certo', () => {
    const r = gerar(
      entradaBase({
        entradas: [
          compra(78, [{ ...DEVOLVIDO, codigoItem: 'P1', cfopEntrada: '1202' }], LOJA, {
            tpNF: '0',
            finNFe: '4'
          })
        ],
        itens: [P1]
      })
    );
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['NOTA_PROPRIA_DE_ENTRADA']);
    assert.match(r.bloqueantes[0].mensagem, /mande em "saidas"/);
  });
});

describe('aviso de CFOP de entrada incoerente com a UF do fornecedor', () => {
  const interno: ItemDeTeste = { ...COMPRA_TRIBUTADA };
  const interestadual: ItemDeTeste = {
    cfop: '6102',
    vProd: 50000,
    cst: '00',
    vBC: 50000,
    pICMS: '12.00',
    vICMS: 6000
  };
  const avisosDeCfop = (r: ReturnType<typeof gerar>): string[] =>
    r.avisos.filter((a) => a.codigo === 'CFOP_INCOERENTE_COM_A_UF').map((a) => a.mensagem);

  it('fornecedor de outra UF com CFOP 1.xxx: avisa, sem bloquear', () => {
    const r = gerar(
      entradaBase({
        entradas: [
          compra(
            3001,
            [
              { ...interestadual, codigoItem: 'P2', cfopEntrada: '1102' },
              { ...interestadual, codigoItem: 'P2', cfopEntrada: '2102' }
            ],
            FORNECEDOR_PE
          )
        ],
        itens: [ficha('P2')]
      })
    );
    assert.notEqual(r.arquivo, null);
    const avisos = avisosDeCfop(r);
    assert.equal(avisos.length, 1);
    assert.match(avisos[0], /Fornecedor de PE e declarante de AL: esperado CFOP 2\.xxx/);
    assert.match(avisos[0], /o item 1 esta com 1102/);
    assert.ok(!/item 2/.test(avisos[0]));
    assert.match(avisos[0], /numero 3001/);
    // O CFOP escolhido pela loja vai para o arquivo como veio.
    assert.deepEqual(
      linhasDe(r)
        .filter((l) => l.reg === 'C170')
        .map((l) => l.campos[9]),
      ['1102', '2102']
    );
    const aviso = r.avisos.find((a) => a.codigo === 'CFOP_INCOERENTE_COM_A_UF');
    assert.equal(aviso?.referencia, chaveDe(notaDeCompra(3001, [], FORNECEDOR_PE)));
    assert.equal(aviso?.registro, 'C170');
  });

  it('fornecedor da mesma UF com CFOP 2.xxx: avisa, sem bloquear', () => {
    const r = gerar(
      entradaBase({
        entradas: [compra(3002, [{ ...interno, codigoItem: 'P1', cfopEntrada: '2102' }])],
        itens: [P1]
      })
    );
    assert.notEqual(r.arquivo, null);
    const avisos = avisosDeCfop(r);
    assert.equal(avisos.length, 1);
    assert.match(avisos[0], /Fornecedor de AL e declarante de AL: esperado CFOP 1\.xxx/);
    assert.match(avisos[0], /o item 1 esta com 2102/);
  });

  it('CFOP coerente com a UF nao gera aviso', () => {
    const r = gerar(
      entradaBase({
        entradas: [
          compra(3003, [{ ...interno, codigoItem: 'P1', cfopEntrada: '1102' }]),
          compra(3004, [{ ...interestadual, codigoItem: 'P2', cfopEntrada: '2102' }], FORNECEDOR_PE)
        ],
        itens: [P1, ficha('P2')]
      })
    );
    assert.notEqual(r.arquivo, null);
    assert.deepEqual(avisosDeCfop(r), []);
  });
});

describe('END do 0150 e obrigatorio', () => {
  it('destinatario ou fornecedor sem logradouro no XML bloqueia', () => {
    const semRua = gerar(
      entradaBase({ saidas: [venda(80, [ISENTO], { dest: { ...CLIENTE, logradouro: '' } })] })
    );
    assert.equal(semRua.arquivo, null);
    assert.deepEqual(codigos(semRua), ['PARTICIPANTE_SEM_ENDERECO']);
    assert.match(semRua.bloqueantes[0].mensagem, /Destinatario sem logradouro no XML/);
    assert.match(semRua.bloqueantes[0].fonte ?? '', /registro 0150, campo 10/);

    const fornecedor = gerar(
      entradaBase({
        entradas: [
          compra(81, [{ ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' }], {
            ...FORNECEDOR_AL,
            logradouro: ' '
          })
        ],
        itens: [P1]
      })
    );
    assert.deepEqual(codigos(fornecedor), ['PARTICIPANTE_SEM_ENDERECO']);
    assert.match(fornecedor.bloqueantes[0].mensagem, /Emitente sem logradouro no XML/);
  });
});

function textoDe0150(r: ReturnType<typeof gerar>): string {
  return linhasDe(r)
    .filter((l) => l.reg === '0150')
    .map((l) => l.campos[0])
    .join(',');
}

describe('devolucao de compra ao fornecedor (tpNF 1, finNFe 4, CFOP 5.202/6.202)', () => {
  it('soma o IPI devolvido no valor da operacao e fecha com o total da nota', () => {
    const item: ItemDeTeste = { ...TRIBUTADO, cfop: '5202', vIPIDevol: 500 };
    const r = gerar(
      entradaBase({ saidas: [venda(90, [item], { finNFe: '4', dest: FORNECEDOR_AL })] })
    );

    assert.deepEqual(codigos(r), []);
    const c100 = linhasDe(r).find((l) => l.reg === 'C100')?.campos ?? [];
    const c190 = linhasDe(r).find((l) => l.reg === 'C190')?.campos ?? [];
    // VL_DOC (campo 12) = VL_OPR (campo 05): 100,00 + 5,00 de IPI devolvido.
    assert.equal(c100[10], '105,00');
    assert.equal(c190[3], '105,00');
    // O ICMS continua so sobre a base da nota.
    assert.equal(c190[4], '100,00');
  });
});
