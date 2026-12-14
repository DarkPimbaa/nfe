import { VersaoDoLeiaute } from '@sped/contracts/TabelasFiscais';

/**
 * Versoes do leiaute suportadas pelo gerador. So entra versao cujos registros
 * foram conferidos campo a campo no texto oficial.
 */
export const VERSOES_DO_LEIAUTE: readonly VersaoDoLeiaute[] = [
  {
    codigo: '021',
    versao: '120',
    vigenciaInicio: '2027-01-01',
    vigenciaFim: '2027-12-31',
    fonte:
      'NT 2026.001 v1.0 (Manual de Orientacao do Leiaute da EFD ICMS/IPI, maio/2026), ' +
      'item 3.1.1 (p. 30) e Anexo I (p. 143): "Alteracoes e inclusoes do leiaute 021 - ' +
      'Valido de 01/01/2027 a 31/12/2027". PDF oficial de gov.br/sped.'
  }
];
