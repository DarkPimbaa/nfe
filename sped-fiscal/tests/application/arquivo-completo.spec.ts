import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EntradaEfdProps, autovalidar } from '@sped/index';
import {
  COMPRA_COM_ST,
  COMPRA_TRIBUTADA,
  ISENTO,
  RETIDO,
  TRIBUTADO,
  compra,
  cupom,
  venda
} from '../helpers/cenarios';
import { RESPOSTAS_NAO, entradaBase, ficha, gerar, linhasDe, textoDe } from '../helpers/entrada';
import { FORNECEDOR_AL, FORNECEDOR_PE } from '../helpers/xml';

const FIXTURE = join(__dirname, '..', 'fixtures', 'efd-icms-ipi-exemplo.txt');

/**
 * Mes de janeiro/2027 de uma loja ficticia de AL: tres compras, cinco cupons (um cancelado),
 * uma NF-e de venda e a devolucao dela (NF-e de entrada emitida pela loja), cartao e Pix,
 * inventario de 31/12 e saldo devedor com adicional do FECOEP.
 * Todos os nomes, documentos e valores sao inventados.
 */
function mesDeExemplo(): EntradaEfdProps {
  return entradaBase({
    saldoCredorAnteriorCentavos: 5000,
    respostas1010: { ...RESPOSTAS_NAO, pagamentosEletronicos: 'S' },
    itens: [
      ficha('P1', {
        codigoBarras: '7890000000017',
        fatoresConversao: [{ unidade: 'CX', fator: '12' }]
      }),
      ficha('P2'),
      ficha('P4', { cest: '03.007.00' }),
      ficha('P6', { unidadeEstoque: 'KG' })
    ],
    entradas: [
      compra(1001, [{ ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' }]),
      compra(
        2001,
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
          },
          { ...COMPRA_COM_ST, codigoItem: 'P4', cfopEntrada: '2403' }
        ],
        FORNECEDOR_PE,
        {},
        '2027-01-08'
      ),
      compra(
        1002,
        [{ cfop: '5102', vProd: 8000, csosn: '102', codigoItem: 'P2', cfopEntrada: '1102' }],
        {
          ...FORNECEDOR_AL,
          cnpj: '44555666000181',
          nome: 'PEQUENO FORNECEDOR FICTICIO ME',
          ie: '240000035',
          crt: '1'
        },
        {},
        '2027-01-15'
      )
    ],
    saidas: [
      cupom(1, [TRIBUTADO, RETIDO, TRIBUTADO], { pagamentos: [{ tPag: '03' }] }),
      cupom(2, [TRIBUTADO], { pagamentos: [{ tPag: '01' }] }, 'cancelada'),
      cupom(3, [ISENTO, RETIDO], { pagamentos: [{ tPag: '17' }], data: '2027-01-20' }),
      cupom(4, [{ ...TRIBUTADO, vProd: 500000, vBC: 500000, vICMS: 95000, vFCP: 5000 }], {
        pagamentos: [{ tPag: '04' }],
        data: '2027-01-25'
      }),
      // Base reduzida em 10% (CST 20): 100,00, base 90,00, ICMS 17,10, FCP 0,90.
      cupom(
        5,
        [
          {
            ...TRIBUTADO,
            cst: '20',
            pRedBC: '10.00',
            vBC: 9000,
            vICMS: 1710,
            vFCP: 90
          }
        ],
        { pagamentos: [{ tPag: '01' }], data: '2027-01-28' }
      ),
      venda(10, [TRIBUTADO, ISENTO], { modFrete: '0', dataSaida: '2027-01-13' }),
      // Devolucao de parte da venda acima: NF-e de entrada emitida pela propria loja.
      venda(11, [{ ...ISENTO, cfop: '1202' }], {
        tpNF: '0',
        finNFe: '4',
        data: '2027-01-18',
        pagamentos: [{ tPag: '90' }]
      })
    ],
    recebimentosEletronicos: [
      {
        instituicao: {
          cnpj: '55666777000105',
          nome: 'ADQUIRENTE FICTICIA SA',
          codigoMunicipio: '3550308',
          logradouro: 'AVENIDA DAS MAQUININHAS',
          numero: '10',
          bairro: 'CENTRO'
        },
        totalVendasCentavos: 525000,
        totalServicosCentavos: 0,
        totalOutrosCentavos: 0
      },
      {
        instituicao: {
          cnpj: '66777888000106',
          nome: 'BANCO IMAGINARIO SA',
          codigoMunicipio: '3550308',
          logradouro: 'RUA DO BANCO',
          numero: '200',
          bairro: 'CENTRO'
        },
        totalVendasCentavos: 8000,
        totalServicosCentavos: 0,
        totalOutrosCentavos: 0
      }
    ],
    inventario: {
      data: '2026-12-31',
      itens: [
        {
          codigoItem: 'P1',
          unidade: 'UN',
          quantidade: '120',
          valorUnitario: '8.3333',
          valorItemCentavos: 100000,
          contaContabil: '1.1.03.001'
        },
        {
          codigoItem: 'P6',
          unidade: 'KG',
          quantidade: '2.5',
          valorUnitario: '40.12',
          valorItemCentavos: 10030,
          contaContabil: '1.1.03.001'
        }
      ]
    }
  });
}

describe('arquivo completo de exemplo (dados ficticios)', () => {
  const resultado = gerar(mesDeExemplo());

  it('gera o arquivo sem pendencia bloqueante e passa na autovalidacao', () => {
    assert.deepEqual(resultado.bloqueantes, []);
    assert.notEqual(resultado.arquivo, null);
    assert.deepEqual(autovalidar(linhasDe(resultado)), []);
  });

  it('e identico, linha a linha, ao exemplo guardado', () => {
    const texto = resultado.arquivo?.texto ?? '';
    // Para regravar depois de uma mudanca intencional: ATUALIZAR_EXEMPLO=1 npm test
    if (process.env.ATUALIZAR_EXEMPLO === '1') {
      writeFileSync(FIXTURE, Buffer.from(resultado.arquivo?.bytes ?? new Uint8Array()));
    }
    assert.ok(existsSync(FIXTURE), 'exemplo ausente em tests/fixtures');
    const guardado = readFileSync(FIXTURE, 'latin1');
    assert.deepEqual(texto.split('\r\n'), guardado.split(/\r?\n/));
  });

  it('abre e fecha todos os blocos, na ordem', () => {
    const marcos = linhasDe(resultado)
      .map((l) => l.reg)
      .filter((reg) => /^.(001|990)$/.test(reg) || reg === '0000' || reg === '9999');
    assert.deepEqual(marcos, [
      '0000',
      '0001',
      '0990',
      'B001',
      'B990',
      'C001',
      'C990',
      'D001',
      'D990',
      'E001',
      'E990',
      'G001',
      'G990',
      'H001',
      'H990',
      'K001',
      'K990',
      '1001',
      '1990',
      '9001',
      '9990',
      '9999'
    ]);
  });

  it('traz a contagem esperada de cada registro', () => {
    assert.deepEqual(resultado.resumo.contagemPorRegistro, {
      '0000': 1,
      '0001': 1,
      '0005': 1,
      '0100': 1,
      '0150': 6,
      '0190': 3,
      '0200': 4,
      '0220': 1,
      '0990': 1,
      B001: 1,
      B990: 1,
      C001: 1,
      C100: 10,
      C170: 4,
      C190: 13,
      C191: 7,
      C990: 1,
      D001: 1,
      D990: 1,
      E001: 1,
      E100: 1,
      E110: 1,
      E111: 2,
      E116: 2,
      E990: 1,
      G001: 1,
      G990: 1,
      H001: 1,
      H005: 1,
      H010: 2,
      H990: 1,
      K001: 1,
      K990: 1,
      '1001': 1,
      '1010': 1,
      '1601': 2,
      '1990': 1,
      '9001': 1,
      '9900': 41,
      '9990': 1,
      '9999': 1
    });
    assert.equal(resultado.resumo.totalLinhas, 125);
  });

  it('fecha a apuracao: debitos das saidas, creditos das entradas e o adicional do FECOEP', () => {
    // debitos: cupom 1 (40,00) + cupom 4 (1.000,00) + cupom 5 (18,00) + NF-e 10 (20,00);
    //          o cancelado nao entra
    // creditos: compra 1001 (200,00) + item 2102 da compra 2001 (60,00)
    // saldo devedor: 1.078,00 - 260,00 - 50,00 = 768,00
    // FECOEP: FCP das saidas 53,90 - FCP creditado 10,00 = 43,90
    assert.deepEqual(textoDe(resultado, 'E110'), [
      '|E110|1078,00|0,00|0,00|0,00|260,00|0,00|0,00|0,00|50,00|768,00|43,90|724,10|0,00|43,90|'
    ]);
    assert.deepEqual(textoDe(resultado, 'E111'), [
      '|E111|AL040001||43,90|0|',
      '|E111|AL050001||43,90|0|'
    ]);
    assert.deepEqual(textoDe(resultado, 'E116'), [
      '|E116|000|724,10|10022027|TESTE-ICMS|||||012027|',
      '|E116|006|43,90|10022027|5005-9|||||012027|'
    ]);
    // A venda com base reduzida leva o valor nao tributado no VL_RED_BC.
    assert.ok(
      textoDe(resultado, 'C190').includes(
        '|C190|020|5102|20,00|100,00|90,00|18,00|0,00|0,00|10,00|0,00||'
      )
    );
    assert.equal(resultado.resumo.versaoLeiaute, '021');
    assert.equal(resultado.resumo.versaoMatrizCredito, '2026.12.14-1');
  });

  it('devolve os avisos do mes sem bloquear', () => {
    assert.deepEqual(resultado.avisos.map((a) => a.codigo).sort(), [
      'CREDITO_NAO_APROVEITADO',
      'CREDITO_NAO_APROVEITADO',
      'ICMS_ANTECIPADO_NAO_ESCRITURADO'
    ]);
    // Avisos de credito: fornecedor do Simples e devolucao de venda; a ST retida nao gera aviso.
    const mensagens = resultado.avisos.map((a) => a.mensagem).join(' | ');
    assert.match(mensagens, /Simples Nacional/);
    assert.match(mensagens, /Devolucao de venda \(CFOP 1202\)/);
  });

  it('a devolucao de venda emitida pela loja sai como entrada de emissao propria', () => {
    const linhas = linhasDe(resultado);
    const indice = linhas.findIndex((l) => l.reg === 'C100' && l.campos[6] === '11');
    assert.deepEqual(linhas[indice].campos.slice(0, 5), ['0', '0', '44555666000104', '55', '00']);
    assert.equal(linhas[indice + 1].reg, 'C190');
    assert.deepEqual(linhas[indice + 1].campos.slice(0, 6), [
      '040',
      '1202',
      '0,00',
      '30,00',
      '0,00',
      '0,00'
    ]);
    // Fica entre as entradas: o primeiro C100 de saida vem depois.
    assert.ok(indice < linhas.findIndex((l) => l.reg === 'C100' && l.campos[0] === '1'));
  });

  it('nao usa C170 em documento de emissao propria', () => {
    const linhas = linhasDe(resultado);
    let proprio = false;
    for (const linha of linhas) {
      if (linha.reg === 'C100') proprio = linha.campos[1] === '0';
      assert.ok(!(linha.reg === 'C170' && proprio));
    }
  });
});
