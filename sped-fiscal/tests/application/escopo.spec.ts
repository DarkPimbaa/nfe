import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EntradaEfdProps, gerarEfdIcmsIpi } from '@sped/index';
import { COMPRA_TRIBUTADA, ISENTO, TRIBUTADO, compra, cupom, venda } from '../helpers/cenarios';
import { codigos, entradaBase, ficha, gerar } from '../helpers/entrada';
import { FORNECEDOR_AL, LOJA } from '../helpers/xml';

const P1 = ficha('P1', { fatoresConversao: [{ unidade: 'CX', fator: '12' }] });
const ITEM = { ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' };

function comEmitente(extra: Partial<EntradaEfdProps['emitente']>): EntradaEfdProps {
  const base = entradaBase();
  return { ...base, emitente: { ...base.emitente, ...extra } };
}

describe('recusa em vez de arquivo marcado', () => {
  it('periodo de 2026 e recusado', () => {
    const r = gerar(
      entradaBase({ periodo: { dataInicial: '2026-12-01', dataFinal: '2026-12-31' } })
    );
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['PERIODO_ANTERIOR_A_2027']);
    assert.equal(r.resumo.versaoLeiaute, null);
    assert.equal(r.resumo.totalLinhas, 0);
  });

  it('periodo de 2028 e recusado enquanto a tabela nao tiver o leiaute', () => {
    const r = gerar(
      entradaBase({ periodo: { dataInicial: '2028-01-01', dataFinal: '2028-01-31' } })
    );
    assert.deepEqual(codigos(r), ['LEIAUTE_SEM_VERSAO']);
  });

  it('periodo que nao e um mes civil completo e recusado', () => {
    const parcial = gerar(
      entradaBase({ periodo: { dataInicial: '2027-01-10', dataFinal: '2027-01-31' } })
    );
    assert.deepEqual(codigos(parcial), ['PERIODO_INVALIDO']);
    const doisMeses = gerar(
      entradaBase({ periodo: { dataInicial: '2027-01-01', dataFinal: '2027-02-28' } })
    );
    assert.deepEqual(codigos(doisMeses), ['PERIODO_INVALIDO']);
    const invalida = gerar(
      entradaBase({ periodo: { dataInicial: '2027-02-01', dataFinal: '2027-02-30' } })
    );
    assert.deepEqual(codigos(invalida), ['PERIODO_INVALIDO']);
  });

  it('perfil, atividade, regime e UF fora do escopo sao recusados', () => {
    assert.deepEqual(codigos(gerar(entradaBase({ perfil: 'B' }))), ['PERFIL_FORA_DO_ESCOPO']);
    assert.deepEqual(codigos(gerar(entradaBase({ atividade: 'industrial' }))), [
      'ATIVIDADE_FORA_DO_ESCOPO'
    ]);
    assert.deepEqual(codigos(gerar(comEmitente({ crt: '4' }))), ['REGIME_FORA_DO_ESCOPO']);
    assert.deepEqual(codigos(gerar(comEmitente({ uf: 'MT' }))), ['UF_SEM_TABELA']);
  });

  it('Bloco D sem a declaracao do periodo bloqueia', () => {
    const r = gerar(entradaBase({ declaracaoBlocoD: undefined }));
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['BLOCO_D_SEM_DECLARACAO']);
  });

  it('Bloco D nao escriturado pelo gerador: gera com D001 sem dados e avisa o contador', () => {
    const r = gerar(
      entradaBase({
        declaracaoBlocoD: {
          naoEscrituradoPeloGerador: true,
          fonte: 'Decisao do responsavel em 18/12/2026'
        }
      })
    );
    assert.notEqual(r.arquivo, null);
    assert.deepEqual(codigos(r), []);
    const aviso = r.avisos.find((a) => a.codigo === 'BLOCO_D_NAO_ESCRITURADO');
    assert.ok(aviso);
    assert.equal(aviso.registro, 'D001');
    assert.equal(aviso.fonte, 'Decisao do responsavel em 18/12/2026');
    assert.match(aviso.mensagem, /CT-e/);
    assert.match(r.arquivo!.texto, /\|D001\|1\|/);
  });

  it('entrada fora do contrato volta como bloqueante, sem lancar', () => {
    const quebrada = { ...entradaBase(), saldoCredorAnteriorCentavos: 10.5, finalidade: 'x' };
    const r = gerarEfdIcmsIpi(quebrada as unknown as EntradaEfdProps);
    assert.equal(r.arquivo, null);
    assert.deepEqual([...new Set(codigos(r))], ['ENTRADA_INVALIDA']);
    assert.ok(r.bloqueantes.some((b) => b.mensagem.startsWith('saldoCredorAnteriorCentavos')));
    assert.ok(r.bloqueantes.some((b) => b.mensagem.startsWith('finalidade')));
  });

  it('lista todas as pendencias de uma vez', () => {
    const r = gerar(
      entradaBase({
        contabilista: undefined,
        declaracaoBlocoD: undefined,
        respostas1010: undefined
      })
    );
    assert.deepEqual(codigos(r), [
      'CONTABILISTA_AUSENTE',
      'BLOCO_D_SEM_DECLARACAO',
      'RESPOSTA_DO_1010_AUSENTE'
    ]);
  });

  it('nota de homologacao bloqueia', () => {
    const r = gerar(entradaBase({ saidas: [cupom(1, [ISENTO], { tpAmb: '2' })] }));
    assert.deepEqual(codigos(r), ['NOTA_DE_HOMOLOGACAO']);
    const entrada = gerar(
      entradaBase({ entradas: [compra(1, [ITEM], FORNECEDOR_AL, { tpAmb: '2' })], itens: [P1] })
    );
    assert.deepEqual(codigos(entrada), ['NOTA_DE_HOMOLOGACAO']);
  });

  it('XML ilegivel ou sem autorizacao bloqueia', () => {
    const ilegivel = gerar(
      entradaBase({ saidas: [{ xml: '<nfe>quebrado', situacao: 'autorizada' }] })
    );
    assert.deepEqual(codigos(ilegivel), ['XML_ILEGIVEL']);
    assert.equal(ilegivel.bloqueantes[0].referencia, 'saidas[0]');
    const semProtocolo = gerar(entradaBase({ saidas: [cupom(1, [ISENTO], { cStat: null })] }));
    assert.deepEqual(codigos(semProtocolo), ['NOTA_SEM_AUTORIZACAO']);
    const denegada = gerar(entradaBase({ saidas: [cupom(1, [ISENTO], { cStat: '110' })] }));
    assert.deepEqual(codigos(denegada), ['NOTA_SEM_AUTORIZACAO']);
  });

  it('operacoes de saida que o gerador nao sabe apurar bloqueiam', () => {
    const casos: Array<[string, ReturnType<typeof venda>]> = [
      [
        'ST_RETIDA_NA_SAIDA',
        venda(1, [{ ...TRIBUTADO, cfop: '5403', cst: '10', vBCST: 15000, vICMSST: 900 }])
      ],
      ['DIFAL_DE_SAIDA', venda(2, [{ ...TRIBUTADO, cfop: '6108', difal: true }], { idDest: '2' })],
      ['IMPORTACAO_OU_EXPORTACAO', venda(3, [{ ...ISENTO, cfop: '7102' }], { idDest: '3' })],
      ['IPI_NA_SAIDA', venda(4, [{ ...TRIBUTADO, vIPI: 500 }])],
      ['EMITENTE_DO_SIMPLES', venda(5, [{ cfop: '5102', vProd: 1000, csosn: '102' }])],
      ['FINALIDADE_FORA_DO_ESCOPO', venda(6, [TRIBUTADO], { finNFe: '2' })],
      ['NOTA_PROPRIA_DE_ENTRADA', venda(7, [{ ...TRIBUTADO, cfop: '5102' }], { tpNF: '0' })],
      ['ICMS_DESONERADO_SEM_REGRA', venda(8, [{ ...ISENTO, vICMSDeson: 300 }])],
      ['CST_SEM_REGRA_NA_SAIDA', venda(9, [{ ...ISENTO, cst: '61' }])],
      ['CFOP_INVALIDO_NA_SAIDA', cupom(10, [{ ...TRIBUTADO, cfop: '6102' }])],
      ['FCP_INCOMPATIVEL_COM_O_CST', cupom(11, [{ ...ISENTO, vFCP: 10 }])]
    ];
    for (const [codigo, saida] of casos) {
      const r = gerar(entradaBase({ saidas: [saida] }));
      assert.equal(r.arquivo, null, codigo);
      assert.ok(codigos(r).includes(codigo), `${codigo}: ${codigos(r).join(', ')}`);
    }
  });

  it('nota de outro emitente, fora do periodo ou repetida bloqueia', () => {
    const outro = gerar(entradaBase({ saidas: [cupom(1, [ISENTO], { emit: FORNECEDOR_AL })] }));
    assert.deepEqual(codigos(outro), ['EMITENTE_DIFERENTE_DO_DECLARANTE']);
    const fora = gerar(entradaBase({ saidas: [cupom(1, [ISENTO], { data: '2027-02-01' })] }));
    assert.deepEqual(codigos(fora), ['DOCUMENTO_FORA_DO_PERIODO']);
    const repetida = gerar(entradaBase({ saidas: [cupom(1, [ISENTO]), cupom(1, [ISENTO])] }));
    assert.deepEqual(codigos(repetida), ['DOCUMENTO_REPETIDO']);
  });

  it('entrada com destinatario errado, data fora do periodo ou anterior a emissao bloqueia', () => {
    const outroDestino = gerar(
      entradaBase({
        entradas: [compra(1, [ITEM], FORNECEDOR_AL, { dest: { ...LOJA, cnpj: '99888777000166' } })],
        itens: [P1]
      })
    );
    assert.deepEqual(codigos(outroDestino), ['DESTINATARIO_DIFERENTE_DO_DECLARANTE']);
    const fora = gerar(
      entradaBase({ entradas: [compra(1, [ITEM], FORNECEDOR_AL, {}, '2027-02-01')], itens: [P1] })
    );
    assert.deepEqual(codigos(fora), ['DOCUMENTO_FORA_DO_PERIODO']);
    const antes = gerar(
      entradaBase({
        entradas: [compra(1, [ITEM], FORNECEDOR_AL, { data: '2027-01-20' }, '2027-01-05')],
        itens: [P1]
      })
    );
    assert.deepEqual(codigos(antes), ['DATA_DE_ENTRADA_ANTERIOR_A_EMISSAO']);
  });

  it('nota emitida no mes anterior entra pela data de entrada', () => {
    const r = gerar(
      entradaBase({
        entradas: [compra(1, [ITEM], FORNECEDOR_AL, { data: '2026-12-28' }, '2027-01-04')],
        itens: [P1]
      })
    );
    assert.notEqual(r.arquivo, null);
  });

  it('com pendencia bloqueante nunca devolve arquivo, e os avisos continuam listados', () => {
    const r = gerar(
      entradaBase({
        declaracaoBlocoD: undefined,
        entradas: [
          compra(1, [
            { cfop: '5102', vProd: 100, cst: '40', codigoItem: 'P1', cfopEntrada: '1102' }
          ])
        ],
        itens: [ficha('P1')]
      })
    );
    assert.equal(r.arquivo, null);
    assert.deepEqual(codigos(r), ['BLOCO_D_SEM_DECLARACAO']);
    assert.deepEqual(
      r.avisos.map((a) => a.codigo),
      ['CREDITO_NAO_APROVEITADO']
    );
    assert.deepEqual(r.resumo.contagemPorRegistro, {});
  });
});
