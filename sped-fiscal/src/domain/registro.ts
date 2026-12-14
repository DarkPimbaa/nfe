/** Uma linha do arquivo: codigo do registro e os campos seguintes, ja formatados. */
export type Registro = {
  readonly reg: string;
  /** Campos a partir do campo 02 (o campo 01 e o proprio `reg`). */
  readonly campos: readonly string[];
};

export function registro(reg: string, ...campos: string[]): Registro {
  return { reg, campos };
}
