import { describe, it } from 'node:test';
import assert from 'node:assert';
import { GerarContingenciaUseCase } from '@nfe/application/use-cases/GerarContingenciaUseCase';
import { NFeProps } from '@nfe/domain/entities/NFe';
import type { CertificateData } from '@nfe/contracts/CertificateProvider';

const mockCert: CertificateData = {
  pfx: Buffer.from('mock'),
  password: 'mock',
  notAfter: new Date('2030-01-01'),
  privateKey: 'mock-key',
  certPem: 'mock-cert'
};

const dhCont = new Date('2026-04-28T09:55:00-03:00');

function nfceContingencia(): NFeProps {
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
      modelo: '65',
      ambiente: 2,
      tipoEmissao: 9,
      dataEmissao: new Date('2026-04-28T10:00:00-03:00'),
      dataHoraContingencia: dhCont,
      justificativaContingencia: 'SEFAZ indisponivel por mais de 30 minutos'
    },
    emitente: {
      cnpj: '11222333000181',
      razaoSocial: 'Empresa Teste',
      inscricaoEstadual: '131234567',
      regimeTributario: 1,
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
        codigo: '001',
        descricao: 'Produto',
        ncm: '61091000',
        cfop: '5102',
        unidade: 'UN',
        quantidade: 1,
        valorUnitario: 10.0,
        valorTotal: 10.0,
        icms: { origem: 0, csosn: '102' },
        pis: { cst: '49' },
        cofins: { cst: '49' }
      }
    ],
    transporte: { modalidadeFrete: 9 },
    pagamento: { pagamentos: [{ formaPagamento: '01', valor: 10.0 }] }
  };
}

function createMocks(): {
  build: (nfe: NFeProps) => string;
  sign: (xml: string) => string;
} {
  return {
    build: (): string =>
      '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
      '<infNFe versao="4.00" Id="NFe51260411222333000181650010000000111234567890">' +
      '<ide><mod>65</mod><tpEmis>9</tpEmis>' +
      '<dhEmi>2026-04-28T10:00:00-03:00</dhEmi>' +
      '<dhCont>2026-04-28T09:55:00-03:00</dhCont>' +
      '<xJust>SEFAZ indisponivel por mais de 30 minutos</xJust></ide>' +
      '<total><ICMSTot><vNF>10.00</vNF><vICMS>0.00</vICMS></ICMSTot></total>' +
      '</infNFe></NFe>',
    sign: (xml: string): string =>
      xml
        .replace(
          '</infNFe></NFe>',
          '</infNFe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#">' +
            '<SignedInfo><DigestMethod/></SignedInfo>' +
            '<SignatureValue>dGVzdA==</SignatureValue>' +
            '<KeyInfo><X509Data><X509Certificate>Y2VydA==</X509Certificate></X509Data></KeyInfo>' +
            '</Signature></NFe>'
        )
        .replace('</ide>', '</ide><DigestValue>aW1hZ2VtIGRlIHRlc3Rl</DigestValue>')
  };
}

describe('GerarContingenciaUseCase', () => {
  it('gera XML assinado offline com infNFeSupl e QR sem chamar rede', async () => {
    const mocks = createMocks();
    const useCase = new GerarContingenciaUseCase({
      xmlBuilder: { build: mocks.build },
      xmlSigner: { sign: mocks.sign },
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    const result = await useCase.execute(nfceContingencia());
    assert.strictEqual(result.chaveAcesso, '51260411222333000181650010000000111234567890');
    assert.ok(result.xmlAssinado.includes('<tpEmis>9</tpEmis>'));
    assert.ok(result.xmlAssinado.includes('<dhCont>'));
    assert.ok(result.xmlAssinado.includes('<xJust>'));
    assert.ok(result.xmlAssinado.includes('<infNFeSupl>'));
    assert.ok(result.xmlAssinado.includes('<qrCode>'));
    assert.ok(result.qrCodeUrl?.includes('?p='));
    assert.deepEqual(result.dataContingencia, dhCont);
  });

  it('recusa tipoEmissao 1 (usar transmitir)', async () => {
    const mocks = createMocks();
    const useCase = new GerarContingenciaUseCase({
      xmlBuilder: { build: mocks.build },
      xmlSigner: { sign: mocks.sign },
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    const nfe = nfceContingencia();
    (nfe.identificacao as { tipoEmissao?: number }).tipoEmissao = 1;
    await assert.rejects(() => useCase.execute(nfe), /tipoEmissao diferente de 1/);
  });

  it('recusa tpEmis 9 sem dhCont/xJust', async () => {
    const mocks = createMocks();
    const useCase = new GerarContingenciaUseCase({
      xmlBuilder: { build: mocks.build },
      xmlSigner: { sign: mocks.sign },
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    const nfe = nfceContingencia();
    delete (nfe.identificacao as { dataHoraContingencia?: Date }).dataHoraContingencia;
    delete (nfe.identificacao as { justificativaContingencia?: string }).justificativaContingencia;
    await assert.rejects(() => useCase.execute(nfe), /dhCont|xJust/);
  });

  it('exige cIdToken/csc para NFC-e', async () => {
    const mocks = createMocks();
    const useCase = new GerarContingenciaUseCase({
      xmlBuilder: { build: mocks.build },
      xmlSigner: { sign: mocks.sign },
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      environment: 'homologation',
      uf: 'MT'
    });
    await assert.rejects(() => useCase.execute(nfceContingencia()), /cIdToken e csc/);
  });
});
