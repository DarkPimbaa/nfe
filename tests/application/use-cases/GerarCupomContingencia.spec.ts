import { describe, it } from 'node:test';
import assert from 'node:assert';
import { GerarCupomUseCase } from '@nfe/application/use-cases/GerarCupomUseCase';
import { parseNFeXml } from '@nfe/infra/danfe/xml-parser';

const XML_CONTINGENCIA =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
  '<infNFe versao="4.00" Id="NFe51260411222333000181650010000000011123456789">' +
  '<ide><cUF>51</cUF><cNF>12345678</cNF><natOp>Venda</natOp><mod>65</mod>' +
  '<serie>1</serie><nNF>1</nNF><dhEmi>2026-04-28T10:00:00-03:00</dhEmi>' +
  '<tpNF>1</tpNF><idDest>1</idDest><cMunFG>5103403</cMunFG>' +
  '<tpImp>4</tpImp><tpEmis>9</tpEmis><cDV>9</cDV><tpAmb>2</tpAmb>' +
  '<finNFe>1</finNFe><indFinal>1</indFinal><indPres>1</indPres>' +
  '<procEmi>0</procEmi><verProc>darkpimbaa-nfe</verProc>' +
  '<dhCont>2026-04-28T09:55:00-03:00</dhCont>' +
  '<xJust>SEFAZ indisponivel por mais de 30 minutos</xJust></ide>' +
  '<emit><CNPJ>11222333000181</CNPJ><xNome>Loja Teste Ltda</xNome>' +
  '<xFant>Loja Teste</xFant><IE>131234567</IE>' +
  '<enderEmit><xLgr>Rua Teste</xLgr><nro>100</nro><xBairro>Centro</xBairro>' +
  '<cMun>5103403</cMun><xMun>Cuiaba</xMun><UF>MT</UF><CEP>78005000</CEP></enderEmit>' +
  '<CRT>1</CRT></emit>' +
  '<det nItem="1"><prod><cProd>001</cProd><cEAN>SEM GTIN</cEAN>' +
  '<xProd>Camiseta</xProd><NCM>61091000</NCM><CFOP>5102</CFOP>' +
  '<uCom>UN</uCom><qCom>1.0000</qCom><vUnCom>10.0000</vUnCom>' +
  '<vProd>10.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>UN</uTrib>' +
  '<qTrib>1.0000</qTrib><vUnTrib>10.0000</vUnTrib><indTot>1</indTot></prod>' +
  '<imposto><ICMS><ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102></ICMS></imposto></det>' +
  '<total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vBCST>0.00</vBCST>' +
  '<vST>0.00</vST><vProd>10.00</vProd><vFrete>0.00</vFrete>' +
  '<vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI>' +
  '<vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro><vNF>10.00</vNF></ICMSTot></total>' +
  '<transp><modFrete>9</modFrete></transp>' +
  '<pag><detPag><tPag>01</tPag><vPag>10.00</vPag></detPag></pag>' +
  '</infNFe>' +
  '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#">' +
  '<SignedInfo><DigestValue>dGVzdA==</DigestValue></SignedInfo>' +
  '</Signature>' +
  '<infNFeSupl>' +
  '<qrCode>https://homologacao.sefaz.mt.gov.br/nfce/consultanfce?p=abc|2|2|def|10.00|Z2VzdA==|000001|ABC123</qrCode>' +
  '<urlChave>https://homologacao.sefaz.mt.gov.br/nfce/consultanfce</urlChave>' +
  '</infNFeSupl>' +
  '</NFe>';

describe('Cupom NFC-e em contingencia', () => {
  it('parseNFeXml extrai tpEmis 9 e dhCont', () => {
    const data = parseNFeXml(XML_CONTINGENCIA);
    assert.strictEqual(data.tipoEmissao, '9');
    assert.ok(data.dataHoraContingencia && data.dataHoraContingencia.length > 0);
    assert.strictEqual(data.protocolo, '');
  });

  it('gera PDF de cupom em contingencia sem protocolo', async () => {
    const useCase = new GerarCupomUseCase();
    const pdf = await useCase.execute(XML_CONTINGENCIA);
    assert.ok(pdf instanceof Buffer);
    assert.ok(pdf.length > 0);
    assert.ok(pdf.toString('utf-8', 0, 5).startsWith('%PDF'));
  });
});
