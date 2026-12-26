import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TransmitNFeUseCase } from '@nfe/application/use-cases/TransmitNFeUseCase';
import { buildAutorizacaoEnvelope } from '@nfe/infra/sefaz/soap';
import { NFeError } from '@nfe/shared/errors/NFeError';
import {
  CertificateError,
  SefazComunicacaoError,
  SefazRejectError,
  SefazTransportError,
  ehServicoParalisado
} from '@nfe/index';
import type { NFeProps } from '@nfe/domain/entities/NFe';
import type { CertificateData } from '@nfe/contracts/CertificateProvider';
import type { SefazRequest, SefazResponse, SefazTransport } from '@nfe/contracts/SefazTransport';
import type { XmlSigner } from '@nfe/contracts/XmlSigner';

// R16: falha de comunicacao DEPOIS de iniciado o envio expoe a tentativa
// (chave + XML assinado) para o chamador consultar antes de reemitir.

const CHAVE_55 = '51260411222333000181550010000000011123456780';
const CHAVE_65 = '51260411222333000181650010000000011123456780';

const mockCert: CertificateData = {
  pfx: Buffer.from('mock'),
  password: 'mock',
  notAfter: new Date('2030-01-01'),
  privateKey: 'mock-key',
  certPem: 'mock-cert'
};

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

function builder(modelo: '55' | '65'): { build: () => string } {
  const chave = modelo === '65' ? CHAVE_65 : CHAVE_55;
  return {
    build: (): string =>
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
      `<infNFe versao="4.00" Id="NFe${chave}">` +
      `<ide><mod>${modelo}</mod><dhEmi>2026-04-28T10:00:00-03:00</dhEmi></ide>` +
      '<total><ICMSTot><vNF>10.00</vNF><vICMS>0.00</vICMS></ICMSTot></total>' +
      '</infNFe></NFe>'
  };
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

type Capturado = { envelope: string; chamadas: number };

/** Transporte que RECEBE o envelope (bytes enviados) e so entao falha. */
function falhaDepoisDoEnvio(
  capturado: Capturado,
  falha: (req: SefazRequest) => Promise<SefazResponse>
): SefazTransport {
  return {
    send: async (req: SefazRequest): Promise<SefazResponse> => {
      capturado.chamadas++;
      capturado.envelope = req.xml;
      return falha(req);
    }
  };
}

function useCase(transport: SefazTransport, modelo: '55' | '65' = '55'): TransmitNFeUseCase {
  return new TransmitNFeUseCase({
    xmlBuilder: builder(modelo),
    xmlSigner: signer,
    certificate: { load: async (): Promise<CertificateData> => mockCert },
    transport,
    environment: 'homologation',
    uf: 'MT',
    cIdToken: '000001',
    csc: 'CSCTESTE123456'
  });
}

describe('TransmitNFeUseCase — aoAssinar', () => {
  for (const [modelo, chave] of [
    ['55', CHAVE_55],
    ['65', CHAVE_65]
  ] as const) {
    it(`entrega a chave e os bytes do modelo ${modelo} antes de enviar`, async () => {
      const passos: string[] = [];
      let registrado = '';
      let envelope = '';
      const transport: SefazTransport = {
        send: async (req: SefazRequest): Promise<SefazResponse> => {
          passos.push('envio');
          envelope = req.xml;
          throw new Error('read ECONNRESET');
        }
      };
      await assert.rejects(
        useCase(transport, modelo).execute(nfeProps(modelo), {
          aoAssinar: async (tentativa): Promise<void> => {
            await new Promise((r) => setTimeout(r, 5));
            passos.push('registro');
            assert.equal(tentativa.chaveAcesso, chave);
            registrado = tentativa.xmlEnviado;
          }
        }),
        SefazComunicacaoError
      );
      assert.deepEqual(passos, ['registro', 'envio']);
      assert.equal(envelope, buildAutorizacaoEnvelope(registrado));
    });
  }

  it('nada e enviado se o registro falha', async () => {
    const capturado: Capturado = { envelope: '', chamadas: 0 };
    const transport = falhaDepoisDoEnvio(capturado, async () => {
      throw new Error('nao deveria enviar');
    });
    await assert.rejects(
      useCase(transport).execute(nfeProps('55'), {
        aoAssinar: async (): Promise<void> => {
          throw new Error('banco fora do ar');
        }
      }),
      /banco fora do ar/
    );
    assert.equal(capturado.chamadas, 0);
  });
});

function soap(conteudo: string): string {
  return (
    '<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">' +
    `<soap12:Body>${conteudo}</soap12:Body></soap12:Envelope>`
  );
}

function retLote(cStat: string, xMotivo: string): string {
  return soap(
    '<retEnviNFe xmlns="http://www.portalfiscal.inf.br/nfe">' +
      `<cStat>${cStat}</cStat><xMotivo>${xMotivo}</xMotivo>` +
      '</retEnviNFe>'
  );
}

function semDeclaracao(xml: string): string {
  return xml.replace(/<\?xml[^?]*\?>\s*/g, '');
}

/**
 * Executa e devolve o `SefazComunicacaoError`, provando que a chave e o XML
 * sao os da tentativa e identicos ao que o transporte recebeu.
 */
async function comunicacaoError(
  uc: TransmitNFeUseCase,
  capturado: Capturado,
  chave: string,
  modelo: '55' | '65' = '55'
): Promise<SefazComunicacaoError> {
  let capturadoErr: unknown;
  try {
    await uc.execute(nfeProps(modelo));
  } catch (err) {
    capturadoErr = err;
  }
  assert.ok(
    capturadoErr instanceof SefazComunicacaoError,
    `esperava SefazComunicacaoError, veio ${String(capturadoErr)}`
  );
  const err = capturadoErr;
  assert.ok(!(err instanceof SefazRejectError));
  assert.equal(capturado.chamadas, 1);
  assert.equal(err.chaveAcesso, chave);
  assert.match(err.chaveAcesso, /^\d{44}$/);
  assert.ok(err.xmlEnviado.includes(`<infNFe versao="4.00" Id="NFe${err.chaveAcesso}">`));
  // O transporte recebeu exatamente o envelope do xmlEnviado (mesmos bytes do <NFe>).
  assert.equal(capturado.envelope, buildAutorizacaoEnvelope(err.xmlEnviado));
  assert.ok(capturado.envelope.includes(semDeclaracao(err.xmlEnviado)));
  assert.ok(err.xmlEnviado.includes('<Signature'));
  assert.ok(err.message.includes(chave));
  return err;
}

describe('TransmitNFeUseCase — R16 falha de comunicacao apos o envio', () => {
  it('timeout do transporte (SefazTransportError ETIMEDOUT) → envio, nao definitivo', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const causa = new SefazTransportError('Timeout ao comunicar com SEFAZ', {
      etapa: 'envio',
      definitivo: false,
      codigo: 'ETIMEDOUT'
    });
    const t = falhaDepoisDoEnvio(cap, async () => {
      throw causa;
    });

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'envio');
    assert.equal(err.definitivo, false);
    assert.equal(err.httpStatus, undefined);
    assert.equal(err.cStat, undefined);
    assert.equal(err.causa, causa);
    assert.equal(err.cause, causa);
    assert.match(err.message, /Timeout/);
  });

  it('timeout de transporte customizado (Error sem codigo) → envio, nao definitivo', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const causa = new Error('request timed out');
    const t = falhaDepoisDoEnvio(cap, async () => {
      throw causa;
    });

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'envio');
    assert.equal(err.definitivo, false);
    assert.equal(err.causa, causa);
  });

  it('ECONNRESET (socket hang up) → envio, nao definitivo, causa preservada', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const causa = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    const t = falhaDepoisDoEnvio(cap, async () => {
      throw causa;
    });

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'envio');
    assert.equal(err.definitivo, false);
    assert.equal(err.causa, causa);
    assert.match(err.message, /socket hang up/);
  });

  it('ECONNRESET embrulhado no cause (DFeError do transporte antigo) → envio', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const raiz = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });
    const causa = new NFeError('Erro de conexao com SEFAZ: read ECONNRESET', raiz);
    const t = falhaDepoisDoEnvio(cap, async () => {
      throw causa;
    });

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'envio');
    assert.equal(err.definitivo, false);
  });

  it('ECONNREFUSED/DNS (antes do envio dos bytes) → conexao, nao definitivo', async () => {
    for (const code of ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']) {
      const cap: Capturado = { envelope: '', chamadas: 0 };
      const t = falhaDepoisDoEnvio(cap, async () => {
        throw Object.assign(new Error(`connect ${code}`), { code });
      });
      const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
      assert.equal(err.etapa, 'conexao', code);
      assert.equal(err.definitivo, false, code);
    }
  });

  it('HTTP 503 lancado pelo transporte → resposta, httpStatus 503, nao definitivo', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const t = falhaDepoisDoEnvio(cap, async () => {
      throw new SefazTransportError('Erro HTTP 503 ao comunicar com SEFAZ: Service Unavailable', {
        etapa: 'resposta',
        definitivo: false,
        httpStatus: 503
      });
    });

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.httpStatus, 503);
    assert.equal(err.definitivo, false);
  });

  it('HTTP 503 devolvido (transporte que resolve com status) → resposta, nao definitivo', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const t = falhaDepoisDoEnvio(cap, async () => ({
      xml: '<html><body>Service Unavailable</body></html>',
      statusCode: 503
    }));

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.httpStatus, 503);
    assert.equal(err.definitivo, false);
  });

  it('HTTP 403 → resposta, httpStatus 403, DEFINITIVO', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const t = falhaDepoisDoEnvio(cap, async () => {
      throw new SefazTransportError('Erro HTTP 403 ao comunicar com SEFAZ: Forbidden', {
        etapa: 'resposta',
        definitivo: true,
        httpStatus: 403
      });
    });

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.httpStatus, 403);
    assert.equal(err.definitivo, true);
  });

  it('HTTP 403 em erro generico (statusCode) e em status devolvido → definitivo', async () => {
    const cap1: Capturado = { envelope: '', chamadas: 0 };
    const t1 = falhaDepoisDoEnvio(cap1, async () => {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403 });
    });
    const e1 = await comunicacaoError(useCase(t1), cap1, CHAVE_55);
    assert.equal(e1.httpStatus, 403);
    assert.equal(e1.definitivo, true);

    const cap2: Capturado = { envelope: '', chamadas: 0 };
    const t2 = falhaDepoisDoEnvio(cap2, async () => ({ xml: 'Forbidden', statusCode: 403 }));
    const e2 = await comunicacaoError(useCase(t2), cap2, CHAVE_55);
    assert.equal(e2.httpStatus, 403);
    assert.equal(e2.definitivo, true);
  });

  it('TLS: certificado do cliente recusado/expirado → conexao, DEFINITIVO', async () => {
    const codigos = [
      'ERR_SSL_SSLV3_ALERT_CERTIFICATE_EXPIRED',
      'ERR_SSL_SSLV3_ALERT_BAD_CERTIFICATE',
      'ERR_SSL_TLSV1_ALERT_UNKNOWN_CA',
      'ERR_SSL_TLSV13_ALERT_CERTIFICATE_REQUIRED'
    ];
    for (const code of codigos) {
      const cap: Capturado = { envelope: '', chamadas: 0 };
      const t = falhaDepoisDoEnvio(cap, async () => {
        throw Object.assign(new Error(`ssl alert ${code}`), { code });
      });
      const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
      assert.equal(err.etapa, 'conexao', code);
      assert.equal(err.definitivo, true, code);
    }
  });

  it('SOAP sem Body (ex.: pagina HTML de proxy com HTTP 200) → resposta, nao definitivo', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const t = falhaDepoisDoEnvio(cap, async () => ({
      xml: '<html><body>Portal de acesso</body></html>',
      statusCode: 200
    }));

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.definitivo, false);
    assert.equal(err.httpStatus, undefined);
    assert.ok(err.causa instanceof NFeError);
    assert.match(err.message, /Body nao encontrado/);
  });

  it('resposta sem cStat → resposta, nao definitivo', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const t = falhaDepoisDoEnvio(cap, async () => ({
      xml: soap('<retEnviNFe><xMotivo>sem status</xMotivo></retEnviNFe>'),
      statusCode: 200
    }));

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.definitivo, false);
    assert.equal(err.cStat, undefined);
    assert.match(err.message, /sem cStat/);
  });

  it('lote 104 sem protNFe → resposta, nao definitivo', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const t = falhaDepoisDoEnvio(cap, async () => ({
      xml: retLote('104', 'Lote processado'),
      statusCode: 200
    }));

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.definitivo, false);
    assert.match(err.message, /sem protNFe/);
  });

  for (const [cStat, xMotivo] of [
    ['103', 'Lote recebido com sucesso'],
    ['105', 'Lote em processamento']
  ] as const) {
    it(`lote ${cStat} (sem resultado final) → SefazComunicacaoError com cStat, nunca rejeicao`, async () => {
      const cap: Capturado = { envelope: '', chamadas: 0 };
      const t = falhaDepoisDoEnvio(cap, async () => ({
        xml: retLote(cStat, xMotivo),
        statusCode: 200
      }));

      const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
      assert.equal(err.etapa, 'resposta');
      assert.equal(err.cStat, cStat);
      assert.equal(err.definitivo, false);
      assert.equal(err.httpStatus, undefined);
      assert.ok(err.message.includes(xMotivo));
    });
  }

  it('NFC-e (65): xmlEnviado inclui o infNFeSupl que foi ao transporte', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const t = falhaDepoisDoEnvio(cap, async () => {
      throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    });

    const err = await comunicacaoError(useCase(t, '65'), cap, CHAVE_65, '65');
    assert.ok(err.xmlEnviado.includes('<infNFeSupl>'));
    assert.ok(err.xmlEnviado.includes('<qrCode>'));
    assert.ok(cap.envelope.includes('<infNFeSupl>'));
  });

  it('transporte que lanca sincronamente tambem vira SefazComunicacaoError', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const t: SefazTransport = {
      send: (req: SefazRequest): Promise<SefazResponse> => {
        cap.chamadas++;
        cap.envelope = req.xml;
        throw Object.assign(new Error('write EPIPE'), { code: 'EPIPE' });
      }
    };

    const err = await comunicacaoError(useCase(t), cap, CHAVE_55);
    assert.equal(err.etapa, 'envio');
    assert.equal(err.definitivo, false);
  });
});

describe('TransmitNFeUseCase — R16 falhas ANTES do envio mantem o tipo atual', () => {
  function transporteNaoChamado(cap: Capturado): SefazTransport {
    return {
      send: async (): Promise<SefazResponse> => {
        cap.chamadas++;
        throw new Error('nao deveria transmitir');
      }
    };
  }

  it('regra de dominio invalida (finNFe 5 sem tpNFCredito) → NFeError sem chave', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const uc = useCase(transporteNaoChamado(cap));
    const nfe = nfeProps('55');
    const invalida = {
      ...nfe,
      identificacao: { ...nfe.identificacao, finalidade: 5 }
    } as NFeProps;

    await assert.rejects(
      () => uc.execute(invalida),
      (err: unknown) => {
        assert.ok(err instanceof NFeError);
        assert.ok(!(err instanceof SefazComunicacaoError));
        assert.equal((err as unknown as { chaveAcesso?: string }).chaveAcesso, undefined);
        return true;
      }
    );
    assert.equal(cap.chamadas, 0);
  });

  it('certificado que nao carrega → CertificateError sem chave', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const uc = new TransmitNFeUseCase({
      xmlBuilder: builder('55'),
      xmlSigner: signer,
      certificate: {
        load: async (): Promise<CertificateData> => {
          throw new CertificateError('Senha do certificado incorreta');
        }
      },
      transport: transporteNaoChamado(cap),
      environment: 'homologation',
      uf: 'MT'
    });

    await assert.rejects(
      () => uc.execute(nfeProps('55')),
      (err: unknown) => {
        assert.ok(err instanceof CertificateError);
        assert.ok(!(err instanceof SefazComunicacaoError));
        return true;
      }
    );
    assert.equal(cap.chamadas, 0);
  });

  it('assinatura que falha → erro original, sem chave e sem envio', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const falhaAssinatura = new CertificateError('Chave privada invalida');
    const uc = new TransmitNFeUseCase({
      xmlBuilder: builder('55'),
      xmlSigner: {
        sign: (): string => {
          throw falhaAssinatura;
        }
      },
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      transport: transporteNaoChamado(cap),
      environment: 'homologation',
      uf: 'MT'
    });

    await assert.rejects(
      () => uc.execute(nfeProps('55')),
      (err: unknown) => err === falhaAssinatura
    );
    assert.equal(cap.chamadas, 0);
  });

  it('XML assinado sem Id NFe+44 → NFeError antes do envio (sem chave, nada transmitido)', async () => {
    const cap: Capturado = { envelope: '', chamadas: 0 };
    const uc = new TransmitNFeUseCase({
      xmlBuilder: { build: (): string => '<NFe><infNFe versao="4.00"></infNFe></NFe>' },
      xmlSigner: { sign: (xml: string): string => xml },
      certificate: { load: async (): Promise<CertificateData> => mockCert },
      transport: transporteNaoChamado(cap),
      environment: 'homologation',
      uf: 'MT'
    });

    await assert.rejects(
      () => uc.execute(nfeProps('55')),
      (err: unknown) =>
        err instanceof NFeError &&
        !(err instanceof SefazComunicacaoError) &&
        /sem chave de acesso/.test(err.message)
    );
    assert.equal(cap.chamadas, 0);
  });
});

describe('TransmitNFeUseCase — R16 servico paralisado (108/109)', () => {
  for (const [cStat, xMotivo] of [
    ['108', 'Servico Paralisado Momentaneamente (curto prazo)'],
    ['109', 'Servico Paralisado sem Previsao']
  ] as const) {
    it(`cStat ${cStat} segue SefazRejectError, classificavel como servico paralisado`, async () => {
      const t: SefazTransport = {
        send: async (): Promise<SefazResponse> => ({
          xml: retLote(cStat, xMotivo),
          statusCode: 200
        })
      };

      await assert.rejects(
        () => useCase(t).execute(nfeProps('55')),
        (err: unknown) => {
          assert.ok(err instanceof SefazRejectError);
          assert.ok(!(err instanceof SefazComunicacaoError));
          assert.equal(err.cStat, cStat);
          assert.equal(err.servicoParalisado, true);
          assert.equal(ehServicoParalisado(err.cStat), true);
          assert.ok(err.xmlEnviado?.includes(`Id="NFe${CHAVE_55}"`));
          return true;
        }
      );
    });
  }

  it('rejeicao comum (cStat final) nao e servico paralisado', async () => {
    const t: SefazTransport = {
      send: async (): Promise<SefazResponse> => ({
        xml: retLote('215', 'Rejeicao: Falha no schema XML'),
        statusCode: 200
      })
    };

    await assert.rejects(
      () => useCase(t).execute(nfeProps('55')),
      (err: unknown) => {
        assert.ok(err instanceof SefazRejectError);
        assert.equal(err.servicoParalisado, false);
        assert.equal(ehServicoParalisado(err.cStat), false);
        return true;
      }
    );
  });
});
