import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { GerarDanfeUseCase } from '@nfe/application/use-cases/GerarDanfeUseCase';
import { parseNFeXml } from '@nfe/infra/danfe/xml-parser';
import { SAMPLE_NFE_XML } from './sample-nfe';
import { notaRegimeNormal, type OpcoesNota } from './sample-nfe-regime-normal';
import { textoMaisBaixo, textoPorPagina } from './texto-pdf';

const paginas = async (o?: OpcoesNota): Promise<string[]> =>
  textoPorPagina(await new GerarDanfeUseCase().execute(notaRegimeNormal(o)));
const texto = async (o?: OpcoesNota): Promise<string> => (await paginas(o)).join('\n');

describe('DANFE 55 — leiaute da NT 2026.010', () => {
  it('imprime regime, totais e tributos da Reforma por item', async () => {
    const t = await texto();
    for (const esperado of [
      'CÓDIGO DO REGIME TRIBUTÁRIO',
      '3 - REGIME NORMAL',
      'TOTAL DOS PRODUTOS E TOTAL DA NOTA',
      'TOTAL DO ICMS / IPI',
      'TOTAL DO IBS / CBS / IS',
      'cClassTrib 000001',
      'NCM 93063000',
      '650,00', // base do ICMS
      '611,11', // base do IBS/CBS, lida no grupo proprio
      '0,10%',
      '0,90%',
      '12,00%',
      '5,50',
      'Galpão 3',
      '110000001',
      'Loja & Teste Ltda'
    ]) {
      assert.ok(t.includes(esperado), `faltou "${esperado}" em:\n${t}`);
    }
  });

  it('CST com a origem em 3 digitos; Simples sai como CSOSN de 4 digitos', async () => {
    const normal = await texto();
    assert.ok(normal.includes('CST 000'));
    const simples = textoPorPagina(await new GerarDanfeUseCase().execute(SAMPLE_NFE_XML)).join(
      '\n'
    );
    assert.ok(simples.includes('CSOSN 0102'));
    assert.ok(simples.includes('1 - SIMPLES NACIONAL'));
    assert.ok(!simples.includes('CST 0'));
  });

  it('com reducao de aliquota mostra a aliquota efetiva, nunca a cheia', async () => {
    const t = await texto({ comReducao: true });
    assert.ok(t.includes('0,04%'));
    assert.ok(!t.includes('0,90%'));
  });

  it('IS e ISSQN nao se confundem', async () => {
    const so = parseNFeXml(notaRegimeNormal({ comIssqn: true }));
    assert.equal(so.produtos[0].impostoSeletivo, undefined);
    assert.equal(so.produtos[0].bcIcms, '650.00');
    const t = await texto({ comIssqn: true });
    assert.ok(t.includes('CÁLCULO DO ISSQN'));
    const comIs = await texto({ comIs: true });
    assert.ok(comIs.includes('3,00%'));
    assert.ok(comIs.includes('21,00'));
    assert.ok(!comIs.includes('CÁLCULO DO ISSQN'));
  });

  it('campo condicional ausente ou zerado nao e impresso', async () => {
    const t = await texto();
    for (const ausente of ['VALOR DO FCP', 'DIFAL', 'MONOFÁSIC', 'FATURA', 'ISSQN']) {
      assert.ok(!t.includes(ausente), `nao deveria imprimir "${ausente}"`);
    }
    const com = await texto({ fcp: '14.00', difal: '35.00' });
    assert.ok(com.includes('VALOR DO FCP'));
    assert.ok(com.includes('14,00'));
    assert.ok(com.includes('VALOR DO DIFAL NA UF DE DESTINO'));
    assert.ok(com.includes('35,00'));
  });

  it('nota sem IBS/CBS no XML nao ganha zero inventado', () => {
    const d = parseNFeXml(SAMPLE_NFE_XML);
    assert.equal(d.totais.ibsCbs, undefined);
    assert.equal(d.produtos[0].ibsCbs, undefined);
  });

  it('muitos itens: chave, folha X/Y e cabecalho da tabela em todas as paginas', async () => {
    const ps = await paginas({ itens: 45, descricao: 'Descrição comprida '.repeat(6).trim() });
    assert.ok(ps.length > 1);
    ps.forEach((p, i) => {
      assert.ok(p.includes(`FOLHA ${i + 1}/${ps.length}`), `folha ${i + 1}`);
      assert.ok(p.includes('2726 1211 2223'), `chave na folha ${i + 1}`);
      assert.ok(p.includes('127260000000001'), `protocolo na folha ${i + 1}`);
    });
    const t = ps.join('\n');
    for (let n = 1; n <= 45; n++) assert.ok(t.includes(`Cód. ${n}]`), `item ${n}`);
  });

  it('descricao, informacao do item e informacoes complementares saem inteiras', async () => {
    const descricao = `Munição ${'abc '.repeat(26)}FIMDADESCRICAO`;
    const infAdProd = `${'lote xyz '.repeat(50)}FIMDOITEM`;
    const infCpl = `${'texto legal '.repeat(400)}FIMDASINFORMACOES`;
    const t = await texto({ descricao, infAdProd, infCpl });
    assert.ok(t.includes('FIMDADESCRICAO'));
    assert.ok(t.includes('FIMDOITEM'));
    assert.ok(t.includes('FIMDASINFORMACOES'));
  });

  it('todas as duplicatas sao impressas', async () => {
    const t = await texto({ duplicatas: 10 });
    for (let n = 1; n <= 10; n++) assert.ok(t.includes(String(n).padStart(3, '0')), `dup ${n}`);
    assert.equal(t.split('15/01/2027').length - 1, 10);
  });

  it('nenhum quadro sai fora da folha, com qualquer quantidade de duplicatas', async () => {
    for (let n = 0; n <= 200; n += 3) {
      const pdf = await new GerarDanfeUseCase().execute(
        notaRegimeNormal({ duplicatas: n, volumes: 2, fcp: '14.00', comIssqn: true })
      );
      assert.ok(textoMaisBaixo(pdf) >= 28, `${n} duplicatas: texto a ${textoMaisBaixo(pdf)} pt`);
    }
  });

  it('ICMS sem a origem no XML imprime so o codigo, sem inventar o zero', async () => {
    const d = parseNFeXml(notaRegimeNormal({ semOrigem: true }));
    assert.equal(d.produtos[0].situacaoTributaria?.codigo, '00');
    const linhas = (await texto({ semOrigem: true })).split('\n').map((l) => l.trim());
    assert.ok(linhas.includes('CST 00'));
    assert.ok(!linhas.includes('CST 000'));
  });

  it('todos os volumes do transporte sao impressos', async () => {
    const t = await texto({ volumes: 3 });
    for (let n = 1; n <= 3; n++) assert.ok(t.includes(`ESPECIE${n}`), `volume ${n}`);
  });

  it('formas de pagamento 21 e 22 saem pelo nome', async () => {
    assert.ok((await texto({ tPag: '21' })).includes('Credito em Loja'));
    assert.ok((await texto({ tPag: '22' })).includes('Pagamento Eletronico nao Informado'));
  });

  it('homologacao leva marca em todas as paginas; producao nao', async () => {
    const ps = await paginas({ tpAmb: 2, itens: 45 });
    assert.ok(ps.length > 1);
    for (const p of ps) assert.ok(p.includes('SEM VALOR FISCAL'));
    assert.ok(!(await texto()).includes('SEM VALOR FISCAL'));
  });

  it('XML sem protNFe usa o protocolo do registro; sem registro fica em branco', async () => {
    const xml = notaRegimeNormal({ comProtocolo: false });
    const com = textoPorPagina(
      await new GerarDanfeUseCase().execute(xml, {
        protocoloDoRegistro: { numero: '127269999999999', dataHora: '2026-12-15T11:14:30-03:00' }
      })
    ).join('\n');
    assert.ok(com.includes('127269999999999 - 15/12/2026 11:14:30'));
    const doXml = textoPorPagina(
      await new GerarDanfeUseCase().execute(notaRegimeNormal(), {
        protocoloDoRegistro: { numero: '127269999999999' }
      })
    ).join('\n');
    assert.ok(doXml.includes('127260000000001 - 15/12/2026 09:41:44'));
    assert.ok(!doXml.includes('127269999999999'));
  });

  it('hora impressa e a do XML, em qualquer fuso do servidor', () => {
    const saida = execFileSync(
      process.execPath,
      [
        resolve('node_modules/tsx/dist/cli.mjs'),
        '-e',
        "import { parseNFeXml } from './src/infra/danfe/xml-parser'; import { notaRegimeNormal } from './tests/infra/danfe/sample-nfe-regime-normal'; console.log(parseNFeXml(notaRegimeNormal()).dataAutorizacao);"
      ],
      { env: { ...process.env, TZ: 'UTC' }, encoding: 'utf8' }
    );
    assert.equal(saida.trim(), '15/12/2026 09:41:44');
  });

  it('espelho nao ganha pagina em branco e nao leva chave nem protocolo', async () => {
    const dados = parseNFeXml(notaRegimeNormal({ comProtocolo: false }));
    const ps = textoPorPagina(await new GerarDanfeUseCase().executarEspelho(dados, 'pendencia 1'));
    assert.equal(ps.length, 1);
    assert.ok(ps[0].includes('ESPELHO'));
    assert.ok(!ps[0].includes('2726 1211 2223'));
  });
});
