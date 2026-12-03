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
import { produtoSchema } from '@nfe/domain/schemas/produto-schema';
import { generateTestCertificate } from '../../helpers/generate-test-certificate';

const schemasDir = resolve(__dirname, '..', '..', '..', 'schemas');

const itemBase: ProdutoProps = {
  numero: 1,
  codigo: 'CX001',
  descricao: 'Caixa com 12 unidades',
  ncm: '61091000',
  cfop: '5102',
  unidade: 'CX',
  quantidade: 1,
  valorUnitario: 120,
  valorTotal: 120,
  icms: { origem: 0, cst: '00', baseCalculo: 120, aliquota: 17, valor: 20.4 },
  pis: { cst: '01', baseCalculo: 120, aliquota: 1.65, valor: 1.98 },
  cofins: { cst: '01', baseCalculo: 120, aliquota: 7.6, valor: 9.12 }
};

function nfeCom(produto: Partial<ProdutoProps>): NFeProps {
  return {
    identificacao: {
      naturezaOperacao: 'Venda de producao do estabelecimento',
      tipoOperacao: 1,
      destinoOperacao: 1,
      finalidade: 1,
      consumidorFinal: 1,
      presencaComprador: 1,
      uf: 'MT',
      municipio: '5103403',
      serie: 1,
      numero: 1,
      dataEmissao: new Date('2026-04-28T10:00:00')
    },
    emitente: {
      cnpj: '11222333000181',
      razaoSocial: 'Empresa Teste Ltda',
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
    destinatario: {
      cpf: '52998224725',
      nome: 'Raphael Serafim',
      indicadorIE: 9,
      endereco: {
        logradouro: 'Av. do CPA',
        numero: '500',
        bairro: 'Centro',
        codigoMunicipio: '5103403',
        municipio: 'Cuiaba',
        uf: 'MT',
        cep: '78050970'
      }
    },
    produtos: [{ ...itemBase, ...produto }],
    transporte: { modalidadeFrete: 9 },
    pagamento: { pagamentos: [{ formaPagamento: '01', valor: 120 }] }
  };
}

describe('DefaultXmlBuilder — unidade tributavel (R10)', () => {
  const builder = new DefaultXmlBuilder();
  const validator = new XsdSchemaValidator({ schemasDir });
  const signer = new DefaultXmlSigner();
  let cert: CertificateData;

  function validar(nfe: NFeProps): string {
    const xml = builder.build(nfe);
    const result = validator.validate(signer.sign(xml, cert));

    assert.deepEqual(result.errors, []);
    assert.equal(result.valid, true);

    return xml;
  }

  before(async () => {
    const { pfx, password } = generateTestCertificate();
    cert = await new A1CertificateProvider(pfx, password).load();
  });

  it('mantem uTrib/qTrib/vUnTrib iguais ao comercial quando ausentes (sem breaking change)', () => {
    const xml = validar(nfeCom({}));

    assert.ok(xml.includes('<uCom>CX</uCom><qCom>1.0000</qCom>'));
    assert.ok(xml.includes('<uTrib>CX</uTrib>'));
    assert.ok(xml.includes('<qTrib>1.0000</qTrib>'));
    assert.ok(xml.includes('<vUnTrib>120.0000000000</vUnTrib>'));
  });

  it('emite uTrib/qTrib distintos com vUnTrib coerente (vProd / qTrib)', () => {
    const xml = validar(
      nfeCom({ unidadeTributavel: 'UN', quantidadeTributavel: 12 })
    );

    assert.ok(xml.includes('<uCom>CX</uCom><qCom>1.0000</qCom>'));
    assert.ok(xml.includes('<vUnCom>120.0000000000</vUnCom>'));
    assert.ok(xml.includes('<uTrib>UN</uTrib>'));
    assert.ok(xml.includes('<qTrib>12.0000</qTrib>'));
    // 120 / 12 = 10 por unidade tributavel.
    assert.ok(xml.includes('<vUnTrib>10.0000000000</vUnTrib>'));
  });

  it('aceita vUnTrib explicito quando informado', () => {
    const xml = validar(
      nfeCom({
        unidadeTributavel: 'KG',
        quantidadeTributavel: 2.5,
        valorUnitarioTributavel: 48
      })
    );

    assert.ok(xml.includes('<uTrib>KG</uTrib>'));
    assert.ok(xml.includes('<qTrib>2.5000</qTrib>'));
    assert.ok(xml.includes('<vUnTrib>48.0000000000</vUnTrib>'));
  });

  it('rejeita quantidadeTributavel zerada no schema', () => {
    const parsed = produtoSchema.safeParse({ ...itemBase, quantidadeTributavel: 0 });

    assert.equal(parsed.success, false);
  });
});
