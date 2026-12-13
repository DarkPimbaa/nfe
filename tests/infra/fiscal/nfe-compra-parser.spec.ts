import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseNFeCompra, NFeCompraError } from '@nfe/infra/fiscal/nfe-compra-parser';
import { SAMPLE_NFE_COMPRA_XML } from './sample-nfe-compra';

describe('parseNFeCompra', () => {
  it('extrai cabecalho, chave, protocolo e operacao', () => {
    const compra = parseNFeCompra(SAMPLE_NFE_COMPRA_XML);
    assert.equal(compra.chaveAcesso, '51260204215043000170550010000001231123456789');
    assert.equal(compra.chaveAcesso.length, 44);
    assert.equal(compra.cStat, '100');
    assert.equal(compra.protocolo, '151260000000123');
    assert.equal(compra.motivo, 'Autorizado o uso da NF-e');
    assert.equal(compra.tpNF, '1');
    assert.equal(compra.dhEmi, '2026-02-10T10:00:00-04:00');
    assert.equal(compra.dhSaiEnt, '2026-02-10T11:00:00-04:00');
    assert.equal(compra.dhRecbto, '2026-02-10T10:01:00-04:00');
  });

  it('extrai emitente e destinatario completos', () => {
    const compra = parseNFeCompra(SAMPLE_NFE_COMPRA_XML);
    assert.equal(compra.emitente.cnpj, '04215043000170');
    assert.equal(compra.emitente.nome, 'FORNECEDOR EXEMPLO SA');
    assert.equal(compra.emitente.inscricaoEstadual, '131234567');
    assert.equal(compra.emitente.endereco.municipio, 'Cuiaba');
    assert.equal(compra.emitente.endereco.uf, 'MT');
    assert.equal(compra.destinatario.cnpj, '07846991000132');
    assert.equal(compra.destinatario.nome, 'COMPRADORA EXEMPLO LTDA');
    assert.equal(compra.destinatario.inscricaoEstadual, '139876543');
    assert.equal(compra.destinatario.email, 'compras@exemplo.com.br');
  });

  it('extrai totais como string decimal exatamente como no XML', () => {
    const compra = parseNFeCompra(SAMPLE_NFE_COMPRA_XML);
    assert.equal(compra.totais.vNF, '3705.50');
    assert.equal(compra.totais.vProd, '3500.00');
    assert.equal(compra.totais.vDesc, '10.00');
    assert.equal(compra.totais.vFrete, '50.00');
    assert.equal(compra.totais.vSeg, '10.00');
    assert.equal(compra.totais.vOutro, '20.00');
    assert.equal(compra.totais.vBC, '2390.00');
    assert.equal(compra.totais.vICMS, '406.30');
    assert.equal(compra.totais.vBCST, '1260.00');
    assert.equal(compra.totais.vICMSST, '61.20');
    for (const v of Object.values(compra.totais)) {
      if (v !== null) assert.equal(typeof v, 'string');
    }
  });

  it('extrai transporte com volumes', () => {
    const compra = parseNFeCompra(SAMPLE_NFE_COMPRA_XML);
    assert.equal(compra.transporte.modFrete, '1');
    assert.equal(compra.transporte.nomeTransportadora, 'TRANSPORTADORA EXEMPLO LTDA');
    assert.equal(compra.transporte.cnpjTransportadora, '01123456000199');
    assert.equal(compra.transporte.placaVeiculo, 'ABC1D23');
    assert.equal(compra.transporte.volumes.length, 2);
    assert.equal(compra.transporte.volumes[0].esp, 'CAIXA');
    assert.equal(compra.transporte.volumes[0].pesoL, '500.000');
    assert.equal(compra.transporte.volumes[1].esp, 'PALETE');
  });

  it('extrai itens com dados comerciais e tributarios', () => {
    const compra = parseNFeCompra(SAMPLE_NFE_COMPRA_XML);
    assert.equal(compra.itens.length, 3);

    const [item1, item2, item3] = compra.itens;

    assert.equal(item1.cProd, 'P001');
    assert.equal(item1.gtin, '7891234567895');
    assert.equal(item1.gtinTributavel, '7891234567895');
    assert.equal(item1.ncm, '73181500');
    assert.equal(item1.cest, '1234567');
    assert.equal(item1.cfop, '5102');
    assert.equal(item1.uCom, 'CX');
    assert.equal(item1.qCom, '10.0000');
    assert.equal(item1.vUnCom, '150.0000000000');
    assert.equal(item1.vDesc, '10.00');
    assert.equal(item1.uTrib, 'UN');
    assert.equal(item1.qTrib, '1000.0000');
    assert.equal(item1.origem, '0');
    assert.equal(item1.cst, '00');
    assert.equal(item1.cClassTrib, '000001');
    assert.equal(item1.ibsCst, '000');
    assert.equal(item1.icms.vBC, '1490.00');
    assert.equal(item1.icms.pICMS, '17.0000');
    assert.equal(item1.icms.vICMS, '253.30');
    assert.equal(item1.pis.cst, '01');
    assert.equal(item1.pis.vBC, '1490.00');
    assert.equal(item1.pis.p, '1.6500');
    assert.equal(item1.pis.v, '24.58');
    assert.equal(item1.cofins.cst, '01');
    assert.equal(item1.ipi?.cEnq, '999');
    assert.equal(item1.ipi?.cst, '50');
    assert.equal(item1.ipi?.vBC, '1490.00');
    assert.equal(item1.ipi?.pIPI, '5.0000');
    assert.equal(item1.ipi?.vIPI, '74.50');

    assert.equal(item2.gtin, null);
    assert.equal(item2.cest, null);
    assert.equal(item2.cst, '70');
    assert.equal(item2.icms.vBCST, '1260.00');
    assert.equal(item2.icms.pICMSST, '17.0000');
    assert.equal(item2.icms.vICMSST, '61.20');
    assert.equal(item2.icms.pMVAST, '40.0000');
    assert.equal(item2.icms.vICMSDeson, '15.00');
    assert.equal(item2.icms.motDesICMS, '9');

    assert.equal(item3.gtin, null);
    assert.equal(item3.cest, null);
    assert.equal(item3.cst, null);
    assert.equal(item3.csosn, '500');
    assert.equal(item3.cClassTrib, null);
    assert.equal(item3.icms.vBCSTRet, '1000.00');
    assert.equal(item3.icms.pST, '17.0000');
    assert.equal(item3.icms.vICMSSTRet, '170.00');
    assert.equal(item3.ipi, null);
  });

  it('extrai DI com adicoes no item 1', () => {
    const compra = parseNFeCompra(SAMPLE_NFE_COMPRA_XML);
    const dis = compra.itens[0].dis;
    assert.equal(dis.length, 1);
    assert.equal(dis[0].nDI, '2600123456');
    assert.equal(dis[0].xLocDesemb, 'Santos');
    assert.equal(dis[0].adicoes.length, 2);
    assert.equal(dis[0].adicoes[0].cFabricante, 'FAB001');
    assert.equal(dis[0].adicoes[0].vDescDI, '5.00');
    assert.equal(dis[0].adicoes[1].nDraw, '2026000001');
    assert.equal(compra.itens[1].dis.length, 0);
  });

  it('extrai cobranca e pagamentos', () => {
    const compra = parseNFeCompra(SAMPLE_NFE_COMPRA_XML);
    assert.equal(compra.fatura?.nFat, '000123');
    assert.equal(compra.fatura?.vLiq, '3490.00');
    assert.equal(compra.duplicatas.length, 2);
    assert.equal(compra.duplicatas[0].nDup, '001');
    assert.equal(compra.duplicatas[0].vDup, '1745.00');
    assert.equal(compra.pagamentos.length, 2);
    assert.equal(compra.pagamentos[0].tPag, '15');
    assert.equal(compra.pagamentos[0].vPag, '1745.00');
    assert.equal(compra.pagamentos[1].tPag, '17');
  });

  it('rejeita XML sem assinatura', () => {
    const semAssinatura = SAMPLE_NFE_COMPRA_XML.replace(/<Signature[\s\S]*?<\/Signature>/, '');
    assert.throws(
      () => parseNFeCompra(semAssinatura),
      (err: unknown) => {
        assert.ok(err instanceof NFeCompraError);
        assert.equal((err as NFeCompraError).codigo, 'ASSINATURA_AUSENTE');
        return true;
      }
    );
  });

  it('rejeita XML sem protocolo', () => {
    const semProt = SAMPLE_NFE_COMPRA_XML.replace(/<protNFe[\s\S]*?<\/protNFe>/, '');
    assert.throws(
      () => parseNFeCompra(semProt),
      (err: unknown) => {
        assert.ok(err instanceof NFeCompraError);
        assert.equal((err as NFeCompraError).codigo, 'PROTOCOLO_AUSENTE');
        return true;
      }
    );
  });

  // 150 (fora de prazo) e 120 (com alerta) tambem sao autorizacao de uso
  // (NT 2026.002 v1.00, item 2.1): a nota do fornecedor e valida.
  for (const cStat of ['150', '120']) {
    it(`aceita XML com protocolo de autorizacao ${cStat}`, () => {
      const xml = SAMPLE_NFE_COMPRA_XML.replace('<cStat>100</cStat>', `<cStat>${cStat}</cStat>`);
      const compra = parseNFeCompra(xml);
      assert.equal(compra.cStat, cStat);
      assert.match(compra.chaveAcesso, /^\d{44}$/);
      assert.ok(compra.itens.length > 0);
    });
  }

  it('rejeita XML com cStat que nao e autorizacao de uso', () => {
    const rejeitada = SAMPLE_NFE_COMPRA_XML.replace('<cStat>100</cStat>', '<cStat>110</cStat>');
    assert.throws(
      () => parseNFeCompra(rejeitada),
      (err: unknown) => {
        assert.ok(err instanceof NFeCompraError);
        assert.equal((err as NFeCompraError).codigo, 'NAO_AUTORIZADA');
        assert.equal((err as NFeCompraError).cStat, '110');
        return true;
      }
    );
  });

  it('rejeita XML sem chave de 44 digitos', () => {
    assert.throws(() => parseNFeCompra('<nfeProc><NFe><infNFe Id="NFe123"/></NFe></nfeProc>'), {
      name: 'NFeCompraError'
    });
  });
});
