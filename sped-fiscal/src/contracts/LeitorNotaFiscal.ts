import { NotaFiscalLida } from '@sped/domain/nota-fiscal';

/**
 * Le o XML de uma NF-e/NFC-e e devolve os dados de escrituracao.
 * Implementacoes lancam `XmlIlegivelError` quando o XML nao pode ser lido por
 * inteiro; nunca devolvem dado parcial em silencio.
 */
export interface LeitorNotaFiscal {
  ler(xml: string): NotaFiscalLida;
}
