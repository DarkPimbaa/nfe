import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { XmlIlegivelError, lerImpostosDoItem, lerNotaFiscal } from '@sped/index';
import { CLIENTE, FORNECEDOR_PE, LOJA, chaveDe, montarNota, NotaDeTeste } from '../helpers/xml';

const NOTA: NotaDeTeste = {
  modelo: '55',
  serie: '2',
  numero: 77,
  data: '2027-01-15',
  dataSaida: '2027-01-16',
  emit: FORNECEDOR_PE,
  dest: { ...LOJA },
  idDest: '2',
  modFrete: '0',
  pagamentos: [{ tPag: '15', indPag: '1' }],
  itens: [
    {
      cfop: '6102',
      uCom: 'cx',
      qCom: '2.5000',
      vProd: 50000,
      vDesc: 1000,
      vFrete: 500,
      vOutro: 250,
      cst: '00',
      vBC: 49750,
      pICMS: '12.00',
      vICMS: 5970,
      pFCP: '2.00',
      vFCP: 995,
      vIPI: 2500
    },
    {
      cfop: '6403',
      vProd: 20000,
      orig: '2',
      cst: '10',
      vBC: 20000,
      pICMS: '12.00',
      vICMS: 2400,
      vBCST: 30000,
      vICMSST: 3300,
      vFCPST: 600
    }
  ]
};

describe('LeitorNFeXml', () => {
  it('le a identificacao do documento', () => {
    const nota = lerNotaFiscal(montarNota(NOTA));
    assert.equal(nota.chave, chaveDe(NOTA));
    assert.equal(nota.chave.length, 44);
    assert.equal(nota.modelo, '55');
    assert.equal(nota.serie, '2');
    assert.equal(nota.numero, '77');
    assert.equal(nota.dataEmissao, '2027-01-15');
    assert.equal(nota.dataSaidaEntrada, '2027-01-16');
    assert.equal(nota.tipoOperacao, '1');
    assert.equal(nota.finalidade, '1');
    assert.equal(nota.ambiente, '1');
    assert.equal(nota.destinoOperacao, '2');
    assert.equal(nota.statusProtocolo, '100');
    assert.equal(nota.regimeEmitente, '3');
    assert.equal(nota.modalidadeFrete, '0');
  });

  it('le emitente e destinatario sem misturar com o endereco', () => {
    const nota = lerNotaFiscal(montarNota(NOTA));
    assert.equal(nota.emitente.cnpj, FORNECEDOR_PE.cnpj);
    assert.equal(nota.emitente.nome, FORNECEDOR_PE.nome);
    assert.equal(nota.emitente.inscricaoEstadual, FORNECEDOR_PE.ie);
    assert.equal(nota.emitente.uf, 'PE');
    assert.equal(nota.emitente.codigoMunicipio, '2611606');
    assert.equal(nota.emitente.codigoPais, '1058');
    assert.equal(nota.destinatario?.cnpj, LOJA.cnpj);
    assert.equal(nota.destinatario?.uf, 'AL');
  });

  it('le os totais em centavos', () => {
    const nota = lerNotaFiscal(montarNota(NOTA));
    assert.equal(nota.totais.vProdCentavos, 70000);
    assert.equal(nota.totais.vBCCentavos, 69750);
    assert.equal(nota.totais.vICMSCentavos, 8370);
    assert.equal(nota.totais.vFCPCentavos, 995);
    assert.equal(nota.totais.vSTCentavos, 3300);
    assert.equal(nota.totais.vFCPSTCentavos, 600);
    assert.equal(nota.totais.vIPICentavos, 2500);
    assert.equal(nota.totais.vDescCentavos, 1000);
    assert.equal(nota.totais.vNFCentavos, 76150);
  });

  it('le o ICMS so de dentro do grupo ICMS (o vBC do PIS e outro)', () => {
    const [item1, item2] = lerNotaFiscal(montarNota(NOTA)).itens;
    assert.equal(item1.numero, 1);
    assert.equal(item1.cfop, '6102');
    assert.equal(item1.unidade, 'cx');
    assert.equal(item1.quantidade, '2.5000');
    assert.equal(item1.vProdCentavos, 50000);
    assert.equal(item1.vDescCentavos, 1000);
    assert.equal(item1.vFreteCentavos, 500);
    assert.equal(item1.vOutroCentavos, 250);
    assert.equal(item1.impostos.icms.vBCCentavos, 49750);
    assert.equal(item1.impostos.icms.pICMS, '12.00');
    assert.equal(item1.impostos.icms.vICMSCentavos, 5970);
    assert.equal(item1.impostos.icms.pFCP, '2.00');
    assert.equal(item1.impostos.icms.vFCPCentavos, 995);
    assert.equal(item1.impostos.ipi.vIPICentavos, 2500);
    assert.equal(item1.impostos.pis.valorCentavos, 2);
    assert.equal(item1.impostos.cofins.valorCentavos, 8);
    assert.equal(item1.impostos.difal, null);
    assert.equal(item2.impostos.icms.origem, '2');
    assert.equal(item2.impostos.icms.cst, '10');
    assert.equal(item2.impostos.icms.vBCSTCentavos, 30000);
    assert.equal(item2.impostos.icms.vICMSSTCentavos, 3300);
    assert.equal(item2.impostos.icms.vFCPSTCentavos, 600);
    assert.equal(item2.impostos.ipi.vIPICentavos, 0);
  });

  it('le CSOSN, FCP retido e o grupo do DIFAL', () => {
    const xml = montarNota({
      ...NOTA,
      itens: [
        { cfop: '5102', vProd: 1000, csosn: '102' },
        { cfop: '5405', vProd: 1000, cst: '60', vFCPSTRet: 20 },
        { cfop: '6108', vProd: 1000, cst: '00', vBC: 1000, pICMS: '12.00', vICMS: 120, difal: true }
      ]
    });
    const [simples, retido, difal] = lerNotaFiscal(xml).itens;
    assert.equal(simples.impostos.icms.csosn, '102');
    assert.equal(simples.impostos.icms.cst, null);
    assert.equal(retido.impostos.icms.vFCPSTRetCentavos, 20);
    assert.equal(retido.impostos.icms.vFCPCentavos, 0);
    assert.equal(retido.impostos.icms.pICMS, null);
    assert.deepEqual(difal.impostos.difal, {
      vICMSUFDestCentavos: 60,
      vFCPUFDestCentavos: 20,
      vICMSUFRemetCentavos: 0
    });
    // O FCP da UF de destino e outro fundo: nao pode cair no vFCP do item.
    assert.equal(difal.impostos.icms.vFCPCentavos, 0);
  });

  it('le os pagamentos com o CNPJ da instituicao', () => {
    const xml = montarNota({
      ...NOTA,
      pagamentos: [
        { tPag: '03', vPag: 5000, cnpj: '55666777000105' },
        { tPag: '17', vPag: 2000 }
      ]
    });
    const nota = lerNotaFiscal(xml);
    assert.deepEqual(nota.pagamentos, [
      { tPag: '03', vPagCentavos: 5000, indPag: null, cnpjInstituicao: '55666777000105' },
      { tPag: '17', vPagCentavos: 2000, indPag: null, cnpjInstituicao: null }
    ]);
  });

  it('NFC-e sem destinatario e XML sem protocolo', () => {
    const nota = lerNotaFiscal(
      montarNota({ ...NOTA, modelo: '65', emit: LOJA, dest: null, cStat: null })
    );
    assert.equal(nota.destinatario, null);
    assert.equal(nota.statusProtocolo, null);
  });

  it('exporta a leitura de impostos de um item avulso', () => {
    const det =
      '<det nItem="1"><prod><cProd>X</cProd></prod><imposto><ICMS><ICMS20><orig>0</orig>' +
      '<CST>20</CST><pRedBC>33.33</pRedBC><vBC>66.67</vBC><pICMS>19.00</pICMS>' +
      '<vICMS>12.67</vICMS></ICMS20></ICMS><PIS><PISNT><CST>07</CST></PISNT></PIS></imposto></det>';
    const impostos = lerImpostosDoItem(det);
    assert.equal(impostos.icms.cst, '20');
    assert.equal(impostos.icms.pRedBC, '33.33');
    assert.equal(impostos.icms.vBCCentavos, 6667);
    assert.equal(impostos.icms.vICMSCentavos, 1267);
    assert.equal(impostos.pis.cst, '07');
    assert.equal(impostos.pis.valorCentavos, 0);
    assert.equal(impostos.cofins.cst, null);
  });

  it('recusa XML que nao e NF-e, truncado ou com valor invalido', () => {
    assert.throws(() => lerNotaFiscal('<xml/>'), XmlIlegivelError);
    assert.throws(() => lerNotaFiscal(montarNota(NOTA).slice(0, 900)), XmlIlegivelError);
    assert.throws(
      () => lerNotaFiscal(montarNota(NOTA).replace('<vProd>500.00</vProd>', '<vProd>5,00</vProd>')),
      XmlIlegivelError
    );
    assert.throws(
      () => lerNotaFiscal(montarNota(NOTA).replace(/<ICMS>[\s\S]*?<\/ICMS>/, '')),
      XmlIlegivelError
    );
    assert.equal(CLIENTE.uf, 'AL');
  });
});
