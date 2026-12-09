import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DFeError,
  SefazComunicacaoError,
  SefazRejectError,
  SefazTransportError,
  classificarFalhaTransporte,
  ehLoteSemResultado,
  ehServicoParalisado
} from '@core/index';

const CHAVE = '51260411222333000181650010000000011123456780';
const XML = `<NFe><infNFe versao="4.00" Id="NFe${CHAVE}"></infNFe></NFe>`;

function comCodigo(code: string, message = code): Error {
  return Object.assign(new Error(message), { code });
}

describe('SefazComunicacaoError (R16)', () => {
  it('carrega chave, XML, etapa, definitivo, httpStatus, cStat e causa', () => {
    const causa = new Error('socket hang up');
    const err = new SefazComunicacaoError({
      chaveAcesso: CHAVE,
      xmlEnviado: XML,
      etapa: 'resposta',
      definitivo: false,
      httpStatus: 503,
      cStat: '105',
      causa,
      detalhe: 'lote em processamento'
    });

    assert.ok(err instanceof DFeError);
    assert.ok(err instanceof Error);
    assert.equal(err.name, 'SefazComunicacaoError');
    assert.equal(err.chaveAcesso, CHAVE);
    assert.equal(err.xmlEnviado, XML);
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.definitivo, false);
    assert.equal(err.httpStatus, 503);
    assert.equal(err.cStat, '105');
    assert.equal(err.causa, causa);
    assert.equal(err.cause, causa);
    assert.ok(err.message.includes(CHAVE));
    assert.ok(err.message.includes('HTTP 503'));
    assert.ok(err.message.includes('cStat 105'));
    assert.ok(err.message.includes('socket hang up'));
  });

  it('causa nao-Error fica em causa, sem cause', () => {
    const err = new SefazComunicacaoError({
      chaveAcesso: CHAVE,
      xmlEnviado: XML,
      etapa: 'envio',
      definitivo: false,
      causa: 'falhou'
    });
    assert.equal(err.causa, 'falhou');
    assert.equal(err.cause, undefined);
    assert.ok(err.message.includes('falhou'));
  });

  it('deFalhaDeTransporte usa a etapa/definitivo do SefazTransportError', () => {
    const t = new SefazTransportError('Erro HTTP 403', {
      etapa: 'resposta',
      definitivo: true,
      httpStatus: 403
    });
    const err = SefazComunicacaoError.deFalhaDeTransporte(t, {
      chaveAcesso: CHAVE,
      xmlEnviado: XML
    });
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.definitivo, true);
    assert.equal(err.httpStatus, 403);
    assert.equal(err.causa, t);
    assert.equal(err.chaveAcesso, CHAVE);
    assert.equal(err.xmlEnviado, XML);
  });
});

describe('classificarFalhaTransporte', () => {
  it('ECONNRESET/EPIPE/sem codigo → envio, nao definitivo', () => {
    assert.deepEqual(classificarFalhaTransporte(comCodigo('ECONNRESET')), {
      etapa: 'envio',
      definitivo: false,
      codigo: 'ECONNRESET'
    });
    assert.equal(classificarFalhaTransporte(comCodigo('EPIPE')).etapa, 'envio');
    assert.equal(classificarFalhaTransporte(new Error('qualquer')).etapa, 'envio');
    assert.equal(classificarFalhaTransporte('string solta').definitivo, false);
    assert.equal(classificarFalhaTransporte(undefined).etapa, 'envio');
  });

  it('codigo dentro do cause tambem e lido', () => {
    const embrulhado = new DFeError('Erro de conexao', comCodigo('ECONNREFUSED'));
    assert.equal(classificarFalhaTransporte(embrulhado).etapa, 'conexao');
  });

  it('DNS/porta recusada → conexao, nao definitivo', () => {
    for (const code of ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH']) {
      const c = classificarFalhaTransporte(comCodigo(code));
      assert.equal(c.etapa, 'conexao', code);
      assert.equal(c.definitivo, false, code);
    }
  });

  it('alerta TLS de certificado do cliente → conexao, DEFINITIVO', () => {
    for (const code of [
      'ERR_SSL_SSLV3_ALERT_CERTIFICATE_EXPIRED',
      'ERR_SSL_SSLV3_ALERT_CERTIFICATE_REVOKED',
      'ERR_SSL_SSLV3_ALERT_CERTIFICATE_UNKNOWN',
      'ERR_SSL_SSLV3_ALERT_BAD_CERTIFICATE',
      'ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE',
      'ERR_SSL_TLSV1_ALERT_UNKNOWN_CA',
      'ERR_SSL_TLSV1_ALERT_ACCESS_DENIED',
      'ERR_SSL_TLSV13_ALERT_CERTIFICATE_REQUIRED'
    ]) {
      const c = classificarFalhaTransporte(comCodigo(code));
      assert.equal(c.etapa, 'conexao', code);
      assert.equal(c.definitivo, true, code);
    }
  });

  it('PFX/chave local inutilizavel → conexao, DEFINITIVO', () => {
    assert.equal(
      classificarFalhaTransporte(comCodigo('ERR_OSSL_PKCS12_MAC_VERIFY_FAILURE')).definitivo,
      true
    );
    assert.equal(
      classificarFalhaTransporte(comCodigo('ERR_OSSL_EVP_UNSUPPORTED')).definitivo,
      true
    );
    assert.equal(classificarFalhaTransporte(new Error('mac verify failure')).definitivo, true);
  });

  it('certificado do SERVIDOR nao confiavel → conexao, nao definitivo', () => {
    for (const code of [
      'CERT_HAS_EXPIRED',
      'DEPTH_ZERO_SELF_SIGNED_CERT',
      'ERR_TLS_CERT_ALTNAME_INVALID'
    ]) {
      const c = classificarFalhaTransporte(comCodigo(code));
      assert.equal(c.etapa, 'conexao', code);
      assert.equal(c.definitivo, false, code);
    }
  });

  it('status HTTP em erro generico: 4xx definitivo, 5xx/3xx nao', () => {
    const c403 = classificarFalhaTransporte(Object.assign(new Error('x'), { statusCode: 403 }));
    assert.deepEqual(c403, { etapa: 'resposta', definitivo: true, httpStatus: 403 });
    const c503 = classificarFalhaTransporte(Object.assign(new Error('x'), { status: 503 }));
    assert.deepEqual(c503, { etapa: 'resposta', definitivo: false, httpStatus: 503 });
    const axiosLike = Object.assign(new Error('x'), { response: { status: 404 } });
    assert.equal(classificarFalhaTransporte(axiosLike).definitivo, true);
    const c302 = classificarFalhaTransporte(Object.assign(new Error('x'), { statusCode: 302 }));
    assert.equal(c302.definitivo, false);
    // 2xx num erro nao e status de falha: cai na classificacao por codigo/padrao.
    const c200 = classificarFalhaTransporte(Object.assign(new Error('x'), { statusCode: 200 }));
    assert.equal(c200.httpStatus, undefined);
  });

  it('SefazTransportError e repassado como veio', () => {
    const t = new SefazTransportError('Timeout', {
      etapa: 'conexao',
      definitivo: false,
      codigo: 'ETIMEDOUT'
    });
    assert.deepEqual(classificarFalhaTransporte(t), {
      etapa: 'conexao',
      definitivo: false,
      httpStatus: undefined,
      codigo: 'ETIMEDOUT'
    });
  });
});

describe('cStat de servico (108/109 e 103/105)', () => {
  it('ehServicoParalisado: so 108 e 109', () => {
    assert.equal(ehServicoParalisado('108'), true);
    assert.equal(ehServicoParalisado('109'), true);
    assert.equal(ehServicoParalisado(' 109 '), true);
    for (const c of ['100', '103', '104', '105', '204', '539', '', undefined, null]) {
      assert.equal(ehServicoParalisado(c), false, String(c));
    }
  });

  it('ehLoteSemResultado: so 103 e 105', () => {
    assert.equal(ehLoteSemResultado('103'), true);
    assert.equal(ehLoteSemResultado('105'), true);
    for (const c of ['100', '104', '108', '109', '215', undefined]) {
      assert.equal(ehLoteSemResultado(c), false, String(c));
    }
  });

  it('SefazRejectError.servicoParalisado reflete 108/109 sem mudar o contrato R3', () => {
    const p = new SefazRejectError('108', 'Servico Paralisado Momentaneamente', 'MT', '<NFe/>');
    assert.equal(p.servicoParalisado, true);
    assert.equal(p.cStat, '108');
    assert.equal(p.xMotivo, 'Servico Paralisado Momentaneamente');
    assert.equal(p.uf, 'MT');
    assert.equal(p.xmlEnviado, '<NFe/>');
    assert.equal(new SefazRejectError('109', 'x').servicoParalisado, true);
    assert.equal(new SefazRejectError('539', 'Duplicidade').servicoParalisado, false);
  });
});
