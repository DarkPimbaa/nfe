import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TransmitNFeUseCase } from '@nfe/application/use-cases/TransmitNFeUseCase';
import { RetransmitirAssinadoUseCase } from '@nfe/application/use-cases/RetransmitirAssinadoUseCase';
import { RetransmitirContingenciaUseCase } from '@nfe/application/use-cases/RetransmitirContingenciaUseCase';
import { ConsultProtocolUseCase } from '@nfe/application/use-cases/ConsultProtocolUseCase';
import { parseAutorizacaoResponse, parseConsultaResponse } from '@nfe/infra/sefaz/soap';
import { CSTAT_AUTORIZACAO_USO, ehAutorizacaoDeUso, SefazRejectError } from '@nfe/index';
import type { NFeProps } from '@nfe/domain/entities/NFe';
import type { CertificateData, CertificateProvider } from '@nfe/contracts/CertificateProvider';
import type { SefazTransport } from '@nfe/contracts/SefazTransport';

// Autorizacao de uso NAO e so o cStat 100 (NT 2026.002 v1.00, item 2.1):
// - 150 = "Autorizado o uso da NF-e, autorizacao fora de prazo" (B09-20: NF-e 55
//   recebida com mais de 7 dias de atraso; B09-40: NFC-e em contingencia
//   transmitida apos 24 horas);
// - 120 = "Autorizado o uso da NF-e, com alerta" (alertas em cMsg/xMsg do
//   protNFe, ate 5; regra 5E17-65, alerta 172).
// Nos dois casos a nota esta armazenada na SEFAZ: tratar como rejeicao deixa
// um documento valido sem registro e abre caminho para segunda emissao.

const CHAVE_55 = '51260411222333000181550010000000011123456780';
const CHAVE_65 = '51260411222333000181650010000000011123456780';

const cert: CertificateData = {
  pfx: Buffer.from('mock'),
  password: 'mock',
  notAfter: new Date('2030-01-01'),
  privateKey: 'mock-key',
  certPem: 'mock-cert'
};
const certificate: CertificateProvider = { load: async (): Promise<CertificateData> => cert };

function assinado(modelo: '55' | '65', tpEmis: string): string {
  const chave = modelo === '65' ? CHAVE_65 : CHAVE_55;
  const supl =
    modelo === '65' ? '<infNFeSupl><qrCode>q</qrCode><urlChave>u</urlChave></infNFeSupl>' : '';
  return (
    '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
    `<infNFe versao="4.00" Id="NFe${chave}">` +
    `<ide><mod>${modelo}</mod><tpEmis>${tpEmis}</tpEmis><tpAmb>2</tpAmb>` +
    '<dhEmi>2026-04-28T10:00:00-03:00</dhEmi>' +
    (tpEmis === '9' ? '<dhCont>2026-04-28T10:00:00-03:00</dhCont><xJust>SEFAZ fora do ar</xJust>' : '') +
    '</ide><DigestValue>aW1hZ2VtIGRlIHRlc3Rl</DigestValue>' +
    '<total><ICMSTot><vNF>10.00</vNF><vICMS>0.00</vICMS></ICMSTot></total>' +
    `</infNFe>${supl}<Signature xmlns="http://www.w3.org/2000/09/xmldsig#">` +
    '<SignedInfo><DigestMethod/></SignedInfo><SignatureValue>dGVzdA==</SignatureValue>' +
    '<KeyInfo><X509Data><X509Certificate>Y2VydA==</X509Certificate></X509Data></KeyInfo>' +
    '</Signature></NFe>'
  );
}

function soap(conteudo: string): string {
  return (
    '<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">' +
    `<soap12:Body>${conteudo}</soap12:Body></soap12:Envelope>`
  );
}

function infProt(cStat: string, xMotivo: string, chave: string, alertas = ''): string {
  return (
    `<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><chNFe>${chave}</chNFe>` +
    '<dhRecbto>2026-05-10T10:01:00-03:00</dhRecbto><nProt>151260000012345</nProt>' +
    `<cStat>${cStat}</cStat><xMotivo>${xMotivo}</xMotivo>${alertas}</infProt></protNFe>`
  );
}

function retAutorizacao(cStat: string, xMotivo: string, chave: string, alertas = ''): string {
  return soap(
    '<retEnviNFe><cStat>104</cStat><xMotivo>Lote processado</xMotivo>' +
      `${infProt(cStat, xMotivo, chave, alertas)}</retEnviNFe>`
  );
}

function retConsulta(cStat: string, xMotivo: string, chave: string, alertas = ''): string {
  return soap(
    `<retConsSitNFe><cStat>${cStat}</cStat><xMotivo>${xMotivo}</xMotivo>` +
      `${infProt(cStat, xMotivo, chave, alertas)}</retConsSitNFe>`
  );
}

const ALERTA_172 =
  '<cMsg>172</cMsg><xMsg>Alerta: Situacao do CNPJ destinatario inabilitado no momento da autorizacao</xMsg>';
const DOIS_ALERTAS = `${ALERTA_172}<cMsg>9999</cMsg><xMsg>Segundo alerta</xMsg>`;

function transporte(xml: string): SefazTransport {
  return { send: async () => ({ xml, statusCode: 200 }) };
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

function transmitir(modelo: '55' | '65', resposta: string): TransmitNFeUseCase {
  return new TransmitNFeUseCase({
    xmlBuilder: { build: (): string => '<NFe>xml</NFe>' },
    xmlSigner: { sign: (): string => assinado(modelo, '1') },
    ...deps(transporte(resposta))
  });
}

const props55 = { identificacao: { modelo: '55' } } as unknown as NFeProps;

describe('codigos de autorizacao de uso (100, 120, 150)', () => {
  it('lista fechada e predicado unico', () => {
    assert.deepEqual([...CSTAT_AUTORIZACAO_USO], ['100', '120', '150']);
    for (const c of ['100', '120', '150', ' 150 ']) assert.equal(ehAutorizacaoDeUso(c), true);
    for (const c of ['101', '110', '204', '217', '539', '', null, undefined]) {
      assert.equal(ehAutorizacaoDeUso(c), false);
    }
  });
});

describe('transmitir — 150 e 120 sao autorizacao, nao rejeicao', () => {
  it('150 (fora de prazo): autorizada com o codigo real e nfeProc montado', async () => {
    const r = await transmitir(
      '55',
      retAutorizacao('150', 'Autorizado o uso da NF-e, autorizacao fora de prazo', CHAVE_55)
    ).execute(props55);

    assert.equal(r.autorizada, true);
    assert.equal(r.codigoStatus, '150');
    assert.equal(r.protocolo, '151260000012345');
    assert.equal(r.chaveAcesso, CHAVE_55);
    assert.ok(r.xmlProtocolado?.includes('<nfeProc'));
    assert.ok(r.xmlProtocolado?.includes('<cStat>150</cStat>'));
    assert.deepEqual(r.alertas ?? [], []);
  });

  it('120 (com alerta): autorizada e devolve os alertas do protocolo', async () => {
    const r = await transmitir(
      '55',
      retAutorizacao('120', 'Autorizado o uso da NF-e, com alerta', CHAVE_55, DOIS_ALERTAS)
    ).execute(props55);

    assert.equal(r.autorizada, true);
    assert.equal(r.codigoStatus, '120');
    assert.deepEqual(r.alertas, [
      {
        codigo: '172',
        mensagem: 'Alerta: Situacao do CNPJ destinatario inabilitado no momento da autorizacao'
      },
      { codigo: '9999', mensagem: 'Segundo alerta' }
    ]);
    assert.ok(r.xmlProtocolado?.includes('<cMsg>172</cMsg>'));
  });

  it('rejeicao continua lancando SefazRejectError (539), mesmo com alerta no protocolo', async () => {
    await assert.rejects(
      () =>
        transmitir(
          '55',
          retAutorizacao('539', 'Rejeicao: Duplicidade de NF-e', CHAVE_55, ALERTA_172)
        ).execute(props55),
      (err: unknown) => err instanceof SefazRejectError && err.cStat === '539'
    );
  });
});

describe('reenvio do XML assinado — 150 e 120', () => {
  it('NF-e 55 reenviada depois de 7 dias (B09-20): 150 e autorizada', async () => {
    const r = await new RetransmitirAssinadoUseCase(
      deps(
        transporte(
          retAutorizacao('150', 'Autorizado o uso da NF-e, autorizacao fora de prazo', CHAVE_55)
        )
      )
    ).execute(assinado('55', '1'));

    assert.equal(r.autorizada, true);
    assert.equal(r.codigoStatus, '150');
    assert.ok(r.xmlProtocolado?.includes('<nfeProc'));
  });

  it('NFC-e de contingencia transmitida apos 24 h (B09-40): 150 e autorizada', async () => {
    const r = await new RetransmitirContingenciaUseCase(
      deps(
        transporte(
          retAutorizacao('150', 'Autorizado o uso da NF-e, autorizacao fora de prazo', CHAVE_65)
        )
      )
    ).execute(assinado('65', '9'));

    assert.equal(r.autorizada, true);
    assert.equal(r.codigoStatus, '150');
    assert.equal(r.chaveAcesso, CHAVE_65);
    assert.ok(r.xmlProtocolado?.includes('<tpEmis>9</tpEmis>'));
  });

  it('NFC-e de contingencia fora de prazo E com alerta: 120 e autorizada', async () => {
    const r = await new RetransmitirContingenciaUseCase(
      deps(
        transporte(
          retAutorizacao('120', 'Autorizado o uso da NF-e, com alerta', CHAVE_65, ALERTA_172)
        )
      )
    ).execute(assinado('65', '9'));

    assert.equal(r.autorizada, true);
    assert.equal(r.codigoStatus, '120');
    assert.equal(r.alertas?.length, 1);
    assert.equal(r.alertas?.[0].codigo, '172');
  });
});

describe('consultar protocolo — 150 e 120', () => {
  function consultar(resposta: string): ConsultProtocolUseCase {
    return new ConsultProtocolUseCase({
      certificate,
      transport: transporte(resposta),
      environment: 'homologation'
    });
  }

  it('150: devolve o resultado (com o protNFe) em vez de lancar rejeicao', async () => {
    const r = await consultar(
      retConsulta('150', 'Autorizado o uso da NF-e, autorizacao fora de prazo', CHAVE_55)
    ).execute(CHAVE_55);

    assert.equal(r.codigoStatus, '150');
    assert.equal(r.protocolo, '151260000012345');
    assert.ok(r.dataAutorizacao instanceof Date);
    assert.ok(r.xmlProtocolo?.includes('<cStat>150</cStat>'));
  });

  it('120: devolve o resultado com os alertas', async () => {
    const r = await consultar(
      retConsulta('120', 'Autorizado o uso da NF-e, com alerta', CHAVE_65, ALERTA_172)
    ).execute(CHAVE_65);

    assert.equal(r.codigoStatus, '120');
    assert.deepEqual(r.alertas, [
      {
        codigo: '172',
        mensagem: 'Alerta: Situacao do CNPJ destinatario inabilitado no momento da autorizacao'
      }
    ]);
  });

  // retConsSitNFe: o cStat do TOPO e a situacao atual da nota; o protNFe e o
  // protocolo ORIGINAL de autorizacao. Nota cancelada = 101 no topo com o
  // protocolo de autorizacao (100/150) dentro — nunca pode voltar "autorizada".
  for (const cStatProtocolo of ['100', '150']) {
    it(`nota cancelada (101 no topo, protocolo ${cStatProtocolo} dentro): devolve 101`, async () => {
      const r = await consultar(
        soap(
          '<retConsSitNFe><tpAmb>2</tpAmb><cStat>101</cStat>' +
            '<xMotivo>Cancelamento de NF-e homologado</xMotivo>' +
            `${infProt(cStatProtocolo, 'Autorizado o uso da NF-e', CHAVE_55)}` +
            '<procEventoNFe><evento><infEvento><tpEvento>110111</tpEvento></infEvento></evento>' +
            '<retEvento><infEvento><cStat>135</cStat><xMotivo>Evento registrado</xMotivo>' +
            '</infEvento></retEvento></procEventoNFe></retConsSitNFe>'
        )
      ).execute(CHAVE_55);

      assert.equal(r.codigoStatus, '101');
      assert.equal(r.motivo, 'Cancelamento de NF-e homologado');
      assert.equal(r.protocolo, '151260000012345');
      assert.ok(r.xmlProtocolo?.includes('<protNFe'));
    });
  }

  it('situacao 100 no topo com protocolo 150: devolve o codigo do protocolo (150)', async () => {
    const r = await consultar(
      soap(
        '<retConsSitNFe><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo>' +
          `${infProt('150', 'Autorizado o uso da NF-e, autorizacao fora de prazo', CHAVE_55)}` +
          '</retConsSitNFe>'
      )
    ).execute(CHAVE_55);

    assert.equal(r.codigoStatus, '150');
    assert.equal(r.motivo, 'Autorizado o uso da NF-e, autorizacao fora de prazo');
  });

  it('217 (nao consta) continua lancando SefazRejectError', async () => {
    await assert.rejects(
      () =>
        consultar(
          soap('<retConsSitNFe><cStat>217</cStat><xMotivo>NF-e nao consta</xMotivo></retConsSitNFe>')
        ).execute(CHAVE_55),
      (err: unknown) => err instanceof SefazRejectError && err.cStat === '217'
    );
  });
});

describe('parse do protocolo — alertas (PR13: cMsg/xMsg)', () => {
  it('autorizacao sem alerta nao devolve lista', () => {
    const r = parseAutorizacaoResponse(
      '<retEnviNFe><cStat>104</cStat><xMotivo>Lote processado</xMotivo>' +
        `${infProt('100', 'Autorizado o uso da NF-e', CHAVE_55)}</retEnviNFe>`
    );
    assert.equal(r.cStat, '100');
    assert.equal(r.alertas, undefined);
  });

  it('consulta le os alertas do protNFe na ordem em que vieram', () => {
    const r = parseConsultaResponse(
      '<retConsSitNFe><cStat>120</cStat><xMotivo>x</xMotivo>' +
        `${infProt('120', 'Autorizado o uso da NF-e, com alerta', CHAVE_65, DOIS_ALERTAS)}</retConsSitNFe>`
    );
    assert.deepEqual(
      r.alertas?.map((a) => a.codigo),
      ['172', '9999']
    );
  });
});
