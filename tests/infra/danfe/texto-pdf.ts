import { inflateSync } from 'node:zlib';

/**
 * Texto impresso em cada pagina de um PDF do pdfkit (fontes padrao, WinAnsi).
 * Serve so para teste: cada linha desenhada vira uma linha do resultado.
 */
export function textoPorPagina(pdf: Buffer): string[] {
  return conteudos(pdf).map((conteudo) =>
    [...conteudo.matchAll(/\[([^\]]*)\]\s*TJ/g)]
      .map((t) =>
        [...t[1].matchAll(/<([0-9a-fA-F]*)>/g)]
          .map((h) => new TextDecoder('windows-1252').decode(Buffer.from(h[1], 'hex')))
          .join('')
      )
      .join('\n')
  );
}

/** Distancia do texto mais baixo ate a borda de baixo da folha (pt); negativo = fora dela. */
export function textoMaisBaixo(pdf: Buffer): number {
  const ys = conteudos(pdf).flatMap((c) =>
    [...c.matchAll(/1 0 0 1 -?[\d.]+ (-?[\d.]+) Tm/g)].map((m) => Number(m[1]))
  );
  return Math.min(...ys);
}

function conteudos(pdf: Buffer): string[] {
  const bruto = pdf.toString('latin1');
  const paginas: string[] = [];
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bruto)) !== null) {
    let conteudo: string;
    try {
      conteudo = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      continue;
    }
    if (!/\bBT\b/.test(conteudo)) continue;
    paginas.push(conteudo);
  }
  return paginas;
}
