import { describe, it } from 'node:test';
import assert from 'node:assert';
import { buildNFCeQRCodeUrl, insertInfNFeSupl } from '@nfe/shared/helpers/nfce-qrcode';

const base = {
  urlQRCode: 'https://homologacao.sefaz.mt.gov.br/nfce/consultanfce',
  chNFe: '51260411222333000181650010000000011123456789',
  tpAmb: '2' as const,
  cDest: '',
  cIdToken: '000001',
  csc: 'CSCTESTE123456'
};

describe('nfce-qrcode contingencia - validacao', () => {
  it('offline sem dhEmi lanca erro', () => {
    assert.throws(
      () => buildNFCeQRCodeUrl({ ...base, tpEmis: 9, vNF: '10.00', digVal: 'eA==' }),
      /dhEmi/
    );
  });

  it('offline sem vNF lanca erro', () => {
    assert.throws(
      () =>
        buildNFCeQRCodeUrl({
          ...base,
          tpEmis: 9,
          dhEmi: '2026-04-28T10:00:00-03:00',
          digVal: 'eA=='
        }),
      /vNF/
    );
  });

  it('offline sem digVal lanca erro', () => {
    assert.throws(
      () =>
        buildNFCeQRCodeUrl({
          ...base,
          tpEmis: 9,
          dhEmi: '2026-04-28T10:00:00-03:00',
          vNF: '10.00'
        }),
      /digVal/
    );
  });

  it('insertInfNFeSupl insere QR offline a partir do XML', () => {
    const signedXml =
      '<NFe><infNFe Id="NFe51260411222333000181650010000000011123456789">' +
      '<ide><dhEmi>2026-04-28T10:00:00-03:00</dhEmi></ide>' +
      '<total><ICMSTot><vNF>10.00</vNF><vICMS>0.00</vICMS></ICMSTot></total>' +
      '</infNFe><Signature><DigestValue>aW1hZ2VtIGRlIHRlc3Rl</DigestValue></Signature></NFe>';
    const out = insertInfNFeSupl(signedXml, {
      urlQRCode: base.urlQRCode,
      urlChave: base.urlQRCode,
      tpAmb: '2',
      tpEmis: 9,
      cDest: '',
      cIdToken: '000001',
      csc: 'CSCTESTE123456'
    });
    assert.ok(out.includes('<infNFeSupl>'));
    assert.ok(out.includes('<qrCode>'));
    const parts = out
      .match(/<qrCode>(.*?)<\/qrCode>/)?.[1]
      .split('?p=')[1]
      .split('|');
    assert.strictEqual(parts?.length, 8);
  });

  it('insertInfNFeSupl sem Id lanca erro', () => {
    assert.throws(
      () =>
        insertInfNFeSupl('<NFe>sem id</NFe>', {
          urlQRCode: base.urlQRCode,
          urlChave: base.urlQRCode,
          tpAmb: '2',
          tpEmis: 9,
          cDest: '',
          cIdToken: '000001',
          csc: 'CSCTESTE123456'
        }),
      /Id="NFe/
    );
  });
});
