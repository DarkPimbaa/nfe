import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TransmitNFeUseCase } from '@nfe/application/use-cases/TransmitNFeUseCase';
import { RetransmitirAssinadoUseCase } from '@nfe/application/use-cases/RetransmitirAssinadoUseCase';
import { RetransmitirContingenciaUseCase } from '@nfe/application/use-cases/RetransmitirContingenciaUseCase';
import { NFeCore } from '@nfe/core/NFeCore';
import { buildAutorizacaoEnvelope } from '@nfe/infra/sefaz/soap';
import { NFeError } from '@nfe/shared/errors/NFeError';
import { SefazComunicacaoError, SefazRejectError } from '@nfe/index';
import type { NFeProps } from '@nfe/domain/entities/NFe';
import type { CertificateData, CertificateProvider } from '@nfe/contracts/CertificateProvider';
import type { SefazRequest, SefazResponse, SefazTransport } from '@nfe/contracts/SefazTransport';
import type { XmlSigner } from '@nfe/contracts/XmlSigner';

// Reenvio de XML ja assinado (tpEmis 1 e contingencia) sem rebuild/reassinatura,
// com o contrato de erro do R16: desfecho "consulta 217 → reenviar UMA vez".

const CHAVE_55 = '51260411222333000181550010000000011123456780';
const CHAVE_65 = '51260411222333000181650010000000011123456780';

const mockCert: CertificateData = {
  pfx: Buffer.from('mock'),
  password: 'mock',
  notAfter: new Date('2030-01-01'),
  privateKey: 'mock-key',
  certPem: 'mock-cert'
};

const certificate: CertificateProvider = { load: async (): Promise<CertificateData> => mockCert };

function nfeProps(modelo: '55' | '65'): NFeProps {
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
      ambiente: 2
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

function xmlNaoAssinado(modelo: '55' | '65', tpEmis = '1', extraIde = ''): string {
  const chave = modelo === '65' ? CHAVE_65 : CHAVE_55;
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
    `<infNFe versao="4.00" Id="NFe${chave}">` +
    `<ide><mod>${modelo}</mod><tpEmis>${tpEmis}</tpEmis><tpAmb>2</tpAmb>` +
    `<dhEmi>2026-04-28T10:00:00-03:00</dhEmi>${extraIde}</ide>` +
    '<total><ICMSTot><vNF>10.00</vNF><vICMS>0.00</vICMS></ICMSTot></total>' +
    '</infNFe></NFe>'
  );
}

const signer: XmlSigner = {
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

function assinar(xml: string): string {
  return signer.sign(xml, mockCert);
}

function soap(conteudo: string): string {
  return (
    '<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">' +
    `<soap12:Body>${conteudo}</soap12:Body></soap12:Envelope>`
  );
}

function retLote(cStat: string, xMotivo: string): string {
  return soap(`<retEnviNFe><cStat>${cStat}</cStat><xMotivo>${xMotivo}</xMotivo></retEnviNFe>`);
}

function retProt(cStat: string, xMotivo: string, chave: string): string {
  return soap(
    '<retEnviNFe><cStat>104</cStat><xMotivo>Lote processado</xMotivo>' +
      `<protNFe versao="4.00"><infProt><cStat>${cStat}</cStat><xMotivo>${xMotivo}</xMotivo>` +
      `<nProt>151260000012345</nProt><chNFe>${chave}</chNFe>` +
      '<dhRecbto>2026-04-28T10:01:00-03:00</dhRecbto></infProt></protNFe></retEnviNFe>'
  );
}

type Captura = { envelopes: string[] };

function transporte(
  cap: Captura,
  resposta: (req: SefazRequest) => Promise<SefazResponse>
): SefazTransport {
  return {
    send: async (req: SefazRequest): Promise<SefazResponse> => {
      cap.envelopes.push(req.xml);
      return resposta(req);
    }
  };
}

function deps(transport: SefazTransport): {
  certificate: CertificateProvider;
  transport: SefazTransport;
  environment: 'homologation';
  uf: string;
  cIdToken: string;
  csc: string;
} {
  return {
    certificate,
    transport,
    environment: 'homologation',
    uf: 'MT',
    cIdToken: '000001',
    csc: 'CSCTESTE123456'
  };
}

/** Primeira tentativa (transmitir) cai sem resposta e devolve o SefazComunicacaoError. */
async function tentativaSemResposta(
  modelo: '55' | '65',
  cap: Captura
): Promise<SefazComunicacaoError> {
  const uc = new TransmitNFeUseCase({
    xmlBuilder: { build: (): string => xmlNaoAssinado(modelo) },
    xmlSigner: signer,
    ...deps(
      transporte(cap, async () => {
        throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
      })
    )
  });
  try {
    await uc.execute(nfeProps(modelo));
  } catch (err) {
    assert.ok(err instanceof SefazComunicacaoError);
    return err;
  }
  assert.fail('esperava SefazComunicacaoError');
}

describe('RetransmitirAssinadoUseCase — reenvio do mesmo XML (tpEmis 1)', () => {
  for (const modelo of ['55', '65'] as const) {
    it(`modelo ${modelo}: reenvia o xmlEnviado da tentativa com os mesmos bytes`, async () => {
      const cap: Captura = { envelopes: [] };
      const falha = await tentativaSemResposta(modelo, cap);
      const chave = modelo === '65' ? CHAVE_65 : CHAVE_55;
      assert.equal(falha.chaveAcesso, chave);

      const reenvio = new RetransmitirAssinadoUseCase(
        deps(
          transporte(cap, async () => ({
            xml: retProt('100', 'Autorizado o uso', chave),
            statusCode: 200
          }))
        )
      );
      const result = await reenvio.execute(falha.xmlEnviado);

      assert.equal(cap.envelopes.length, 2);
      // Mesmo envelope nas duas tentativas: nada reconstruido, reassinado ou reinserido.
      assert.equal(cap.envelopes[1], cap.envelopes[0]);
      assert.equal(cap.envelopes[1], buildAutorizacaoEnvelope(falha.xmlEnviado));
      assert.equal(result.autorizada, true);
      assert.equal(result.chaveAcesso, chave);
      assert.ok(result.xmlProtocolado?.includes('<tpEmis>1</tpEmis>'));
      assert.ok(result.xmlProtocolado?.includes('<DigestValue>aW1hZ2VtIGRlIHRlc3Rl</DigestValue>'));
      if (modelo === '65') {
        assert.equal(cap.envelopes[1].split('<infNFeSupl>').length - 1, 1);
      }
    });
  }

  it('SEFAZ ja tinha processado: duplicidade sai como SefazRejectError com o xmlEnviado', async () => {
    const cap: Captura = { envelopes: [] };
    const falha = await tentativaSemResposta('55', cap);
    const reenvio = new RetransmitirAssinadoUseCase(
      deps(
        transporte(cap, async () => ({
          xml: retProt('204', 'Rejeicao: Duplicidade de NF-e', CHAVE_55),
          statusCode: 200
        }))
      )
    );

    await assert.rejects(
      () => reenvio.execute(falha.xmlEnviado),
      (err: unknown) => {
        assert.ok(err instanceof SefazRejectError);
        assert.ok(!(err instanceof SefazComunicacaoError));
        assert.equal(err.cStat, '204');
        assert.equal(err.xmlEnviado, falha.xmlEnviado);
        return true;
      }
    );
  });

  it('falha de comunicacao no reenvio → SefazComunicacaoError com a mesma chave e XML', async () => {
    const cap: Captura = { envelopes: [] };
    const falha = await tentativaSemResposta('65', cap);
    const reenvio = new RetransmitirAssinadoUseCase(
      deps(
        transporte(cap, async () => {
          throw Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' });
        })
      )
    );

    await assert.rejects(
      () => reenvio.execute(falha.xmlEnviado),
      (err: unknown) => {
        assert.ok(err instanceof SefazComunicacaoError);
        assert.equal(err.chaveAcesso, CHAVE_65);
        assert.equal(err.xmlEnviado, falha.xmlEnviado);
        assert.equal(cap.envelopes[1], buildAutorizacaoEnvelope(err.xmlEnviado));
        assert.equal(err.etapa, 'envio');
        assert.equal(err.definitivo, false);
        return true;
      }
    );
  });

  it('lote 105 no reenvio → SefazComunicacaoError com cStat (nunca rejeicao)', async () => {
    const cap: Captura = { envelopes: [] };
    const falha = await tentativaSemResposta('55', cap);
    const reenvio = new RetransmitirAssinadoUseCase(
      deps(
        transporte(cap, async () => ({
          xml: retLote('105', 'Lote em processamento'),
          statusCode: 200
        }))
      )
    );

    await assert.rejects(
      () => reenvio.execute(falha.xmlEnviado),
      (err: unknown) =>
        err instanceof SefazComunicacaoError &&
        err.cStat === '105' &&
        err.etapa === 'resposta' &&
        err.chaveAcesso === CHAVE_55
    );
  });

  it('108 no reenvio → SefazRejectError com servicoParalisado', async () => {
    const cap: Captura = { envelopes: [] };
    const falha = await tentativaSemResposta('55', cap);
    const reenvio = new RetransmitirAssinadoUseCase(
      deps(
        transporte(cap, async () => ({
          xml: retLote('108', 'Servico Paralisado Momentaneamente'),
          statusCode: 200
        }))
      )
    );

    await assert.rejects(
      () => reenvio.execute(falha.xmlEnviado),
      (err: unknown) =>
        err instanceof SefazRejectError &&
        err.servicoParalisado &&
        err.xmlEnviado === falha.xmlEnviado
    );
  });

  it('NFeCore.retransmitirAssinado reenvia tpEmis 1 pelo mesmo caminho', async () => {
    const cap: Captura = { envelopes: [] };
    const xml = assinar(xmlNaoAssinado('55'));
    const core = NFeCore.create({
      pfx: Buffer.from('fake'),
      senha: 'test',
      ambiente: 'homologacao',
      uf: 'MT',
      certificate,
      transport: transporte(cap, async () => ({
        xml: retProt('100', 'Autorizado', CHAVE_55),
        statusCode: 200
      }))
    });

    const result = await core.retransmitirAssinado(xml);
    assert.equal(result.autorizada, true);
    assert.equal(cap.envelopes[0], buildAutorizacaoEnvelope(xml));
  });
});

describe('RetransmitirAssinadoUseCase — tpEmis aceitos e validacoes sem rede', () => {
  it('aceita contingencia offline (65, tpEmis 9) com dhCont/xJust', async () => {
    const cap: Captura = { envelopes: [] };
    const xml = assinar(
      xmlNaoAssinado(
        '65',
        '9',
        '<dhCont>2026-04-28T09:55:00-03:00</dhCont><xJust>SEFAZ indisponivel por mais de 30 minutos</xJust>'
      )
    );
    const uc = new RetransmitirAssinadoUseCase(
      deps(
        transporte(cap, async () => ({
          xml: retProt('100', 'Autorizado', CHAVE_65),
          statusCode: 200
        }))
      )
    );
    const result = await uc.execute(xml);
    assert.equal(result.autorizada, true);
    assert.ok(cap.envelopes[0].includes('<tpEmis>9</tpEmis>'));
  });

  const casosInvalidos: ReadonlyArray<readonly [string, string, RegExp]> = [
    ['sem assinatura', xmlNaoAssinado('55'), /Signature/],
    [
      'sem infNFe[@Id]',
      assinar(xmlNaoAssinado('55').replace(`Id="NFe${CHAVE_55}"`, '')),
      /chave de acesso/
    ],
    [
      'NFC-e com tpEmis 6',
      assinar(xmlNaoAssinado('65', '6', '<dhCont>x</dhCont><xJust>y</xJust>')),
      /so admite tpEmis 1/
    ],
    [
      'NF-e com tpEmis 9',
      assinar(xmlNaoAssinado('55', '9', '<dhCont>x</dhCont><xJust>y</xJust>')),
      /exclusivo da NFC-e/
    ],
    ['contingencia sem dhCont/xJust', assinar(xmlNaoAssinado('55', '6')), /dhCont e xJust/],
    ['sem tpEmis', assinar(xmlNaoAssinado('55').replace('<tpEmis>1</tpEmis>', '')), /tpEmis/]
  ];

  for (const [nome, xml, msg] of casosInvalidos) {
    it(`recusa ${nome} com NFeError, sem chamar a rede`, async () => {
      const cap: Captura = { envelopes: [] };
      const uc = new RetransmitirAssinadoUseCase(
        deps(
          transporte(cap, async () => ({
            xml: retProt('100', 'Autorizado', CHAVE_55),
            statusCode: 200
          }))
        )
      );
      await assert.rejects(
        () => uc.execute(xml),
        (err: unknown) => err instanceof NFeError && msg.test(err.message)
      );
      assert.equal(cap.envelopes.length, 0);
    });
  }

  it('RetransmitirContingenciaUseCase continua recusando tpEmis 1', async () => {
    const cap: Captura = { envelopes: [] };
    const uc = new RetransmitirContingenciaUseCase(
      deps(
        transporte(cap, async () => ({
          xml: retProt('100', 'Autorizado', CHAVE_55),
          statusCode: 200
        }))
      )
    );
    await assert.rejects(() => uc.execute(assinar(xmlNaoAssinado('55'))), /diferente de 1/);
    assert.equal(cap.envelopes.length, 0);
  });
});
