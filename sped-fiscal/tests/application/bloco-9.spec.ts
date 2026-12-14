import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { autovalidar } from '@sped/index';
import { COMPRA_TRIBUTADA, TRIBUTADO, compra, cupom } from '../helpers/cenarios';
import { entradaBase, ficha, gerar, linhasDe, textoDe } from '../helpers/entrada';

const P1 = ficha('P1', { fatoresConversao: [{ unidade: 'CX', fator: '12' }] });

function comMovimento(): ReturnType<typeof gerar> {
  return gerar(
    entradaBase({
      entradas: [compra(1, [{ ...COMPRA_TRIBUTADA, codigoItem: 'P1', cfopEntrada: '1102' }])],
      itens: [P1],
      saidas: [cupom(1, [TRIBUTADO]), cupom(2, [TRIBUTADO])]
    })
  );
}

describe('Bloco 9 e estrutura do arquivo', () => {
  it('blocos B, D, G e K abertos sem dados e todos os blocos na ordem do leiaute', () => {
    const r = gerar(entradaBase());
    for (const bloco of ['B', 'D', 'G', 'K']) {
      assert.deepEqual(textoDe(r, `${bloco}001`), [`|${bloco}001|1|`]);
      assert.deepEqual(textoDe(r, `${bloco}990`), [`|${bloco}990|2|`]);
    }
    assert.deepEqual(textoDe(r, 'C001'), ['|C001|1|']);
    const blocos = linhasDe(r)
      .map((l) => l.reg.charAt(0))
      .filter((letra, i, todas) => letra !== todas[i - 1]);
    assert.equal(blocos.join(''), '0BCDEGHK19');
  });

  it('9900 conta todos os registros do arquivo, inclusive os do proprio bloco 9', () => {
    const r = comMovimento();
    const linhas = linhasDe(r);
    const contagem = new Map<string, number>();
    for (const linha of linhas) contagem.set(linha.reg, (contagem.get(linha.reg) ?? 0) + 1);
    const declarado = new Map(
      linhas.filter((l) => l.reg === '9900').map((l) => [l.campos[0], Number(l.campos[1])])
    );
    assert.deepEqual(declarado, contagem);
    assert.equal(declarado.get('C100'), 3);
    assert.equal(declarado.get('C190'), 3);
    assert.equal(declarado.get('9900'), contagem.size);
    assert.deepEqual(r.resumo.contagemPorRegistro, Object.fromEntries(contagem));
  });

  it('9990 conta o bloco 9 com o 9999, e o 9999 conta o arquivo inteiro', () => {
    const r = comMovimento();
    const linhas = linhasDe(r);
    const doBloco9 = linhas.filter((l) => l.reg.startsWith('9')).length;
    assert.deepEqual(textoDe(r, '9001'), ['|9001|0|']);
    assert.deepEqual(textoDe(r, '9990'), [`|9990|${doBloco9}|`]);
    assert.deepEqual(textoDe(r, '9999'), [`|9999|${linhas.length}|`]);
    assert.equal(linhas[linhas.length - 1].reg, '9999');
    assert.equal(r.resumo.totalLinhas, linhas.length);
    // C001 + 3 C100 + C170 + 3 C190 + 3 C191 + C990
    assert.deepEqual(textoDe(r, 'C990'), ['|C990|12|']);
  });

  it('texto com CR LF em toda linha e bytes em ISO 8859-1', () => {
    const base = entradaBase();
    const r = gerar({
      ...base,
      emitente: { ...base.emitente, razaoSocial: 'AÇÃO COMÉRCIO LTDA – FILIAL' }
    });
    const texto = r.arquivo?.texto ?? '';
    const bytes = r.arquivo?.bytes ?? new Uint8Array();
    assert.ok(texto.endsWith('|\r\n'));
    assert.equal(texto.split('\r\n').length - 1, r.resumo.totalLinhas);
    assert.ok(!/[^\r]\n/.test(texto));
    assert.equal(bytes.length, texto.length);
    const linha0000 = texto.split('\r\n')[0];
    // "–" nao existe no ISO 8859-1: vira "?" no texto e nos bytes, com aviso.
    assert.ok(linha0000.includes('AÇÃO COMÉRCIO LTDA ? FILIAL'));
    const posicao = texto.indexOf('Ç');
    assert.equal(bytes[posicao], 0xc7);
    assert.equal(Buffer.from(bytes).toString('latin1'), texto);
    assert.deepEqual(
      r.avisos.map((a) => a.codigo),
      ['CARACTERE_FORA_DO_LATIN1']
    );
  });

  it('"|" e quebra de linha em nome nao quebram o registro', () => {
    const base = entradaBase();
    const r = gerar({
      ...base,
      emitente: { ...base.emitente, razaoSocial: 'LOJA | EXEMPLO\nLTDA' }
    });
    assert.equal(linhasDe(r)[0].campos[4], 'LOJA EXEMPLO LTDA');
  });

  it('a autovalidacao acusa arquivo adulterado', () => {
    const linhas = linhasDe(comMovimento());
    assert.deepEqual(autovalidar(linhas), []);

    const semUmC190 = linhas.filter((l, i) => i !== linhas.findIndex((x) => x.reg === 'C190'));
    assert.ok(autovalidar(semUmC190).length > 0);

    const e110Errado = linhas.map((l) =>
      l.reg === 'E110' ? { ...l, campos: ['999,00', ...l.campos.slice(1)] } : l
    );
    assert.ok(autovalidar(e110Errado).some((f) => f.registro === 'E110'));

    const c100Errado = linhas.map((l) =>
      l.reg === 'C100' && l.campos[0] === '1'
        ? { ...l, campos: l.campos.map((c, i) => (i === 20 ? '1,00' : c)) }
        : l
    );
    assert.ok(autovalidar(c100Errado).some((f) => /VL_ICMS dos C190/.test(f.mensagem)));

    const semReducao = linhas.map((l) =>
      l.reg === 'C190' && l.campos[0] === '000'
        ? { ...l, campos: l.campos.map((c, i) => (i === 0 ? '020' : c)) }
        : l
    );
    assert.ok(autovalidar(semReducao).some((f) => /VL_RED_BC zerado/.test(f.mensagem)));

    const reducaoDemais = linhas.map((l) =>
      l.reg === 'C190' ? { ...l, campos: l.campos.map((c, i) => (i === 8 ? '0,01' : c)) } : l
    );
    assert.ok(autovalidar(reducaoDemais).some((f) => /maior que o VL_OPR/.test(f.mensagem)));

    const cfopDeSaidaNaEntrada = linhas.map((l, i) =>
      i === linhas.findIndex((x) => x.reg === 'C190')
        ? { ...l, campos: l.campos.map((c, j) => (j === 1 ? '5102' : c)) }
        : l
    );
    assert.ok(
      autovalidar(cfopDeSaidaNaEntrada).some((f) =>
        /CFOP 5102 em documento de entrada/.test(f.mensagem)
      )
    );

    const terceiroNaSaida = linhas.map((l) =>
      l.reg === 'C100' && l.campos[1] === '1'
        ? { ...l, campos: l.campos.map((c, i) => (i === 0 ? '1' : c)) }
        : l
    );
    assert.ok(
      autovalidar(terceiroNaSaida).some((f) =>
        /IND_EMIT 1\) com IND_OPER de saida/.test(f.mensagem)
      )
    );

    const semEndereco = linhas.map((l) =>
      l.reg === '0150' ? { ...l, campos: l.campos.map((c, i) => (i === 8 ? '' : c)) } : l
    );
    assert.ok(autovalidar(semEndereco).some((f) => /0150 com o campo END vazio/.test(f.mensagem)));

    const campoAMais = linhas.map((l) =>
      l.reg === 'C190' ? { ...l, campos: [...l.campos, ''] } : l
    );
    assert.ok(autovalidar(campoAMais).some((f) => /13 campos/.test(f.mensagem)));
  });
});
