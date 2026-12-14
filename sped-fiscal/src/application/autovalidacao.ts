import { Registro } from '@sped/domain/registro';
import { Pendencia } from '@sped/domain/resultado';
import { campoParaCentavos } from '@sped/shared/decimal';

/**
 * Quantidade de campos de cada registro, contando o REG.
 * Fonte: NT 2026.001 v1.0 (leiaute 021), tabelas de cada registro.
 */
export const CAMPOS_POR_REGISTRO: Readonly<Record<string, number>> = {
  '0000': 15,
  '0001': 2,
  '0005': 10,
  '0100': 14,
  '0150': 13,
  '0175': 4,
  '0190': 3,
  '0200': 13,
  '0205': 5,
  '0220': 4,
  '0990': 2,
  B001: 2,
  B990: 2,
  C001: 2,
  C100: 29,
  C170: 38,
  C190: 12,
  C191: 4,
  C990: 2,
  D001: 2,
  D990: 2,
  E001: 2,
  E100: 3,
  E110: 15,
  E111: 5,
  E116: 10,
  E990: 2,
  G001: 2,
  G990: 2,
  H001: 2,
  H005: 4,
  H010: 11,
  H990: 2,
  K001: 2,
  K990: 2,
  '1001': 2,
  '1010': 14,
  '1601': 6,
  '1990': 2,
  '9001': 2,
  '9900': 3,
  '9990': 2,
  '9999': 2
};

/** Campo pelo numero do leiaute (01 = REG). */
function campo(linha: Registro, numero: number): string {
  return numero === 1 ? linha.reg : (linha.campos[numero - 2] ?? '');
}

function valor(linha: Registro, numero: number): number {
  return campoParaCentavos(campo(linha, numero));
}

function falha(mensagem: string, registro: string, referencia?: string): Pendencia {
  return { codigo: 'AUTOVALIDACAO', mensagem, registro, referencia };
}

function conferirEstrutura(linhas: readonly Registro[], falhas: Pendencia[]): void {
  for (const linha of linhas) {
    const esperado = CAMPOS_POR_REGISTRO[linha.reg];
    if (esperado === undefined) {
      falhas.push(falha(`Registro ${linha.reg} nao previsto pelo gerador`, linha.reg));
    } else if (linha.campos.length + 1 !== esperado) {
      falhas.push(
        falha(
          `Registro ${linha.reg} com ${linha.campos.length + 1} campos (leiaute: ${esperado})`,
          linha.reg
        )
      );
    }
    if (linha.campos.some((c) => /[|\u0000-\u001f]/.test(c))) {
      falhas.push(
        falha(`Registro ${linha.reg} com "|" ou caractere de controle em campo`, linha.reg)
      );
    }
  }
}

type Documento = { c100: Registro; c170: Registro[]; c190: Registro[]; c191: number };

function documentos(linhas: readonly Registro[]): Documento[] {
  const docs: Documento[] = [];
  for (const linha of linhas) {
    if (linha.reg === 'C100') docs.push({ c100: linha, c170: [], c190: [], c191: 0 });
    const atual = docs[docs.length - 1];
    if (!atual) continue;
    if (linha.reg === 'C170') atual.c170.push(linha);
    if (linha.reg === 'C190') atual.c190.push(linha);
    if (linha.reg === 'C191') atual.c191 += 1;
  }
  return docs;
}

/** Soma dos C190 = totais do C100 (Guia 3.2.4, C100 campos 21 a 25, p. 68-69). */
function conferirDocumentos(docs: readonly Documento[], falhas: Pendencia[]): void {
  // [campo do C100, campo do C190, nome]
  const pares: ReadonlyArray<readonly [number, number, string]> = [
    [21, 6, 'VL_BC_ICMS'],
    [22, 7, 'VL_ICMS'],
    [23, 8, 'VL_BC_ICMS_ST'],
    [24, 9, 'VL_ICMS_ST'],
    [25, 11, 'VL_IPI']
  ];
  for (const doc of docs) {
    const chave = campo(doc.c100, 9);
    const cancelado = campo(doc.c100, 6) === '02';
    const propria = campo(doc.c100, 3) === '0';
    const entrada = campo(doc.c100, 2) === '0';
    // Guia 3.2.4, C100 campo 03 (p. 66): documento de terceiros so entra.
    if (!propria && !entrada) {
      falhas.push(falha('C100 de terceiros (IND_EMIT 1) com IND_OPER de saida', 'C100', chave));
    }
    if (cancelado) {
      const preenchidos = doc.c100.campos.slice(8).some((c) => c !== '');
      if (preenchidos || doc.c170.length + doc.c190.length > 0 || campo(doc.c100, 4) !== '') {
        falhas.push(
          falha('C100 cancelado com campo ou registro filho alem da excecao', 'C100', chave)
        );
      }
      continue;
    }
    if (propria && doc.c170.length > 0) {
      falhas.push(falha('Documento de emissao propria com C170', 'C170', chave));
    }
    if (!propria && doc.c170.length === 0) {
      falhas.push(falha('Documento de terceiros sem C170', 'C170', chave));
    }
    if (doc.c190.length === 0) {
      falhas.push(falha('Documento sem registro analitico C190', 'C190', chave));
    }
    const combinacoes = new Set(
      doc.c190.map((l) => `${campo(l, 2)}|${campo(l, 3)}|${campo(l, 4)}`)
    );
    if (combinacoes.size !== doc.c190.length) {
      falhas.push(
        falha('C190 repetido para a mesma combinacao de CST, CFOP e aliquota', 'C190', chave)
      );
    }
    for (const linha of doc.c190) {
      const cst = campo(linha, 2);
      const reducao = valor(linha, 10);
      // Guia 3.2.4, C190 campo 03 (p. 107): entrada com CFOP 1, 2 ou 3; saida com 5, 6 ou 7.
      if (!(entrada ? /^[123]/ : /^[567]/).test(campo(linha, 3))) {
        falhas.push(
          falha(
            `C190 com CFOP ${campo(linha, 3)} em documento de ${entrada ? 'entrada' : 'saida'}`,
            'C190',
            chave
          )
        );
      }
      // Guia 3.2.4, C190 campo 10 (p. 108): maior que zero com CST x20/x70.
      if (/(20|70)$/.test(cst) && reducao <= 0) {
        falhas.push(falha(`C190 com CST ${cst} e VL_RED_BC zerado`, 'C190', chave));
      }
      // Sanidade da linha agregada: a parte reduzida mais a base tributada nao
      // passa do valor da operacao (serve de conferencia, nunca de valor).
      if (reducao > 0 && reducao + valor(linha, 6) > valor(linha, 5)) {
        falhas.push(
          falha(
            `C190 com CST ${cst}: VL_RED_BC (${reducao}) + VL_BC_ICMS (${valor(linha, 6)}) ` +
              `maior que o VL_OPR (${valor(linha, 5)}), em centavos`,
            'C190',
            chave
          )
        );
      }
    }
    for (const [doC100, doC190, nome] of pares) {
      const soma = doc.c190.reduce((total, linha) => total + valor(linha, doC190), 0);
      if (soma !== valor(doc.c100, doC100)) {
        falhas.push(
          falha(
            `Soma do ${nome} dos C190 (${soma}) diferente do C100 (${valor(doc.c100, doC100)}), ` +
              'em centavos',
            'C190',
            chave
          )
        );
      }
    }
    if (!propria) {
      const itens = doc.c170.reduce((total, linha) => total + valor(linha, 7), 0);
      if (itens !== valor(doc.c100, 16)) {
        falhas.push(
          falha(
            `Soma do VL_ITEM dos C170 (${itens}) diferente do VL_MERC do C100 ` +
              `(${valor(doc.c100, 16)}), em centavos`,
            'C170',
            chave
          )
        );
      }
    }
  }
}

/** E110 fechado e soma dos E116 = ICMS a recolher + debitos especiais (Guia 3.2.4, p. 226-233). */
function conferirApuracao(
  linhas: readonly Registro[],
  docs: readonly Documento[],
  falhas: Pendencia[]
): void {
  const e110 = linhas.filter((l) => l.reg === 'E110');
  if (e110.length !== 1) {
    falhas.push(falha(`Arquivo com ${e110.length} registros E110 (esperado 1)`, 'E110'));
    return;
  }
  const apuracao = e110[0];
  const somaDoIcms = (operacao: string): number =>
    docs
      .filter((d) => campo(d.c100, 2) === operacao)
      .reduce((t, d) => t + d.c190.reduce((s, l) => s + valor(l, 7), 0), 0);
  if (somaDoIcms('1') !== valor(apuracao, 2)) {
    falhas.push(falha('VL_TOT_DEBITOS diferente da soma do VL_ICMS dos C190 de saida', 'E110'));
  }
  if (somaDoIcms('0') !== valor(apuracao, 6)) {
    falhas.push(falha('VL_TOT_CREDITOS diferente da soma do VL_ICMS dos C190 de entrada', 'E110'));
  }
  const e111 = linhas.filter((l) => l.reg === 'E111');
  const ajustes = (utilizacao: string): number =>
    e111
      .filter((l) => campo(l, 2).charAt(2) === '0' && campo(l, 2).charAt(3) === utilizacao)
      .reduce((t, l) => t + valor(l, 4), 0);
  const conferencias: ReadonlyArray<readonly [number, number, string]> = [
    [4, ajustes('0'), 'VL_TOT_AJ_DEBITOS'],
    [5, ajustes('1'), 'VL_ESTORNOS_CRED'],
    [8, ajustes('2'), 'VL_TOT_AJ_CREDITOS'],
    [9, ajustes('3'), 'VL_ESTORNOS_DEB'],
    [12, ajustes('4'), 'VL_TOT_DED'],
    [15, ajustes('5'), 'DEB_ESP']
  ];
  for (const [numero, esperado, nome] of conferencias) {
    if (valor(apuracao, numero) !== esperado) {
      falhas.push(falha(`${nome} diferente da soma dos ajustes E111 correspondentes`, 'E110'));
    }
  }
  const expressao =
    valor(apuracao, 2) +
    valor(apuracao, 3) +
    valor(apuracao, 4) +
    valor(apuracao, 5) -
    (valor(apuracao, 6) +
      valor(apuracao, 7) +
      valor(apuracao, 8) +
      valor(apuracao, 9) +
      valor(apuracao, 10));
  const apurado = expressao > 0 ? expressao : 0;
  const liquido = expressao - valor(apuracao, 12);
  if (valor(apuracao, 11) !== apurado) {
    falhas.push(falha('VL_SLD_APURADO nao fecha com debitos menos creditos', 'E110'));
  }
  if (valor(apuracao, 13) !== (liquido > 0 ? liquido : 0)) {
    falhas.push(falha('VL_ICMS_RECOLHER nao fecha com saldo apurado menos deducoes', 'E110'));
  }
  if (valor(apuracao, 14) !== (liquido < 0 ? -liquido : 0)) {
    falhas.push(falha('VL_SLD_CREDOR_TRANSPORTAR nao fecha com a apuracao', 'E110'));
  }
  const obrigacoes = linhas.filter((l) => l.reg === 'E116').reduce((t, l) => t + valor(l, 3), 0);
  if (obrigacoes !== valor(apuracao, 13) + valor(apuracao, 15)) {
    falhas.push(
      falha(
        `Soma dos E116 (${obrigacoes}) diferente de ICMS a recolher mais debitos especiais ` +
          `(${valor(apuracao, 13) + valor(apuracao, 15)}), em centavos`,
        'E116'
      )
    );
  }
}

function conjunto(linhas: readonly Registro[], reg: string, numero: number): Set<string> {
  return new Set(linhas.filter((l) => l.reg === reg).map((l) => campo(l, numero)));
}

/** Tabelas do bloco 0: tudo que e referenciado existe, e nada sobra. */
function conferirCadastros(linhas: readonly Registro[], falhas: Pendencia[]): void {
  const participantes = conjunto(linhas, '0150', 2);
  const referenciados = new Set(
    [
      ...conjunto(linhas, 'C100', 4),
      ...conjunto(linhas, '1601', 2),
      ...conjunto(linhas, '1601', 3)
    ].filter((c) => c !== '')
  );
  for (const codigo of referenciados) {
    if (!participantes.has(codigo)) falhas.push(falha('Participante sem 0150', '0150', codigo));
  }
  for (const codigo of participantes) {
    if (!referenciados.has(codigo)) falhas.push(falha('0150 sem uso no arquivo', '0150', codigo));
  }
  if (participantes.size !== linhas.filter((l) => l.reg === '0150').length) {
    falhas.push(falha('0150 com COD_PART repetido', '0150'));
  }
  // Guia 3.2.4, 0150 campo 10 (p. 34): END obrigatorio.
  for (const linha of linhas.filter((l) => l.reg === '0150')) {
    if (campo(linha, 10) === '') {
      falhas.push(falha('0150 com o campo END vazio', '0150', campo(linha, 2)));
    }
  }

  const itens = conjunto(linhas, '0200', 2);
  const itensUsados = new Set([...conjunto(linhas, 'C170', 3), ...conjunto(linhas, 'H010', 2)]);
  for (const codigo of itensUsados) {
    if (!itens.has(codigo)) falhas.push(falha('Item sem 0200', '0200', codigo));
  }
  for (const codigo of itens) {
    if (!itensUsados.has(codigo)) falhas.push(falha('0200 sem uso no arquivo', '0200', codigo));
  }

  const unidades = conjunto(linhas, '0190', 2);
  const unidadesUsadas = new Set([
    ...conjunto(linhas, '0200', 6),
    ...conjunto(linhas, '0220', 2),
    ...conjunto(linhas, 'C170', 6),
    ...conjunto(linhas, 'H010', 3)
  ]);
  for (const codigo of unidadesUsadas) {
    if (!unidades.has(codigo)) falhas.push(falha('Unidade sem 0190', '0190', codigo));
  }
  for (const codigo of unidades) {
    if (!unidadesUsadas.has(codigo)) falhas.push(falha('0190 sem uso no arquivo', '0190', codigo));
  }

  const h005 = linhas.filter((l) => l.reg === 'H005');
  if (h005.length === 1) {
    const soma = linhas.filter((l) => l.reg === 'H010').reduce((t, l) => t + valor(l, 6), 0);
    if (soma !== valor(h005[0], 3)) {
      falhas.push(falha('VL_INV do H005 diferente da soma do VL_ITEM dos H010', 'H005'));
    }
  }
}

/** 9900, 9990, 9999 e os X990 batendo com o arquivo (Guia 3.2.4, p. 364-366). */
function conferirContagens(linhas: readonly Registro[], falhas: Pendencia[]): void {
  const contagem = new Map<string, number>();
  for (const linha of linhas) contagem.set(linha.reg, (contagem.get(linha.reg) ?? 0) + 1);
  const declarados = new Map<string, number>();
  for (const linha of linhas.filter((l) => l.reg === '9900')) {
    if (declarados.has(campo(linha, 2))) {
      falhas.push(falha('9900 repetido para o mesmo registro', '9900', campo(linha, 2)));
    }
    declarados.set(campo(linha, 2), Number(campo(linha, 3)));
  }
  for (const [reg, quantidade] of contagem) {
    if (declarados.get(reg) !== quantidade) {
      falhas.push(
        falha(
          `9900 de ${reg} informa ${declarados.get(reg) ?? 'nada'}; o arquivo tem ${quantidade}`,
          '9900',
          reg
        )
      );
    }
  }
  for (const reg of declarados.keys()) {
    if (!contagem.has(reg)) falhas.push(falha('9900 de registro que nao existe', '9900', reg));
  }
  const ultimo = linhas[linhas.length - 1];
  if (!ultimo || ultimo.reg !== '9999' || Number(campo(ultimo, 2)) !== linhas.length) {
    falhas.push(falha('9999 nao e a ultima linha ou nao bate com o total de linhas', '9999'));
  }
  if (linhas[0]?.reg !== '0000') falhas.push(falha('O arquivo nao comeca pelo 0000', '0000'));
  for (const letra of ['0', 'B', 'C', 'D', 'E', 'G', 'H', 'K', '1', '9']) {
    const doBloco = linhas.filter((l) => l.reg.charAt(0) === letra);
    const encerramento = doBloco.filter((l) => l.reg === `${letra}990`);
    const abertura = doBloco.filter((l) => l.reg === `${letra}001`);
    if (encerramento.length !== 1 || abertura.length !== 1) {
      falhas.push(falha(`Bloco ${letra} sem abertura ou encerramento unicos`, `${letra}990`));
      continue;
    }
    // O 9990 conta tambem o 9999; os demais contam as linhas do proprio bloco.
    if (Number(campo(encerramento[0], 2)) !== doBloco.length) {
      falhas.push(
        falha(
          `${letra}990 informa ${campo(encerramento[0], 2)}; o bloco tem ${doBloco.length} linhas`,
          `${letra}990`
        )
      );
    }
  }
  const ordem = linhas.map((l) => l.reg.charAt(0)).filter((l, i, todas) => l !== todas[i - 1]);
  if (ordem.join('') !== '0BCDEGHK19') {
    falhas.push(falha(`Blocos fora da ordem do leiaute: ${ordem.join(' ')}`, '0000'));
  }
}

/**
 * Autovalidacao do arquivo montado, feita sobre as LINHAS finais (e nao sobre
 * o estado interno do gerador). Qualquer falha impede a entrega do arquivo.
 */
export function autovalidar(linhas: readonly Registro[]): Pendencia[] {
  const falhas: Pendencia[] = [];
  conferirEstrutura(linhas, falhas);
  if (falhas.length > 0) return falhas;
  const docs = documentos(linhas);
  conferirDocumentos(docs, falhas);
  conferirApuracao(linhas, docs, falhas);
  conferirCadastros(linhas, falhas);
  conferirContagens(linhas, falhas);
  return falhas;
}
