import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nfeSchema } from '@nfe/domain/schemas/nfe-schema';
import { errosContingencia } from '@nfe/domain/contingencia-regras';
import type { NFeProps } from '@nfe/domain/entities/NFe';

function base(extraId: Record<string, unknown> = {}, modelo: string = '65'): NFeProps {
  return {
    identificacao: {
      naturezaOperacao: 'Venda',
      tipoOperacao: 1,
      destinoOperacao: 1,
      finalidade: 1,
      consumidorFinal: 1,
      presencaComprador: 1,
      uf: 'MT',
      municipio: '5103403',
      serie: 1,
      numero: 1,
      modelo,
      ...extraId
    },
    emitente: {
      cnpj: '11222333000181',
      razaoSocial: 'Loja Varejo Ltda',
      inscricaoEstadual: '111111111111',
      regimeTributario: 3,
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
        codigo: 'PROD001',
        descricao: 'Refrigerante',
        ncm: '22021000',
        cfop: '5102',
        unidade: 'UN',
        quantidade: 1,
        valorUnitario: 10,
        valorTotal: 10,
        icms: { origem: 0, cst: '00', baseCalculo: 10, aliquota: 17, valor: 1.7 },
        pis: { cst: '01', baseCalculo: 10, aliquota: 1.65, valor: 0.17 },
        cofins: { cst: '01', baseCalculo: 10, aliquota: 7.6, valor: 0.76 }
      }
    ],
    transporte: { modalidadeFrete: 9 },
    pagamento: { pagamentos: [{ formaPagamento: '01', valor: 10 }] }
  } as unknown as NFeProps;
}

describe('errosContingencia - regras puras', () => {
  it('emissao normal sem dhCont/xJust passa', () => {
    assert.deepEqual(errosContingencia(base()), []);
  });

  it('tpEmis 9 sem dhCont/xJust falha', () => {
    const msgs = errosContingencia(base({ tipoEmissao: 9 }));
    assert.ok(msgs.some((m) => m.includes('dhCont')));
    assert.ok(msgs.some((m) => m.includes('xJust')));
  });

  it('tpEmis 9 com dhCont+xJust passa', () => {
    const n = base({
      tipoEmissao: 9,
      dataHoraContingencia: new Date('2026-04-28T10:00:00-03:00'),
      justificativaContingencia: 'SEFAZ indisponivel por mais de 30 minutos'
    });
    assert.deepEqual(errosContingencia(n), []);
  });

  it('tpEmis 9 so com dhCont falha pedindo xJust', () => {
    const n = base({
      tipoEmissao: 9,
      dataHoraContingencia: new Date('2026-04-28T10:00:00-03:00')
    });
    assert.ok(errosContingencia(n).some((m) => m.includes('xJust')));
  });

  it('xJust curta falha', () => {
    const n = base({
      tipoEmissao: 9,
      dataHoraContingencia: new Date('2026-04-28T10:00:00-03:00'),
      justificativaContingencia: 'curta'
    });
    assert.ok(errosContingencia(n).some((m) => m.includes('15 e 256')));
  });

  it('NFC-e com tpEmis 4 falha (so 1 ou 9)', () => {
    const n = base({
      tipoEmissao: 4,
      dataHoraContingencia: new Date('2026-04-28T10:00:00-03:00'),
      justificativaContingencia: 'SEFAZ indisponivel por mais de 30 minutos'
    });
    assert.ok(errosContingencia(n).some((m) => m.includes('1 (normal) ou 9')));
  });

  it('NF-e 55 com tpEmis 9 falha (exclusivo NFC-e)', () => {
    const n = base(
      {
        tipoEmissao: 9,
        dataHoraContingencia: new Date('2026-04-28T10:00:00-03:00'),
        justificativaContingencia: 'SEFAZ indisponivel por mais de 30 minutos'
      },
      '55'
    );
    assert.ok(errosContingencia(n).some((m) => m.includes('exclusivo da NFC-e')));
  });

  it('dhCont posterior a dhEmi falha', () => {
    const n = base({
      tipoEmissao: 9,
      dataEmissao: new Date('2026-04-28T10:00:00-03:00'),
      dataHoraContingencia: new Date('2026-04-28T11:00:00-03:00'),
      justificativaContingencia: 'SEFAZ indisponivel por mais de 30 minutos'
    });
    assert.ok(errosContingencia(n).some((m) => m.includes('posterior')));
  });

  it('emissao normal com dhCont/xJust falha', () => {
    const n = base({
      dataHoraContingencia: new Date('2026-04-28T10:00:00-03:00'),
      justificativaContingencia: 'SEFAZ indisponivel por mais de 30 minutos'
    });
    assert.ok(errosContingencia(n).some((m) => m.includes('tpEmis indica contingencia')));
  });
});

describe('errosContingencia - schema Zod', () => {
  it('tpEmis 9 valido passa no nfeSchema', () => {
    const r = nfeSchema.safeParse(
      base({
        tipoEmissao: 9,
        dataHoraContingencia: new Date('2026-04-28T10:00:00-03:00'),
        justificativaContingencia: 'SEFAZ indisponivel por mais de 30 minutos'
      })
    );
    assert.equal(r.success, true);
  });

  it('tpEmis 9 sem campos falha no nfeSchema', () => {
    const r = nfeSchema.safeParse(base({ tipoEmissao: 9 }));
    assert.equal(r.success, false);
    if (!r.success) {
      assert.ok(r.error.issues.some((i) => String(i.message).includes('dhCont')));
    }
  });

  it('modelo 55 com tpEmis 9 falha no nfeSchema', () => {
    const r = nfeSchema.safeParse(
      base(
        {
          tipoEmissao: 9,
          dataHoraContingencia: new Date('2026-04-28T10:00:00-03:00'),
          justificativaContingencia: 'SEFAZ indisponivel por mais de 30 minutos'
        },
        '55'
      )
    );
    assert.equal(r.success, false);
  });
});
