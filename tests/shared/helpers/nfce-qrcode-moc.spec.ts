import { describe, it } from 'node:test';
import assert from 'node:assert';
import { buildNFCeQRCodeUrl } from '@nfe/shared/helpers/nfce-qrcode';

/**
 * Vetores do MOC, exemplo 3.4.2 (QR Code e Hash QR Code para NFC-e OFFLINE).
 * A URL gerada deve ser byte-identica a do manual.
 */
describe('nfce-qrcode offline - vetores do MOC 3.4.2', () => {
  const params = {
    urlQRCode: 'http://www.sefazexemplo.gov.br/nfce/qrcode',
    chNFe: '28170800156225000131650110000151349562040824',
    tpAmb: '1' as const,
    cDest: '',
    cIdToken: '000001',
    csc: 'SEU-CODIGO-CSC-CONTRIBUINTE-36-CARACTERES',
    tpEmis: 9,
    dhEmi: '2017-08-02T10:00:00-03:00',
    vNF: '60.90',
    digVal: 'yzGYhUx1/XYYzksWB+fPR3Qc50c='
  };

  const esperada =
    'http://www.sefazexemplo.gov.br/nfce/qrcode' +
    '?p=28170800156225000131650110000151349562040824|2|1|02|60.90' +
    '|797a4759685578312f5859597a6b7357422b6650523351633530633d' +
    '|1|4615A93BB0D7C4E780F8D30EE77EDD5BA55C7D66';

  it('gera URL byte-identica a do manual', () => {
    assert.strictEqual(buildNFCeQRCodeUrl(params), esperada);
  });

  it('usa dia DD (02) como 4o parametro, nao a dhEmi em hex', () => {
    const parts = buildNFCeQRCodeUrl(params).split('?p=')[1].split('|');
    assert.strictEqual(parts[3], '02');
  });

  it('usa cIdToken sem zeros (1) como 7o parametro', () => {
    const parts = buildNFCeQRCodeUrl(params).split('?p=')[1].split('|');
    assert.strictEqual(parts[6], '1');
  });

  it('extrai dia com zero a esquerda de dhEmi de um digito', () => {
    const url = buildNFCeQRCodeUrl({ ...params, dhEmi: '2017-08-05T10:00:00-03:00' });
    assert.strictEqual(url.split('?p=')[1].split('|')[3], '05');
  });

  it('rejeita dhEmi fora do formato AAAA-MM-DDTHH:mm:ss-TZ', () => {
    assert.throws(() => buildNFCeQRCodeUrl({ ...params, dhEmi: '02/08/2017' }), /dhEmi invalida/);
  });
});
