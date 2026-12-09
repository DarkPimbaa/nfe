import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createHttpsServer, Server } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NodeHttpSefazTransport } from '@core/infra/transport/NodeHttpSefazTransport';
import { SefazTransportError } from '@core/shared/errors/SefazTransportError';
import { DFeError } from '@core/shared/errors/DFeError';
import { generateTestCertificate } from '../../helpers/generate-test-certificate';

// R16: o transporte padrao diz em que etapa falhou (conexao/envio/resposta),
// propaga o status HTTP e marca como definitivo 4xx e certificado recusado.

type ParServidor = { key: Buffer; cert: Buffer };

function gerarCertificadoServidor(): ParServidor {
  const dir = mkdtempSync(join(tmpdir(), 'sefaz-srv-'));
  try {
    const keyPath = join(dir, 'key.pem');
    const certPath = join(dir, 'cert.pem');
    execFileSync('openssl', ['genrsa', '-out', keyPath, '2048'], { stdio: 'pipe' });
    execFileSync(
      'openssl',
      [
        'req',
        '-new',
        '-x509',
        '-key',
        keyPath,
        '-out',
        certPath,
        '-days',
        '2',
        '-subj',
        '/CN=localhost'
      ],
      { stdio: 'pipe' }
    );
    return { key: readFileSync(keyPath), cert: readFileSync(certPath) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

const ENVELOPE =
  '<soap:Envelope><soap:Body><nfeDadosMsg>teste</nfeDadosMsg></soap:Body></soap:Envelope>';

describe('NodeHttpSefazTransport — falhas tipadas (R16)', () => {
  let parServidor: ParServidor;
  let cliente: { pfx: Buffer; password: string };
  let servidor: Server;
  let porta: number;
  let handler: Handler = (_req, res) => res.end('ok');
  let recebido = '';

  before(async () => {
    parServidor = gerarCertificadoServidor();
    cliente = generateTestCertificate();
    servidor = createHttpsServer({ key: parServidor.key, cert: parServidor.cert }, (req, res) => {
      handler(req, res);
    });
    await new Promise<void>((resolve) => servidor.listen(0, '127.0.0.1', resolve));
    porta = (servidor.address() as AddressInfo).port;
  });

  after(async () => {
    servidor.closeAllConnections();
    await new Promise<void>((resolve) => servidor.close(() => resolve()));
  });

  function enviar(timeout = 5000, urlPorta = porta): Promise<unknown> {
    const transport = new NodeHttpSefazTransport({ timeout });
    return transport.send({
      url: `https://127.0.0.1:${urlPorta}/ws/NFeAutorizacao4`,
      soapAction: 'acao',
      xml: ENVELOPE,
      pfx: cliente.pfx,
      password: cliente.password
    });
  }

  /** Le o corpo inteiro (prova que os bytes chegaram) e so entao age. */
  function depoisDeReceber(acao: Handler): Handler {
    return (req, res) => {
      const partes: Buffer[] = [];
      req.on('data', (c: Buffer) => partes.push(c));
      req.on('end', () => {
        recebido = Buffer.concat(partes).toString('utf-8');
        acao(req, res);
      });
    };
  }

  async function falhaDe(p: Promise<unknown>): Promise<SefazTransportError> {
    try {
      await p;
    } catch (err) {
      assert.ok(err instanceof SefazTransportError, `esperava SefazTransportError: ${String(err)}`);
      assert.ok(err instanceof DFeError);
      return err;
    }
    assert.fail('esperava falha');
  }

  it('2xx resolve com o corpo', async () => {
    handler = depoisDeReceber((_req, res) => res.end('<ret>ok</ret>'));
    const r = (await enviar()) as { xml: string; statusCode: number };
    assert.equal(r.xml, '<ret>ok</ret>');
    assert.equal(r.statusCode, 200);
    assert.equal(recebido, ENVELOPE);
  });

  it('HTTP 503 → resposta, httpStatus 503, nao definitivo', async () => {
    recebido = '';
    handler = depoisDeReceber((_req, res) => {
      res.statusCode = 503;
      res.end('Service Unavailable');
    });
    const err = await falhaDe(enviar());
    assert.equal(recebido, ENVELOPE);
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.httpStatus, 503);
    assert.equal(err.definitivo, false);
    assert.match(err.message, /HTTP 503/);
  });

  it('HTTP 403 → resposta, httpStatus 403, DEFINITIVO', async () => {
    handler = depoisDeReceber((_req, res) => {
      res.statusCode = 403;
      res.end('Forbidden');
    });
    const err = await falhaDe(enviar());
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.httpStatus, 403);
    assert.equal(err.definitivo, true);
  });

  it('conexao derrubada apos receber a requisicao (ECONNRESET) → envio', async () => {
    recebido = '';
    handler = depoisDeReceber((req) => {
      req.socket.destroy();
    });
    const err = await falhaDe(enviar());
    assert.equal(recebido, ENVELOPE);
    assert.equal(err.etapa, 'envio');
    assert.equal(err.definitivo, false);
    assert.equal(err.codigo, 'ECONNRESET');
  });

  it('timeout esperando a resposta → envio, ETIMEDOUT', async () => {
    recebido = '';
    handler = depoisDeReceber(() => {
      // nunca responde
    });
    const err = await falhaDe(enviar(300));
    assert.equal(recebido, ENVELOPE);
    assert.equal(err.etapa, 'envio');
    assert.equal(err.codigo, 'ETIMEDOUT');
    assert.equal(err.definitivo, false);
    assert.match(err.message, /Timeout/);
  });

  it('resposta interrompida no meio do corpo → resposta', async () => {
    handler = depoisDeReceber((req, res) => {
      res.writeHead(200, { 'Content-Length': '1000' });
      res.write('<retEnviNFe><cStat>1');
      setTimeout(() => req.socket.destroy(), 20);
    });
    const err = await falhaDe(enviar());
    assert.equal(err.etapa, 'resposta');
    assert.equal(err.definitivo, false);
  });

  it('porta fechada (ECONNREFUSED) → conexao, nao definitivo', async () => {
    const tmp = createHttpsServer({ key: parServidor.key, cert: parServidor.cert });
    await new Promise<void>((resolve) => tmp.listen(0, '127.0.0.1', resolve));
    const portaFechada = (tmp.address() as AddressInfo).port;
    await new Promise<void>((resolve) => tmp.close(() => resolve()));

    const err = await falhaDe(enviar(5000, portaFechada));
    assert.equal(err.etapa, 'conexao');
    assert.equal(err.codigo, 'ECONNREFUSED');
    assert.equal(err.definitivo, false);
  });

  for (const maxVersion of ['TLSv1.2', 'TLSv1.3'] as const) {
    it(`certificado do cliente recusado (mTLS, ${maxVersion}): definitivo so com alerta TLS`, async () => {
      // Servidor exige certificado de cliente de uma CA que o cliente nao tem.
      // Quando o alerta TLS chega ao cliente (ERR_SSL_*_ALERT_*), a falha e
      // `conexao` + definitivo. Quando o servidor derruba a conexao e o alerta
      // se perde no RST (o servidor Node no Windows faz isso), o cliente so ve
      // ECONNRESET: indistinguivel de queda de rede → NAO definitivo (conservador:
      // o chamador consulta a chave antes de qualquer reemissao).
      const mtls = createHttpsServer(
        {
          key: parServidor.key,
          cert: parServidor.cert,
          ca: [parServidor.cert],
          requestCert: true,
          rejectUnauthorized: true,
          maxVersion
        },
        (_req, res) => res.end('nao deveria chegar aqui')
      );
      await new Promise<void>((resolve) => mtls.listen(0, '127.0.0.1', resolve));
      const portaMtls = (mtls.address() as AddressInfo).port;
      try {
        const err = await falhaDe(enviar(5000, portaMtls));
        const alertaTls = /^ERR_SSL_\w+_ALERT_/.test(err.codigo ?? '');
        assert.equal(err.definitivo, alertaTls, `codigo observado: ${err.codigo}`);
        if (alertaTls) {
          assert.equal(err.etapa, 'conexao');
        } else {
          assert.equal(err.codigo, 'ECONNRESET');
          assert.ok(['conexao', 'envio'].includes(err.etapa), err.etapa);
        }
      } finally {
        mtls.closeAllConnections();
        await new Promise<void>((resolve) => mtls.close(() => resolve()));
      }
    });
  }

  it('PFX com senha errada → conexao, DEFINITIVO (nada enviado)', async () => {
    recebido = '';
    handler = depoisDeReceber((_req, res) => res.end('ok'));
    const transport = new NodeHttpSefazTransport({ timeout: 5000 });
    const err = await falhaDe(
      transport.send({
        url: `https://127.0.0.1:${porta}/ws`,
        soapAction: 'acao',
        xml: ENVELOPE,
        pfx: cliente.pfx,
        password: 'senha-errada'
      })
    );
    assert.equal(recebido, '');
    assert.equal(err.etapa, 'conexao');
    assert.equal(err.definitivo, true, `codigo/mensagem: ${err.codigo} ${err.message}`);
  });
});
