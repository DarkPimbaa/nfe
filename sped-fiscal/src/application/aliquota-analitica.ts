import { somarDecimais } from '@sped/shared/decimal';

/**
 * ALIQ_ICMS do registro analitico (C190) e do item (C170): aliquota do ICMS
 * proprio somada ao percentual do FCP (pICMS + pFCP).
 *
 * O que o leiaute diz (NT 2026.001 v1.0, p. 70; Guia 3.2.4, p. 106 a 108):
 * o campo 04 do C190 e descrito so como "Aliquota do ICMS"; o campo 07
 * (VL_ICMS) inclui o FCP "quando aplicavel". O texto NAO diz se a aliquota
 * leva o adicional. Para o 0200 (campo 12) o Guia manda incluir o FCP na
 * aliquota interna (p. 38).
 *
 * A soma e decisao do dono (14/12/2026), coerente com o VL_ICMS que inclui o
 * FCP e com o arquivo que o contador ja recebe hoje.
 *
 * Devolve o campo ja formatado (2 casas, virgula) ou null quando a soma nao
 * cabe em 2 casas decimais sem arredondar.
 */
export function aliquotaAnalitica(pICMS: string | null, pFCP: string | null): string | null {
  return somarDecimais(pICMS ?? '0', pFCP ?? '0', 2);
}
