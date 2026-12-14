import { describe, it } from 'node:test';
import assert from 'node:assert';
import { produtoSchema } from '@nfe/domain/schemas/produto-schema';

const base = {
  numero: 1, codigo: 'P1', descricao: 'Item', ncm: '61091000', cfop: '5102',
  unidade: 'UN', quantidade: 1, valorUnitario: 10, valorTotal: 10,
  icms: { origem: 0, cst: '00', aliquota: 18, baseCalculo: 10, valor: 1.8 },
  pis: { cst: '01' }, cofins: { cst: '01' },
};

describe('produtoSchema IBS/CBS', () => {
  it('aceita produto sem ibsCbs (retrocompat)', () => {
    assert.doesNotThrow(() => produtoSchema.parse(base));
  });
  it('aceita produto com ibsCbs válido', () => {
    const withIbs = { ...base, ibsCbs: { cst: '000', cClassTrib: '000001', pIBSUF: 0.01, pIBSMun: 0, pCBS: 0.9 } };
    const parsed = produtoSchema.parse(withIbs);
    assert.strictEqual(parsed.ibsCbs.cst, '000');
    assert.strictEqual(parsed.ibsCbs.pCBS, 0.9);
  });
});

describe('produtoSchema IBS/CBS — monofasia (TMonofasia do PL 010h v1.03)', () => {
  const comMono = (monofasia: unknown): unknown => ({
    ...base,
    ibsCbs: { cst: '620', cClassTrib: '000003', monofasia }
  });

  it('aceita IBS e CBS ad rem', () => {
    const parsed = produtoSchema.parse(
      comMono({
        ibsAdRem: { padrao: { quantidade: 100, aliquota: 0.01, valor: 1 } },
        cbsAdRem: {
          retencao: { quantidade: 100, aliquota: 0.09, valor: 9 },
          retidoAnteriormente: { valor: 2 },
          diferencaBiocombustivel: { quantidade: 3, valor: 0.3 }
        },
        totalIbs: 1,
        totalCbs: 0
      })
    );

    assert.strictEqual(parsed.ibsCbs?.monofasia?.ibsAdRem?.padrao?.valor, 1);
    assert.strictEqual(parsed.ibsCbs?.monofasia?.cbsAdRem?.retidoAnteriormente?.valor, 2);
  });

  it('aceita ad valorem e mistura de ad valorem com ad rem entre tributos', () => {
    assert.doesNotThrow(() =>
      produtoSchema.parse(
        comMono({
          ibsAdValorem: {
            padrao: {
              baseCalculo: 100,
              aliquotaUf: 0.1,
              valorUf: 0.1,
              aliquotaMun: 0.05,
              valorMun: 0.05,
              valor: 0.15
            }
          },
          cbsAdRem: { padrao: { quantidade: 10, aliquota: 0.5, valor: 5 } },
          totalIbs: 0.15,
          totalCbs: 5
        })
      )
    );
  });

  it('recusa ad rem e ad valorem do mesmo tributo', () => {
    const ibs = produtoSchema.safeParse(
      comMono({
        ibsAdRem: { padrao: { quantidade: 1, aliquota: 1, valor: 1 } },
        ibsAdValorem: { retidoAnteriormente: { valor: 1 } },
        totalIbs: 1,
        totalCbs: 0
      })
    );
    assert.strictEqual(ibs.success, false);
    assert.match(JSON.stringify(ibs.error?.issues), /ibsAdRem ou ibsAdValorem/);

    const cbs = produtoSchema.safeParse(
      comMono({
        cbsAdRem: { padrao: { quantidade: 1, aliquota: 1, valor: 1 } },
        cbsAdValorem: { retidoAnteriormente: { valor: 1 } },
        totalIbs: 0,
        totalCbs: 1
      })
    );
    assert.strictEqual(cbs.success, false);
    assert.match(JSON.stringify(cbs.error?.issues), /cbsAdRem ou cbsAdValorem/);
  });

  it('recusa o formato anterior em vez de descartar os grupos', () => {
    const padraoAntigo = {
      quantidade: 100,
      aliquotaIbs: 0.01,
      aliquotaCbs: 0.09,
      valorIbs: 1,
      valorCbs: 9
    };
    const casos: Record<string, unknown> = {
      padrao: padraoAntigo,
      retencao: padraoAntigo,
      retidoAnteriormente: padraoAntigo,
      diferimento: { percentualIbs: 50, valorIbs: 0.5, percentualCbs: 50, valorCbs: 4.5 }
    };

    for (const [chave, valor] of Object.entries(casos)) {
      const r = produtoSchema.safeParse(comMono({ [chave]: valor, totalIbs: 1, totalCbs: 9 }));
      assert.strictEqual(r.success, false, chave);
      const issue = r.error?.issues.find((i) => i.code === 'unrecognized_keys');
      assert.ok(issue, chave);
      assert.deepStrictEqual(issue.path, ['ibsCbs', 'monofasia']);
      assert.match(JSON.stringify(issue), new RegExp(chave));
    }
  });

  it('exige os dois totais do item', () => {
    const r = produtoSchema.safeParse(
      comMono({ ibsAdRem: { padrao: { quantidade: 1, aliquota: 1, valor: 1 } } })
    );
    assert.strictEqual(r.success, false);
  });
});
