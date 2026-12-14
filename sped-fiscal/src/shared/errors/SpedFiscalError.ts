/**
 * Erro base do workspace. O gerador nao lanca para pendencia de negocio (isso
 * volta em `bloqueantes`); lanca so para uso indevido da API ou valor que nao
 * pode ser representado (ex.: decimal malformado).
 */
export class SpedFiscalError extends Error {
  constructor(
    message: string,
    public readonly cause?: Error
  ) {
    super(message);
    this.name = 'SpedFiscalError';
  }
}
