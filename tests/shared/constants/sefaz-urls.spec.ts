import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getAutorizacaoUrl,
  getConsultaProtocoloUrl,
  getEventoUrl,
  getInutilizacaoUrl,
  getSefazUrl,
  ibgeToUf,
  UF_AUTORIZADOR
} from '@nfe/shared/constants/sefaz-urls';

describe('sefaz-urls', () => {
  describe('UF_AUTORIZADOR', () => {
    it('deve mapear todas as 27 UFs para um autorizador', () => {
      const ufs = [
        'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO',
        'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR',
        'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'
      ];

      for (const uf of ufs) {
        assert.ok(
          UF_AUTORIZADOR[uf],
          `UF ${uf} deve ter autorizador mapeado`
        );
      }
    });

    it('MT deve usar autorizador MT', () => {
      assert.equal(UF_AUTORIZADOR['MT'], 'MT');
    });

    it('RJ deve usar autorizador SVRS', () => {
      assert.equal(UF_AUTORIZADOR['RJ'], 'SVRS');
    });

    it('MA deve usar autorizador SVAN', () => {
      assert.equal(UF_AUTORIZADOR['MA'], 'SVAN');
    });
  });

  describe('getEventoUrl', () => {
    it('NFC-e (65) de UF via SVRS usa o RecepcaoEvento da NFC-e, não o da NF-e', () => {
      // Regressão: sem NFCeRecepcaoEvento no SVRS, o cancelamento da NFC-e
      // caía no webservice da NF-e 55 e a SEFAZ rejeitava com cStat 450.
      assert.equal(
        getEventoUrl('AL', 'homologacao', '65'),
        'https://nfce-homologacao.svrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx'
      );
      assert.equal(
        getEventoUrl('AL', 'producao', '65'),
        'https://nfce.svrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx'
      );
    });

    it('NF-e (55) continua no RecepcaoEvento da NF-e', () => {
      assert.equal(
        getEventoUrl('AL', 'homologacao', '55'),
        'https://nfe-homologacao.svrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx'
      );
    });

    it('NFC-e (65) de GO usa o evento próprio de GO', () => {
      assert.equal(
        getEventoUrl('GO', 'homologacao', '65'),
        'https://homolog.sefaz.go.gov.br/nfe/services/NFeRecepcaoEvento4'
      );
    });

    it('NFC-e (65) de BA/PE/MA usa o SVRS (autorizador mod65), não o autorizador mod55', () => {
      // Regressão produção: getEventoUrl usava UF_AUTORIZADOR (mod55:
      // BA→BA, PE→PE, MA→SVAN — nenhum com NFCeRecepcaoEvento) e o
      // cancelamento da NFC-e caía no webservice 55 → cStat 450.
      // No mod65 (UF_AUTORIZADOR_NFCE), as três emitem via SVRS.
      for (const uf of ['BA', 'PE', 'MA']) {
        assert.equal(
          getEventoUrl(uf, 'producao', '65'),
          'https://nfce.svrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx',
          uf
        );
        assert.equal(
          getInutilizacaoUrl(uf, 'producao', '65'),
          'https://nfce.svrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx',
          uf
        );
      }
      // E o 55 dessas UFs segue no autorizador da NF-e:
      assert.equal(
        getEventoUrl('BA', 'producao', '55'),
        'https://nfe.sefaz.ba.gov.br/webservices/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx'
      );
    });
  });

  describe('getInutilizacaoUrl', () => {
    it('NFC-e (65) de UF via SVRS usa a Inutilizacao da NFC-e, não a da NF-e', () => {
      // Regressão: inutilizar NFC-e no webservice da NF-e (55) → cStat 450.
      assert.equal(
        getInutilizacaoUrl('AL', 'homologacao', '65'),
        'https://nfce-homologacao.svrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx'
      );
      assert.equal(
        getInutilizacaoUrl('AL', 'producao', '65'),
        'https://nfce.svrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx'
      );
    });

    it('NF-e (55) continua na Inutilizacao da NF-e', () => {
      assert.equal(
        getInutilizacaoUrl('AL', 'homologacao', '55'),
        'https://nfe-homologacao.svrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx'
      );
    });

    it('NFC-e (65) de GO cai no endpoint compartilhado (sem host próprio)', () => {
      assert.equal(
        getInutilizacaoUrl('GO', 'homologacao', '65'),
        'https://homolog.sefaz.go.gov.br/nfe/services/NFeInutilizacao4'
      );
    });
  });

  describe('getAutorizacaoUrl', () => {
    it('NFC-e (65) de BA/PE/MA autoriza no SVRS (autorizador mod65)', () => {
      // Regressão: TransmitNFeUseCase buscava NFCeAutorizacao pelo
      // autorizador mod55 (BA/PE/MA sem o serviço) e a EMISSÃO da
      // NFC-e nem saía nessas UFs — mesmo bug de mapa do evento.
      for (const uf of ['BA', 'PE', 'MA']) {
        assert.equal(
          getAutorizacaoUrl(uf, 'producao', '65'),
          'https://nfce.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx',
          uf
        );
      }
      assert.equal(
        getAutorizacaoUrl('SP', 'producao', '65'),
        'https://nfce.fazenda.sp.gov.br/ws/NFeAutorizacao4.asmx'
      );
    });

    it('NF-e (55) continua no autorizador da NF-e', () => {
      assert.equal(
        getAutorizacaoUrl('BA', 'producao', '55'),
        'https://nfe.sefaz.ba.gov.br/webservices/NFeAutorizacao4/NFeAutorizacao4.asmx'
      );
    });
  });

  describe('getConsultaProtocoloUrl', () => {
    it('NFC-e (65) consulta no servico de consulta da NFC-e, não no da NF-e', () => {
      // Regressão (produção + homolog): consultarProtocolo de chave
      // 65 no NFeConsultaProtocolo (55) → cStat 450 e o cancelamento
      // morria ANTES do evento (conciliação do cancelarVenda).
      assert.equal(
        getConsultaProtocoloUrl('AL', 'homologacao', '65'),
        'https://nfce-homologacao.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx'
      );
      assert.equal(
        getConsultaProtocoloUrl('BA', 'producao', '65'),
        'https://nfce.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx'
      );
    });

    it('NF-e (55) continua na consulta da NF-e', () => {
      assert.equal(
        getConsultaProtocoloUrl('AL', 'homologacao', '55'),
        'https://nfe-homologacao.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx'
      );
    });
  });

  describe('getSefazUrl', () => {
    it('deve retornar URL de NFeAutorizacao para MT homologacao', () => {
      const url = getSefazUrl('MT', 'homologacao', 'NFeAutorizacao');
      assert.equal(
        url,
        'https://homologacao.sefaz.mt.gov.br/nfews/v2/services/NfeAutorizacao4'
      );
    });

    it('deve retornar URL de NFeConsultaProtocolo para MT producao', () => {
      const url = getSefazUrl('MT', 'producao', 'NFeConsultaProtocolo');
      assert.equal(
        url,
        'https://nfe.sefaz.mt.gov.br/nfews/v2/services/NfeConsulta4'
      );
    });

    it('deve retornar URL de NFeStatusServico para MT homologacao', () => {
      const url = getSefazUrl('MT', 'homologacao', 'NFeStatusServico');
      assert.equal(
        url,
        'https://homologacao.sefaz.mt.gov.br/nfews/v2/services/NfeStatusServico4'
      );
    });

    it('deve retornar URL de NFeAutorizacao para SP homologacao', () => {
      const url = getSefazUrl('SP', 'homologacao', 'NFeAutorizacao');
      assert.equal(
        url,
        'https://homologacao.nfe.fazenda.sp.gov.br/ws/nfeautorizacao4.asmx'
      );
    });

    it('deve retornar URL via SVRS para RJ (que usa SVRS)', () => {
      const url = getSefazUrl('RJ', 'producao', 'NFeAutorizacao');
      assert.ok(url.includes('svrs.rs.gov.br'));
    });

    it('deve retornar URL via SVAN para MA (que usa SVAN)', () => {
      const url = getSefazUrl('MA', 'producao', 'NFeAutorizacao');
      assert.ok(url.includes('sefazvirtual.fazenda.gov.br'));
    });

    it('deve lancar erro para UF desconhecida', () => {
      assert.throws(
        () => getSefazUrl('XX', 'homologacao', 'NFeAutorizacao'),
        { message: /UF desconhecida: XX/ }
      );
    });
  });

  describe('ibgeToUf', () => {
    it('deve converter codigo IBGE 51 para MT', () => {
      assert.equal(ibgeToUf('51'), 'MT');
    });

    it('deve converter codigo IBGE 35 para SP', () => {
      assert.equal(ibgeToUf('35'), 'SP');
    });

    it('deve lancar erro para codigo IBGE invalido', () => {
      assert.throws(
        () => ibgeToUf('99'),
        { message: /Codigo IBGE de UF desconhecido: 99/ }
      );
    });
  });
});
