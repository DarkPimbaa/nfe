import { SpedFiscalError } from './errors/SpedFiscalError';

/**
 * Aritmetica decimal sobre TEXTO, sem ponto flutuante. Valores de imposto e
 * de documento nunca passam por `Number` fracionario: o texto do XML
 * ("1234.56") vira inteiro escalado (centavos, ou 10^casas).
 */

const DECIMAL = /^(\d+)(?:\.(\d+))?$/;

/**
 * Converte texto decimal com ponto ("12.5") em inteiro escalado por 10^casas.
 * Devolve null quando ha digito significativo alem de `casas` (o valor nao
 * cabe no campo sem arredondar) e lanca quando o texto nao e decimal.
 */
export function escalar(texto: string, casas: number): bigint | null {
  const m = DECIMAL.exec(texto.trim());
  if (!m) throw new SpedFiscalError(`Decimal invalido: "${texto}"`);
  const fracao = m[2] ?? '';
  const sobra = fracao.slice(casas);
  if (/[1-9]/.test(sobra)) return null;
  const usada = fracao.slice(0, casas).padEnd(casas, '0');
  return BigInt(m[1] + usada);
}

/** Texto decimal do XML -> centavos inteiros. Lanca se tiver mais de 2 casas significativas. */
export function decimalParaCentavos(texto: string): number {
  const escalado = escalar(texto, 2);
  if (escalado === null) {
    throw new SpedFiscalError(`Valor com mais de 2 casas decimais: "${texto}"`);
  }
  const numero = Number(escalado);
  if (!Number.isSafeInteger(numero)) {
    throw new SpedFiscalError(`Valor fora do intervalo seguro: "${texto}"`);
  }
  return numero;
}

/** Centavos de um texto opcional: ausente ou vazio vale zero. */
export function centavosOuZero(texto: string | null | undefined): number {
  if (texto === null || texto === undefined || texto.trim() === '') return 0;
  return decimalParaCentavos(texto);
}

/** Inteiro escalado -> texto do leiaute: virgula decimal, sem milhar, `casas` fixas. */
export function formatarEscalado(valor: bigint, casas: number): string {
  if (valor < 0n) throw new SpedFiscalError('Valor negativo nao e representavel no leiaute');
  const digitos = valor.toString().padStart(casas + 1, '0');
  if (casas === 0) return digitos;
  return `${digitos.slice(0, -casas)},${digitos.slice(-casas)}`;
}

/** Centavos inteiros -> "1234,56". */
export function formatarCentavos(centavos: number): string {
  if (!Number.isSafeInteger(centavos)) {
    throw new SpedFiscalError(`Centavos nao inteiros: ${centavos}`);
  }
  return formatarEscalado(BigInt(centavos), 2);
}

/**
 * Texto decimal -> campo numerico do leiaute com `casas` decimais.
 * Devolve null se o valor nao couber em `casas` sem arredondar.
 */
export function formatarDecimal(texto: string, casas: number): string | null {
  const escalado = escalar(texto, casas);
  return escalado === null ? null : formatarEscalado(escalado, casas);
}

/**
 * Soma dois textos decimais e formata com `casas`. Devolve null quando a soma
 * nao cabe em `casas` sem arredondar.
 */
export function somarDecimais(a: string, b: string, casas: number): string | null {
  const precisao = 10;
  const ea = escalar(a, precisao);
  const eb = escalar(b, precisao);
  if (ea === null || eb === null) return null;
  const soma = ea + eb;
  const divisor = 10n ** BigInt(precisao - casas);
  if (soma % divisor !== 0n) return null;
  return formatarEscalado(soma / divisor, casas);
}

/** Campo numerico do leiaute ("1234,56") -> centavos. Vazio vale zero. */
export function campoParaCentavos(campo: string): number {
  if (campo === '') return 0;
  return decimalParaCentavos(campo.replace(',', '.'));
}

/** Verdadeiro quando o texto decimal e maior que zero. */
export function decimalPositivo(texto: string | null | undefined): boolean {
  if (texto === null || texto === undefined || texto.trim() === '') return false;
  const escalado = escalar(texto, 10);
  return escalado === null ? true : escalado > 0n;
}
