import { Registro, registro } from '@sped/domain/registro';

/** Abertura de bloco sem dados informados (IND_MOV = 1). */
export function blocoSemDados(letra: string): Registro[] {
  return [registro(`${letra}001`, '1')];
}
