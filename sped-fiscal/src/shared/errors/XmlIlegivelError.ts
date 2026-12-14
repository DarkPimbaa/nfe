import { SpedFiscalError } from './SpedFiscalError';

/** O XML da nota nao pode ser lido por inteiro (estrutura, campo obrigatorio ou valor). */
export class XmlIlegivelError extends SpedFiscalError {
  constructor(message: string, cause?: Error) {
    super(message, cause);
    this.name = 'XmlIlegivelError';
  }
}
