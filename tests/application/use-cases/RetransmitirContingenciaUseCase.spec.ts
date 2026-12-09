import { describe, it } from 'node:test';
import assert from 'node:assert';
import { GerarContingenciaUseCase } from '@nfe/application/use-cases/GerarContingenciaUseCase';
import { RetransmitirContingenciaUseCase } from '@nfe/application/use-cases/RetransmitirContingenciaUseCase';
import { NFeProps } from '@nfe/domain/entities/NFe';
import { NFeError } from '@nfe/shared/errors/NFeError';
import { SefazRejectError } from '@nfe/shared/errors/SefazRejectError';
import { SefazComunicacaoError } from '@nfe/shared/errors/SefazComunicacaoError';
import type { CertificateData } from '@nfe/contracts/CertificateProvider';
import type { SefazRequest, SefazResponse } from '@nfe/contracts/SefazTransport';

const CHAVE = '51260411222333000181650010000000111234567890';

const mockCert: CertificateData = {
  pfx: Buffer.from('mock'),
  password: 'mock',
  notAfter: new Date('2030-01-01'),
  privateKey: 'mock-key',
  certPem: 'mock-cert'
};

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
      dataHoraContingencia: new Date('2026-04-28T09:55:00-03:00'),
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

function offlineMocks(): {
  build: (nfe: NFeProps) => string;
  sign: (xml: string) => string;
} {
  return {
    build: (): string =>
      '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
      `<infNFe versao="4.00" Id="NFe${CHAVE}">` +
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

function soapResponse(cStatLote: string, cStat: string, xMotivo: string, chave: string): string {
  const prot =
    cStatLote === '104'
      ? `<protNFe versao="4.00"><infProt><cStat>${cStat}</cStat><xMotivo>${xMotivo}</xMotivo>` +
        `<nProt>151260000012345</nProt><chNFe>${chave}</chNFe>` +
        '<dhRecbto>2026-04-28T10:01:00-03:00</dhRecbto></infProt></protNFe>'
      : '';
  return (
    '<soap12:Envelope><soap12:Body><retEnviNFe>' +
    `<cStat>${cStatLote}</cStat><xMotivo>${cStatLote === '104' ? 'Lote processado' : xMotivo}</xMotivo>` +
    prot +
    '</retEnviNFe></soap12:Body></soap12:Envelope>'
  );
}

function capturingTransport(
  onRequest: (req: SefazRequest) => void,
  xml: string = soapResponse('104', '100', 'Autorizado o uso da NF-e', CHAVE)
): { send: (req: SefazRequest) => Promise<SefazResponse> } {
  return {
    send: async (req: SefazRequest): Promise<SefazResponse> => {
      onRequest(req);
      return { xml, statusCode: 200 };
    }
  };
}

function stripDeclaration(xml: string): string {
  return xml.replace(/<\?xml[^?]*\?>\s*/g, '');
}

describe('RetransmitirContingenciaUseCase', () => {
  it('retransmite o XML gerado offline byte-identico (fim-a-fim com mocks)', async () => {
    const mocks = offlineMocks();
    const gerar = new GerarContingenciaUseCase({
      xmlBuilder: { build: mocks.build },
      xmlSigner: { sign: mocks.sign },
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    const offline = await gerar.execute(nfceContingencia());

    let envelope = '';
    const retransmitir = new RetransmitirContingenciaUseCase({
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      transport: capturingTransport((req) => {
        envelope = req.xml;
      }),
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    const result = await retransmitir.execute(offline.xmlAssinado);

    assert.strictEqual(result.autorizada, true);
    assert.strictEqual(result.chaveAcesso, CHAVE);
    assert.ok(
      envelope.includes(stripDeclaration(offline.xmlAssinado)),
      'envelope deve conter o XML assinado byte-identico'
    );
    assert.ok(result.xmlProtocolado?.includes('<tpEmis>9</tpEmis>'));
    assert.ok(result.xmlProtocolado?.includes('<dhCont>2026-04-28T09:55:00-03:00</dhCont>'));
    assert.ok(
      result.xmlProtocolado?.includes('<xJust>SEFAZ indisponivel por mais de 30 minutos</xJust>')
    );
    assert.ok(result.xmlProtocolado?.includes('<DigestValue>aW1hZ2VtIGRlIHRlc3Rl</DigestValue>'));
  });

  it('preserva texto arbitrario do XML (prova que nao reconstruiu)', async () => {
    const xJustUnica = 'R11-TEXTO-UNICO-9f8a2b7c-prova-de-nao-rebuild';
    const xml =
      '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
      `<infNFe versao="4.00" Id="NFe${CHAVE}">` +
      '<ide><mod>65</mod><tpEmis>9</tpEmis><tpAmb>2</tpAmb>' +
      '<dhEmi>2026-04-28T10:00:00-03:00</dhEmi>' +
      '<dhCont>2026-04-28T09:55:00-03:00</dhCont>' +
      `<xJust>${xJustUnica}</xJust></ide>` +
      '<total><ICMSTot><vNF>10.00</vNF><vICMS>0.00</vICMS></ICMSTot></total>' +
      '</infNFe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#">' +
      '<DigestValue>aW1hZ2VtIGRlIHRlc3Rl</DigestValue>' +
      '<SignatureValue>dGVzdA==</SignatureValue></Signature>' +
      '<infNFeSupl><qrCode>https://example/qr</qrCode><urlChave>https://example/chave</urlChave></infNFeSupl>' +
      '</NFe>';

    let envelope = '';
    const useCase = new RetransmitirContingenciaUseCase({
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      transport: capturingTransport((req) => {
        envelope = req.xml;
      }),
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    await useCase.execute(xml);

    assert.ok(envelope.includes(stripDeclaration(xml)), 'XML arbitrario deve seguir byte-identico');
    assert.ok(envelope.includes(xJustUnica));
  });

  it('insere infNFeSupl quando ausente, como no envio normal', async () => {
    const xmlSemSupl =
      '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
      `<infNFe versao="4.00" Id="NFe${CHAVE}">` +
      '<ide><mod>65</mod><tpEmis>9</tpEmis><tpAmb>2</tpAmb>' +
      '<dhEmi>2026-04-28T10:00:00-03:00</dhEmi>' +
      '<dhCont>2026-04-28T09:55:00-03:00</dhCont>' +
      '<xJust>SEFAZ indisponivel por mais de 30 minutos</xJust></ide>' +
      '<total><ICMSTot><vNF>10.00</vNF><vICMS>0.00</vICMS></ICMSTot></total>' +
      '</infNFe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#">' +
      '<DigestValue>aW1hZ2VtIGRlIHRlc3Rl</DigestValue>' +
      '<SignatureValue>dGVzdA==</SignatureValue></Signature>' +
      '</NFe>';

    let envelope = '';
    const useCase = new RetransmitirContingenciaUseCase({
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      transport: capturingTransport((req) => {
        envelope = req.xml;
      }),
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    const result = await useCase.execute(xmlSemSupl);

    assert.ok(envelope.includes('<infNFeSupl>'));
    assert.ok(envelope.includes('<qrCode>'));
    assert.ok(result.xmlProtocolado?.includes('<infNFeSupl>'));
  });

  it('exige cIdToken/csc quando o XML nao traz infNFeSupl', async () => {
    const xmlSemSupl =
      '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
      `<infNFe versao="4.00" Id="NFe${CHAVE}">` +
      '<ide><mod>65</mod><tpEmis>9</tpEmis>' +
      '<dhEmi>2026-04-28T10:00:00-03:00</dhEmi>' +
      '<dhCont>2026-04-28T09:55:00-03:00</dhCont>' +
      '<xJust>SEFAZ indisponivel por mais de 30 minutos</xJust></ide>' +
      '<total><ICMSTot><vNF>10.00</vNF><vICMS>0.00</vICMS></ICMSTot></total>' +
      '</infNFe><Signature><DigestValue>dGVzdA==</DigestValue></Signature></NFe>';

    let called = false;
    const useCase = new RetransmitirContingenciaUseCase({
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      transport: capturingTransport(() => {
        called = true;
      }),
      environment: 'homologation',
      uf: 'MT'
    });
    await assert.rejects(() => useCase.execute(xmlSemSupl), /cIdToken e csc/);
    assert.strictEqual(called, false);
  });

  it('rejeita tpEmis 1 sem chamar a rede', async () => {
    const xmlNormal =
      '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
      `<infNFe versao="4.00" Id="NFe${CHAVE}">` +
      '<ide><mod>65</mod><tpEmis>1</tpEmis></ide>' +
      '</infNFe><Signature><DigestValue>dGVzdA==</DigestValue></Signature></NFe>';

    let called = false;
    const useCase = new RetransmitirContingenciaUseCase({
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      transport: capturingTransport(() => {
        called = true;
      }),
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    await assert.rejects(() => useCase.execute(xmlNormal), /diferente de 1/);
    assert.strictEqual(called, false);
  });

  it('rejeita XML sem assinatura e sem dhCont/xJust sem chamar a rede', async () => {
    let called = false;
    const transport = capturingTransport(() => {
      called = true;
    });
    const deps = {
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      transport,
      environment: 'homologation' as const,
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    };

    const semAssinatura =
      '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
      `<infNFe versao="4.00" Id="NFe${CHAVE}">` +
      '<ide><mod>65</mod><tpEmis>9</tpEmis>' +
      '<dhCont>2026-04-28T09:55:00-03:00</dhCont>' +
      '<xJust>SEFAZ indisponivel por mais de 30 minutos</xJust></ide>' +
      '</infNFe></NFe>';
    await assert.rejects(
      () => new RetransmitirContingenciaUseCase(deps).execute(semAssinatura),
      /Signature/
    );

    const semContingencia =
      '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
      `<infNFe versao="4.00" Id="NFe${CHAVE}">` +
      '<ide><mod>65</mod><tpEmis>9</tpEmis></ide>' +
      '</infNFe><Signature><DigestValue>dGVzdA==</DigestValue></Signature></NFe>';
    await assert.rejects(
      () => new RetransmitirContingenciaUseCase(deps).execute(semContingencia),
      /dhCont e xJust/
    );
    assert.strictEqual(called, false);
  });

  it('mantem contrato throw-only: rejeicao SEFAZ lanca SefazRejectError com o XML enviado', async () => {
    const mocks = offlineMocks();
    const gerar = new GerarContingenciaUseCase({
      xmlBuilder: { build: mocks.build },
      xmlSigner: { sign: mocks.sign },
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    const offline = await gerar.execute(nfceContingencia());

    const useCase = new RetransmitirContingenciaUseCase({
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      transport: capturingTransport(
        () => {},
        soapResponse('104', '539', 'Rejeicao: Duplicidade de NF-e', CHAVE)
      ),
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    await assert.rejects(
      () => useCase.execute(offline.xmlAssinado),
      (err: unknown) => {
        assert.ok(err instanceof SefazRejectError);
        assert.strictEqual((err as SefazRejectError).cStat, '539');
        assert.strictEqual((err as SefazRejectError).uf, 'MT');
        assert.ok((err as SefazRejectError).xmlEnviado?.includes('<tpEmis>9</tpEmis>'));
        assert.ok(
          (err as SefazRejectError).xmlEnviado?.includes(stripDeclaration(offline.xmlAssinado))
        );
        return true;
      }
    );
  });

  it('falha de rede vira SefazComunicacaoError com chave/XML e o erro original (R16)', async () => {
    const mocks = offlineMocks();
    const gerar = new GerarContingenciaUseCase({
      xmlBuilder: { build: mocks.build },
      xmlSigner: { sign: mocks.sign },
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    const offline = await gerar.execute(nfceContingencia());

    const redeErro = new NFeError('ECONNREFUSED');
    const useCase = new RetransmitirContingenciaUseCase({
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      transport: {
        send: async (): Promise<SefazResponse> => {
          throw redeErro;
        }
      },
      environment: 'homologation',
      uf: 'MT',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    await assert.rejects(
      () => useCase.execute(offline.xmlAssinado),
      (err: unknown) => {
        assert.ok(err instanceof SefazComunicacaoError);
        assert.ok(!(err instanceof SefazRejectError));
        assert.strictEqual(err.causa, redeErro);
        assert.strictEqual(err.cause, redeErro);
        assert.equal(err.chaveAcesso, CHAVE);
        assert.equal(err.xmlEnviado, offline.xmlAssinado);
        assert.equal(err.definitivo, false);
        return true;
      }
    );
  });

  for (const cStatLote of ['103', '105']) {
    it(`lote ${cStatLote} na retransmissao nao vira rejeicao (SefazComunicacaoError com cStat)`, async () => {
      const mocks = offlineMocks();
      const gerar = new GerarContingenciaUseCase({
        xmlBuilder: { build: mocks.build },
        xmlSigner: { sign: mocks.sign },
        certificate: { load: async (): Promise<CertificateData> => mockCert },
        environment: 'homologation',
        uf: 'MT',
        cIdToken: '000001',
        csc: 'CSCTESTE123456'
      });
      const offline = await gerar.execute(nfceContingencia());

      let envelope = '';
      const useCase = new RetransmitirContingenciaUseCase({
        certificate: { load: async (): Promise<CertificateData> => mockCert },
        transport: capturingTransport(
          (req) => {
            envelope = req.xml;
          },
          soapResponse(cStatLote, cStatLote, 'Lote em processamento', CHAVE)
        ),
        environment: 'homologation',
        uf: 'MT',
        cIdToken: '000001',
        csc: 'CSCTESTE123456'
      });
      await assert.rejects(
        () => useCase.execute(offline.xmlAssinado),
        (err: unknown) => {
          assert.ok(err instanceof SefazComunicacaoError);
          assert.ok(!(err instanceof SefazRejectError));
          assert.equal(err.etapa, 'resposta');
          assert.equal(err.cStat, cStatLote);
          assert.equal(err.chaveAcesso, CHAVE);
          assert.ok(envelope.includes(stripDeclaration(err.xmlEnviado)));
          return true;
        }
      );
    });
  }
});
