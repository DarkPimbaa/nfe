import { Registro, registro } from '@sped/domain/registro';

/**
 * Fecha cada bloco com o X990 (quantidade de linhas do bloco, incluindo
 * abertura e encerramento; o 0990 conta o 0000) e monta o Bloco 9: 9900 com a
 * contagem de TODOS os registros do arquivo (inclusive 9001, 9900, 9990 e
 * 9999), 9990 (linhas do bloco 9, incluindo o 9999) e 9999 (linhas do arquivo).
 * Fonte: Guia Pratico 3.2.4, registros 9900, 9990 e 9999 (p. 364-366).
 */
export function fecharArquivo(blocos: readonly (readonly Registro[])[]): Registro[] {
  const corpo: Registro[] = [];
  for (const bloco of blocos) {
    if (bloco.length === 0) continue;
    const letra = bloco[0].reg.charAt(0);
    corpo.push(...bloco, registro(`${letra}990`, String(bloco.length + 1)));
  }

  const contagem = new Map<string, number>();
  for (const linha of corpo) contagem.set(linha.reg, (contagem.get(linha.reg) ?? 0) + 1);
  contagem.set('9001', 1);
  contagem.set('9900', 0);
  contagem.set('9990', 1);
  contagem.set('9999', 1);
  // O 9900 conta a si mesmo: uma linha por registro distinto do arquivo.
  contagem.set('9900', contagem.size);

  const linhas9900 = [...contagem.entries()].map(([reg, quantidade]) =>
    registro('9900', reg, String(quantidade))
  );
  const linhasDoBloco9 = 1 + linhas9900.length + 2;
  const total = corpo.length + linhasDoBloco9;
  return [
    ...corpo,
    registro('9001', '0'),
    ...linhas9900,
    registro('9990', String(linhasDoBloco9)),
    registro('9999', String(total))
  ];
}
