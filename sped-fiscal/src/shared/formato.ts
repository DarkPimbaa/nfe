import { SpedFiscalError } from './errors/SpedFiscalError';

/**
 * Formato do arquivo conforme o Manual de Orientacao do Leiaute
 * (NT 2026.001 v1.0, secoes 2.1.1 e 2.2):
 *  - delimitador "|" no inicio do registro e ao final de cada campo;
 *  - "|" e caracteres nao imprimiveis (0 a 31) nao podem estar no conteudo;
 *  - fim de linha CR LF; codificacao ISO 8859-1 (Latin-1);
 *  - data "ddmmaaaa"; periodo "mmaaaa"; campo vazio "||".
 */

export const FIM_DE_LINHA = '\r\n';

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Valida data "AAAA-MM-DD" pelo calendario (sem relogio). */
export function dataValida(iso: string): boolean {
  const m = DATA_ISO.exec(iso);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1) return false;
  return dia <= ultimoDiaDoMes(ano, mes);
}

export function ultimoDiaDoMes(ano: number, mes: number): number {
  if (mes === 2) {
    const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
    return bissexto ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(mes) ? 30 : 31;
}

/** "AAAA-MM-DD" -> "ddmmaaaa". */
export function formatarData(iso: string): string {
  const m = DATA_ISO.exec(iso);
  if (!m || !dataValida(iso)) throw new SpedFiscalError(`Data invalida: "${iso}"`);
  return `${m[3]}${m[2]}${m[1]}`;
}

/** "AAAA-MM-DD" -> "mmaaaa". */
export function formatarPeriodo(iso: string): string {
  const m = DATA_ISO.exec(iso);
  if (!m || !dataValida(iso)) throw new SpedFiscalError(`Data invalida: "${iso}"`);
  return `${m[2]}${m[1]}`;
}

/**
 * Texto de campo alfanumerico: tira "|", caracteres de controle e espacos das
 * pontas; corta em `tamanhoMaximo` quando informado.
 */
export function formatarTexto(valor: string | null | undefined, tamanhoMaximo?: number): string {
  if (valor === null || valor === undefined) return '';
  let limpo = '';
  for (const caractere of valor) {
    const codigo = caractere.codePointAt(0) ?? 0;
    limpo += codigo < 32 || caractere === '|' ? ' ' : caractere;
  }
  limpo = limpo.replace(/ {2,}/g, ' ').trim();
  return tamanhoMaximo === undefined ? limpo : limpo.slice(0, tamanhoMaximo).trim();
}

/** So os caracteres alfanumericos (CNPJ alfanumerico, CEP, IE, telefone sem mascara). */
export function semMascara(valor: string | null | undefined): string {
  return (valor ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
}

/** Monta a linha do registro: "|REG|campo|...|campo|". */
export function montarLinha(campos: readonly string[]): string {
  return `|${campos.join('|')}|`;
}

export type TextoCodificado = {
  readonly bytes: Uint8Array;
  /** Caracteres fora do Latin-1 trocados por "?". */
  readonly substituidos: number;
};

/** Codifica em ISO 8859-1. Caractere fora da tabela vira "?" e e contado. */
export function codificarLatin1(texto: string): TextoCodificado {
  const pontos = Array.from(texto.normalize('NFC'));
  const bytes = new Uint8Array(pontos.length);
  let substituidos = 0;
  pontos.forEach((caractere, i) => {
    const codigo = caractere.codePointAt(0) ?? 63;
    if (codigo > 255) {
      bytes[i] = 63;
      substituidos += 1;
    } else {
      bytes[i] = codigo;
    }
  });
  return { bytes, substituidos };
}

/** Mesma troca de `codificarLatin1`, aplicada ao texto (texto e bytes ficam iguais). */
export function restringirALatin1(texto: string): string {
  return Array.from(texto.normalize('NFC'))
    .map((c) => ((c.codePointAt(0) ?? 63) > 255 ? '?' : c))
    .join('');
}
