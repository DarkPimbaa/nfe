import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { DefaultXmlBuilder } from '@nfe/infra/xml/DefaultXmlBuilder';
import { DefaultXmlSigner } from '@nfe/infra/xml/DefaultXmlSigner';
import { A1CertificateProvider } from '@nfe/infra/certificate/A1CertificateProvider';
import { XsdSchemaValidator } from '@nfe/infra/schema/XsdSchemaValidator';
import { CertificateData } from '@nfe/contracts/CertificateProvider';
import { NFeProps } from '@nfe/domain/entities/NFe';
import { ProdutoProps } from '@nfe/domain/entities/Produto';
import { nfeSchema } from '@nfe/domain/schemas/nfe-schema';
import { validarTotais } from '@nfe/infra/xml/builders/total-groups';
import { generateTestCertificate } from '../../helpers/generate-test-certificate';

/**
 * Conferencia das validacoes que entram em producao em 14/12/2026
 * (NT 2026.005 Simples/IBS-CBS, NT 2026.006 vinculacao de pagamento,
 * NT 2026.008 valor liquido e NT 2026.002 v1.11 NFC-e referenciada).
 *
 * O foco e arredondamento: todo total tem que ser a soma dos itens como saem
 * impressos no XML.
 */

const schemasDir = resolve(__dirname, '..', '..', '..', 'schemas');

function nfe(
  produtos: ProdutoProps[],
  extra: {
    crt?: 1 | 2 | 3 | 4;
    modelo?: '55' | '65';
    identificacao?: Partial<NFeProps['identificacao']>;
    raiz?: Partial<NFeProps>;
  } = {}
): NFeProps {
  const total = produtos.reduce((s, p) => s + p.valorTotal - (p.valorDesconto ?? 0), 0);
  return {
    identificacao: {
      naturezaOperacao: 'Venda de mercadoria',
      tipoOperacao: 1,
      destinoOperacao: 1,
      finalidade: 1,
      consumidorFinal: 1,
      presencaComprador: 1,
      uf: 'MT',
      municipio: '5103403',
      serie: 1,
      numero: 1,
      dataEmissao: new Date('2026-12-14T10:00:00'),
      ...(extra.modelo ? { modelo: extra.modelo } : {}),
      ...extra.identificacao
    },
    emitente: {
      cnpj: '11222333000181',
      razaoSocial: 'Empresa Teste Ltda',
      inscricaoEstadual: '111111111111',
      regimeTributario: extra.crt ?? 3,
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
    ...(extra.modelo === '65'
      ? {}
      : {
          destinatario: {
            cpf: '52998224725',
            nome: 'Cliente Teste',
            indicadorIE: 9,
            endereco: {
              logradouro: 'Rua A',
              numero: '1',
              bairro: 'Centro',
              codigoMunicipio: '5103403',
              municipio: 'Cuiaba',
              uf: 'MT',
              cep: '78005000'
            }
          }
        }),
    produtos,
    transporte: { modalidadeFrete: 9 },
    pagamento: { pagamentos: [{ formaPagamento: '01', valor: Math.round(total * 100) / 100 }] },
    ...extra.raiz
  } as NFeProps;
}

/** Item base de `preco` x `qtd`; o chamador completa os impostos. */
function item(numero: number, preco: number, qtd = 1): ProdutoProps {
  const valorTotal = Math.round(preco * qtd * 100) / 100;
  return {
    numero,
    codigo: `P${numero}`,
    descricao: `Produto ${numero}`,
    ncm: '61091000',
    cfop: '5102',
    unidade: 'UN',
    quantidade: qtd,
    valorUnitario: preco,
    valorTotal,
    icms: { origem: 0, cst: '00', baseCalculo: valorTotal, aliquota: 19, valor: (valorTotal * 19) / 100 },
    pis: { cst: '01', baseCalculo: valorTotal, aliquota: 1.65, valor: (valorTotal * 1.65) / 100 },
    cofins: { cst: '01', baseCalculo: valorTotal, aliquota: 7.6, valor: (valorTotal * 7.6) / 100 }
  };
}

const simples = (p: ProdutoProps): ProdutoProps => ({
  ...p,
  icms: { origem: 0, csosn: '102' },
  pis: { cst: '49' },
  cofins: { cst: '49' }
});

/** Trecho dos itens (antes do bloco `total`). */
const dets = (xml: string): string => xml.slice(0, xml.indexOf('<total>'));

/** Soma em centavos as ocorrencias de `<nome>` dentro de cada `<grupo>` dos itens. */
function somaItens(xml: string, nome: string, grupo: string): string {
  const blocos = [...dets(xml).matchAll(new RegExp(`<${grupo}>.*?</${grupo}>`, 'gs'))];
  let centavos = 0;
  for (const b of blocos) {
    // So a primeira ocorrencia direta: vIBS/vCBS aparecem tambem em subgrupos.
    const m = b[0].match(new RegExp(`<${nome}>([0-9.]+)</${nome}>`));
    if (m) centavos += Math.round(Number(m[1]) * 100);
  }
  return (centavos / 100).toFixed(2);
}

function doTotal(xml: string, grupo: string, nome: string): string {
  const ini = xml.indexOf(`<${grupo}>`, xml.indexOf('<total>'));
  const bloco = xml.slice(ini, xml.indexOf(`</${grupo}>`, ini));
  return bloco.match(new RegExp(`<${nome}>([0-9.]+)</${nome}>`))?.[1] ?? '(ausente)';
}

describe('Validacoes de 14/12/2026 — arredondamento e consistencia', () => {
  const builder = new DefaultXmlBuilder();
  const validator = new XsdSchemaValidator({ schemasDir });
  const signer = new DefaultXmlSigner();
  let cert: CertificateData;

  function validarXsd(xml: string): void {
    const result = validator.validate(signer.sign(xml, cert));
    assert.deepEqual(result.errors, []);
  }

  before(async () => {
    const { pfx, password } = generateTestCertificate();
    cert = await new A1CertificateProvider(pfx, password).load();
  });

  // ── 1) Simples Nacional com IBS/CBS nos itens ───────────────────────────
  describe('1) Simples Nacional: IBSCBSTot = soma dos itens', () => {
    // Formato que o servidor envia no cupom do Simples: so CBS, IBS zerado.
    const comCbs = (p: ProdutoProps, aliquota: number): ProdutoProps => ({
      ...simples(p),
      ibsCbs: { cst: '000', cClassTrib: '000001', pIBSUF: 0, pIBSMun: 0, pCBS: aliquota }
    });

    for (const [preco, n, aliq] of [
      [54.75, 3, 0.9],
      [33.25, 3, 0.9],
      [19.99, 7, 0.9],
      [0.55, 5, 0.9],
      [10.05, 9, 0.9]
    ] as const) {
      it(`NFC-e CRT 1, ${n} x ${preco.toFixed(2)}, CBS ${aliq}%: vCBS e vBCIBSCBS batem`, () => {
        const produtos = Array.from({ length: n }, (_, i) => comCbs(item(i + 1, preco), aliq));
        const xml = builder.build(nfe(produtos, { crt: 1, modelo: '65' }));

        assert.equal(doTotal(xml, 'gCBS', 'vCBS'), somaItens(xml, 'vCBS', 'gCBS'), 'vCBS');
        assert.equal(doTotal(xml, 'IBSCBSTot', 'vBCIBSCBS'), somaItens(xml, 'vBC', 'gIBSCBS'), 'vBC');
        assert.equal(doTotal(xml, 'gIBS', 'vIBS'), somaItens(xml, 'vIBS', 'gIBSCBS'), 'vIBS');
        // O total da nota nao muda com IBS/CBS em 2026.
        assert.equal(doTotal(xml, 'ICMSTot', 'vNF'), somaItens(xml, 'vProd', 'prod'), 'vNF');
      });
    }

    it('NF-e CRT 1 com IBS UF + municipio + CBS: todos os totais batem e passam no XSD', () => {
      const produtos = Array.from({ length: 3 }, (_, i) => ({
        ...simples(item(i + 1, 54.75)),
        ibsCbs: {
          cst: '000',
          cClassTrib: '000001',
          baseCalculo: 54.75,
          ibsUf: { aliquota: 0.1 },
          ibsMun: { aliquota: 0.05 },
          cbs: { aliquota: 0.9 }
        }
      })) as ProdutoProps[];
      const xml = builder.build(nfe(produtos, { crt: 1 }));

      assert.equal(doTotal(xml, 'gIBSUF', 'vIBSUF'), somaItens(xml, 'vIBSUF', 'gIBSUF'), 'vIBSUF');
      assert.equal(doTotal(xml, 'gIBSMun', 'vIBSMun'), somaItens(xml, 'vIBSMun', 'gIBSMun'), 'vIBSMun');
      assert.equal(doTotal(xml, 'gCBS', 'vCBS'), somaItens(xml, 'vCBS', 'gCBS'), 'vCBS');
      assert.equal(doTotal(xml, 'gIBS', 'vIBS'), somaItens(xml, 'vIBS', 'gIBSCBS'), 'vIBS total x itens');
      validarXsd(xml);
    });

    it('em cada item, vIBS = vIBSUF + vIBSMun como impressos', () => {
      // 0,5% + 0,5% sobre 1,00: cada ente da 0,005.
      const produtos = Array.from({ length: 4 }, (_, i) => ({
        ...simples(item(i + 1, 1)),
        ibsCbs: {
          cst: '000',
          cClassTrib: '000001',
          baseCalculo: 1,
          ibsUf: { aliquota: 0.5 },
          ibsMun: { aliquota: 0.5 },
          cbs: { aliquota: 0.9 }
        }
      })) as ProdutoProps[];
      const xml = builder.build(nfe(produtos, { crt: 1 }));

      for (const bloco of dets(xml).matchAll(/<gIBSCBS>.*?<\/gIBSCBS>/gs)) {
        const v = (n: string): number =>
          Math.round(Number(bloco[0].match(new RegExp(`<${n}>([0-9.]+)</${n}>`))?.[1]) * 100);
        assert.equal(v('vIBS'), v('vIBSUF') + v('vIBSMun'), 'vIBS do item');
      }
      const t = (g: string, n: string): number => Math.round(Number(doTotal(xml, g, n)) * 100);
      assert.equal(t('gIBS', 'vIBS'), t('gIBSUF', 'vIBSUF') + t('gIBSMun', 'vIBSMun'), 'vIBS do total');
    });

    it('lib ainda nao emite gTribSN (regras W59h/i/j so valem com ele)', () => {
      const xml = builder.build(nfe([comCbs(item(1, 10), 0.9)], { crt: 1, modelo: '65' }));
      assert.ok(!xml.includes('gTribSN'));
      assert.ok(!xml.includes('vIBSSN'));
    });
  });

  // ── 2) Valor liquido (NT 2026.008) ───────────────────────────────────────
  describe('2) Valor liquido: vUnComLiq x qCom = vProdLiq e vProdLiqTot = soma', () => {
    const comLiquido = (p: ProdutoProps, unitLiq: number): ProdutoProps => ({
      ...p,
      valorUnitarioLiquido: unitLiq,
      valorProdutoLiquido: unitLiq * p.quantidade
    });

    it('item: vProdLiq impresso fecha com vUnComLiq x qCom (tolerancia 0,01)', () => {
      const produtos = [
        comLiquido(item(1, 33.25, 3), 27.4313),
        comLiquido(item(2, 19.99, 7), 16.4918),
        comLiquido(item(3, 0.55, 13), 0.4537)
      ];
      const xml = builder.build(nfe(produtos));

      for (const bloco of dets(xml).matchAll(/<prod>.*?<\/prod>/gs)) {
        const v = (n: string): number =>
          Number(bloco[0].match(new RegExp(`<${n}>([0-9.]+)</${n}>`))?.[1]);
        const esperado = v('vUnComLiq') * v('qCom');
        assert.ok(
          Math.abs(v('vProdLiq') - esperado) <= 0.01 + 1e-9,
          `vProdLiq ${v('vProdLiq')} x ${esperado}`
        );
      }
      validarXsd(xml);
    });

    it('total: vProdLiqTot = soma dos vProdLiq impressos (valores quebrados)', () => {
      // Liquido cru de cada item: 27,4313 x 1 = 27,4313 -> impresso 27,43.
      const produtos = Array.from({ length: 3 }, (_, i) => comLiquido(item(i + 1, 33.25), 27.4363));
      const xml = builder.build(nfe(produtos));

      const tot = xml.slice(xml.indexOf('<total>'));
      const vProdLiqTot = tot.match(/<vProdLiqTot>([0-9.]+)<\/vProdLiqTot>/)?.[1] ?? '(ausente)';
      assert.equal(vProdLiqTot, somaItens(xml, 'vProdLiq', 'prod'));
    });

    it('vProdLiqTot aparece sempre que algum item tem vProdLiq (W01a-10)', () => {
      const xml = builder.build(nfe([comLiquido(item(1, 10), 8), item(2, 10)]));
      assert.ok(xml.slice(xml.indexOf('<total>')).includes('<vProdLiqTot>8.00</vProdLiqTot>'));
    });

    it('sem os campos, nada de valor liquido sai no XML (o que o servidor envia hoje)', () => {
      const xml = builder.build(nfe([item(1, 10), item(2, 20)]));
      assert.ok(!/<vUnComLiq>|<vProdLiq>|<vProdLiqTot>/.test(xml));
      assert.deepEqual(validarTotais(nfe([item(1, 10), item(2, 20)])), []);
    });

    it('total geral: vNF = soma dos vProd - vDesc, com desconto rateado quebrado', () => {
      const produtos = [
        { ...item(1, 33.33), valorDesconto: 3.34 },
        { ...item(2, 33.33), valorDesconto: 3.33 },
        { ...item(3, 33.34), valorDesconto: 3.33 }
      ];
      const xml = builder.build(nfe(produtos));
      assert.equal(doTotal(xml, 'ICMSTot', 'vProd'), '100.00');
      assert.equal(doTotal(xml, 'ICMSTot', 'vDesc'), '10.00');
      assert.equal(doTotal(xml, 'ICMSTot', 'vNF'), '90.00');
      validarXsd(xml);
    });
  });

  // ── 3) Vinculacao de pagamento (NT 2026.006) ─────────────────────────────
  describe('3) Vinculacao de pagamento', () => {
    it('grupo gPgtoVinc nunca e emitido (uso opcional em 2026)', () => {
      const xml = builder.build(
        nfe([item(1, 100)], {
          raiz: {
            pagamento: {
              pagamentos: [
                {
                  formaPagamento: '17',
                  valor: 100,
                  tipoIntegracao: 1,
                  cnpjCredenciadora: '11222333000181',
                  cnpjRecebedor: '11222333000181',
                  idTerminalPagamento: 'TERM01'
                }
              ]
            }
          }
        })
      );
      assert.ok(!xml.includes('gPgtoVinc'));
      assert.ok(!xml.includes('tpMeioPgto'));
      validarXsd(xml);
    });

    it('soma dos vPag fecha com o vNF', () => {
      const produtos = [item(1, 33.33), item(2, 33.33), item(3, 33.34)];
      const xml = builder.build(
        nfe(produtos, {
          raiz: {
            pagamento: {
              pagamentos: [
                { formaPagamento: '01', valor: 40 },
                { formaPagamento: '17', valor: 60 }
              ]
            }
          }
        })
      );
      let centavos = 0;
      for (const m of xml.matchAll(/<vPag>([0-9.]+)<\/vPag>/g)) centavos += Math.round(Number(m[1]) * 100);
      assert.equal((centavos / 100).toFixed(2), doTotal(xml, 'ICMSTot', 'vNF'));
    });
  });

  // ── 4) ICMS previsto no pagamento antecipado nao vai em NFC-e ────────────
  describe('4) ICMSPrevistoPagtoAntecip fora da NFC-e (NB01-10)', () => {
    const antecipado = (p: ProdutoProps): ProdutoProps =>
      ({
        ...p,
        icms: { origem: 0, cst: '00', pagamentoAntecipado: { valorPrevisto: 12.5 } }
      }) as ProdutoProps;

    it('modelo 65 com pagamentoAntecipado e barrado pela validacao da lib', () => {
      const r = nfeSchema.safeParse(nfe([antecipado(item(1, 100))], { modelo: '65' }));
      assert.equal(r.success, false, 'a lib aceitou o grupo em NFC-e');
    });

    it('modelo 65 sem pagamentoAntecipado nao emite o grupo', () => {
      const xml = builder.build(nfe([simples(item(1, 100))], { crt: 1, modelo: '65' }));
      assert.ok(!xml.includes('ICMSPrevistoPagtoAntecip'));
    });
  });

  // ── 5) NF-e que referencia NFC-e (NT 2026.002 v1.11) ─────────────────────
  describe('5) NF-e 55 referenciando chave de NFC-e 65 (BA02-35, Rej. 679)', () => {
    /** Chave de 44 digitos com DV valido para o modelo pedido. */
    function chave(modelo: '55' | '65'): string {
      // cUF + AAMM + CNPJ + mod + serie + nNF + tpEmis + cNF (43 digitos).
      const base = `51261211222333000181${modelo}001000000123100000012`;
      let peso = 2;
      let soma = 0;
      for (let i = base.length - 1; i >= 0; i--) {
        soma += Number(base[i]) * peso;
        peso = peso === 9 ? 2 : peso + 1;
      }
      const resto = soma % 11;
      return base + (resto < 2 ? 0 : 11 - resto);
    }
    const comRef = (finalidade: 1 | 2 | 4, modelo: '55' | '65', tipoOperacao: 0 | 1 = 1): NFeProps =>
      nfe([{ ...item(1, 100), cfop: finalidade === 4 ? '1202' : '5102' }], {
        identificacao: {
          finalidade,
          tipoOperacao,
          notasReferenciadas: [{ tipo: 'nfe', chaveAcesso: chave(modelo) }]
        }
      });

    it('a chave de teste tem o modelo na posicao certa', () => {
      assert.equal(chave('65').slice(20, 22), '65');
      assert.equal(chave('65').length, 44);
    });

    it('venda comum (finNFe 1, saida) referenciando NFC-e e barrada', () => {
      const r = nfeSchema.safeParse(comRef(1, '65'));
      assert.equal(r.success, false, 'a lib aceitou NF-e de venda referenciando NFC-e');
    });

    it('devolucao (finNFe 4, entrada) referenciando NFC-e passa', () => {
      const r = nfeSchema.safeParse(comRef(4, '65', 0));
      assert.deepEqual(r.success ? [] : r.error.issues.map((i) => i.message), []);
    });

    it('complementar (finNFe 2) referenciando NFC-e passa', () => {
      const r = nfeSchema.safeParse(comRef(2, '65'));
      assert.deepEqual(r.success ? [] : r.error.issues.map((i) => i.message), []);
    });

    it('venda comum referenciando outra NF-e 55 continua passando', () => {
      const r = nfeSchema.safeParse(comRef(1, '55'));
      assert.deepEqual(r.success ? [] : r.error.issues.map((i) => i.message), []);
    });
  });
});
