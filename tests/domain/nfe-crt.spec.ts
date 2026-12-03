import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nfeSchema } from '@nfe/domain/schemas/nfe-schema';
import {
  errosCRT,
  mensagemLeigaRejeicao,
  REGRA_IBS_CBS_CRT4
} from '@nfe/domain/crt-regras';
import { DefaultXmlBuilder } from '@nfe/infra/xml/DefaultXmlBuilder';
import type { NFeProps } from '@nfe/domain/entities/NFe';

function baseNFe(over: {
  crt?: 1 | 2 | 3 | 4;
  modelo?: '55' | '65';
  destino?: 1 | 2 | 3;
  icms?: { cst?: string; csosn?: string };
}): NFeProps {
  const { crt = 4, modelo = '55', destino = 1, icms = { csosn: '102' } } = over;
  return {
    identificacao: {
      naturezaOperacao: 'Venda',
      tipoOperacao: 1,
      destinoOperacao: destino,
      finalidade: 1,
      consumidorFinal: 1,
      presencaComprador: 1,
      uf: 'MT',
      municipio: '5103403',
      serie: 1,
      numero: 1,
      modelo
    },
    emitente: {
      cnpj: '11222333000181',
      razaoSocial: 'MEI Teste Ltda',
      inscricaoEstadual: '111111111111',
      regimeTributario: crt,
      endereco: {
        logradouro: 'Rua Teste',
        numero: '100',
        bairro: 'Centro',
        codigoMunicipio: '5103403',
        municipio: 'Cuiaba',
        uf: 'MT',
        cep: '78005000'
      }
    },
    produtos: [
      {
        numero: 1,
        codigo: 'P1',
        descricao: 'Item',
        ncm: '61091000',
        cfop: '5102',
        unidade: 'UN',
        quantidade: 1,
        valorUnitario: 10,
        valorTotal: 10,
        icms: { origem: 0, ...icms },
        pis: { cst: '04' },
        cofins: { cst: '04' }
      }
    ],
    transporte: { modalidadeFrete: 9 },
    pagamento: { pagamentos: [{ formaPagamento: '01', valor: 10 }] }
  } as unknown as NFeProps;
}

describe('CRT x CST/CSOSN (590/591/782) + MEI', () => {
  it('CRT 4 + CSOSN 102 na NF-e (55) passa', () => {
    assert.deepEqual(errosCRT(baseNFe({ crt: 4, icms: { csosn: '102' } })), []);
  });

  it('CRT 4 + CSOSN 102 na NFC-e (65) passa', () => {
    assert.deepEqual(
      errosCRT(baseNFe({ crt: 4, modelo: '65', icms: { csosn: '102' } })),
      []
    );
  });

  it('CRT 4 + CSOSN 400 na NF-e passa, na NFC-e trava (782)', () => {
    assert.deepEqual(
      errosCRT(baseNFe({ crt: 4, modelo: '55', icms: { csosn: '400' } })),
      []
    );
    const erros65 = errosCRT(baseNFe({ crt: 4, modelo: '65', icms: { csosn: '400' } }));
    assert.equal(erros65.length, 1);
    assert.ok(erros65[0].includes('782'));
  });

  it('CRT 4 + CSOSN 101 trava (782)', () => {
    const erros = errosCRT(baseNFe({ crt: 4, icms: { csosn: '101' } }));
    assert.equal(erros.length, 1);
    assert.ok(erros[0].includes('782'));
  });

  it('CRT 4 + CST trava (590) com mensagem leiga', () => {
    const erros = errosCRT(baseNFe({ crt: 4, icms: { cst: '00' } }));
    assert.equal(erros.length, 1);
    assert.ok(erros[0].includes('590'));
    assert.ok(erros[0].toLowerCase().includes('contador'));
  });

  it('CRT 1 + CST trava (590)', () => {
    const erros = errosCRT(baseNFe({ crt: 1, icms: { cst: '00' } }));
    assert.equal(erros.length, 1);
    assert.ok(erros[0].includes('590'));
  });

  it('CRT 3 + CSOSN trava (591)', () => {
    const erros = errosCRT(baseNFe({ crt: 3, icms: { csosn: '102' } }));
    assert.equal(erros.length, 1);
    assert.ok(erros[0].includes('591'));
  });

  it('CRT 2 + CSOSN trava (591); CRT 2 + CST passa', () => {
    assert.ok(
      errosCRT(baseNFe({ crt: 2, icms: { csosn: '102' } }))[0].includes('591')
    );
    assert.deepEqual(errosCRT(baseNFe({ crt: 2, icms: { cst: '00' } })), []);
  });

  it('furos: CST + CSOSN juntos trava; sem nenhum trava', () => {
    const ambos = errosCRT(baseNFe({ crt: 4, icms: { cst: '00', csosn: '102' } }));
    assert.equal(ambos.length, 1);
    assert.ok(ambos[0].includes('590/591'));
    const nenhum4 = errosCRT(baseNFe({ crt: 4, icms: {} }));
    assert.equal(nenhum4.length, 1);
    assert.ok(nenhum4[0].includes('590'));
    const nenhum3 = errosCRT(baseNFe({ crt: 3, icms: {} }));
    assert.equal(nenhum3.length, 1);
    assert.ok(nenhum3[0].includes('591'));
  });

  it('excecao monofasica: CRT 1/4 + CST 02/61 passa (N12-20)', () => {
    assert.deepEqual(errosCRT(baseNFe({ crt: 1, icms: { cst: '02' } })), []);
    assert.deepEqual(errosCRT(baseNFe({ crt: 4, icms: { cst: '61' } })), []);
  });

  it('nfeSchema reprova CRT 4 + CST (Zod)', () => {
    const r = nfeSchema.safeParse(baseNFe({ crt: 4, icms: { cst: '00' } }));
    assert.equal(r.success, false);
  });

  it('regra IBS/CBS do CRT 4: MEI nao informa IBSCBS (NT 2026.005, vigencia confirmada)', () => {
    assert.ok(REGRA_IBS_CBS_CRT4.fonte.join(' ').includes('2026.005'));
    assert.ok(REGRA_IBS_CBS_CRT4.obrigatoriedade.includes('CONFIRMADA'));
    assert.ok(REGRA_IBS_CBS_CRT4.fonte.join(' ').includes('7/2026'));
  });

  it('CRT 4 + ibsCbs trava (NT 2026.005: MEI nao informa IBSCBS)', () => {
    const comIbs = baseNFe({ crt: 4, icms: { csosn: '102' } }) as unknown as Record<string, unknown>;
    (comIbs['produtos'] as Record<string, unknown>[])[0]['ibsCbs'] = {
      cst: '000',
      cClassTrib: '000001',
      ibsUf: { aliquota: 0.1 },
      ibsMun: { aliquota: 0 },
      cbs: { aliquota: 0.9 }
    };
    const erros = errosCRT(comIbs as never);
    assert.equal(erros.length, 1);
    assert.ok(erros[0].includes('2026.005'));
    const r = nfeSchema.safeParse(comIbs);
    assert.equal(r.success, false);
  });

  it('xml com CRT 4 + CSOSN gera <CRT>4</CRT> (55 e 65)', () => {
    const builder = new DefaultXmlBuilder();
    for (const modelo of ['55', '65'] as const) {
      const xml = builder.build(baseNFe({ crt: 4, modelo, icms: { csosn: '102' } }));
      assert.ok(xml.includes('<CRT>4</CRT>'));
      assert.ok(xml.includes('<CSOSN>102</CSOSN>'));
    }
  });

  it('mensagem leiga da rejeicao 481 orienta o contador', () => {
    const msg = mensagemLeigaRejeicao('481', 'CRT diverge do cadastro');
    assert.ok(msg.includes('481'));
    assert.ok(msg.toLowerCase().includes('contador'));
    assert.ok(msg.includes('NORMAL') || msg.toLowerCase().includes('normal'));
  });
});
