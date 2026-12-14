import { AjusteDaUf } from '@sped/contracts/TabelasFiscais';

const FONTE_FECOEP =
  'IN SEF/AL 6/2017, art. 6o, par. 1o (redacao da IN 54/2021) e art. 7o, lida em ESPELHO ' +
  '(NormasBrasil) em 14/12/2026; tabela 5.1.1 de AL versao 24 (06/07/2026), lida em fonte ' +
  'SECUNDARIA. Diario Oficial e portal da SEFAZ-AL nao lidos. Sujeita a conferencia do ' +
  'consultor fiscal.';

/**
 * IND_BENEFICIO "0": "Nao compoe o calculo (ajuste sem repercussao economica ou
 * nao relacionado a beneficios fiscais onerosos)" - Guia Pratico 3.2.4, E111
 * campo 05 (p. 229). O FECOEP nao e beneficio fiscal; nenhuma norma de AL
 * sobre o campo foi lida.
 */
const SEM_BENEFICIO = '0';

/** Codigos de ajuste da apuracao de Alagoas usados pelo gerador (tabela 5.1.1). */
export const AJUSTES_DE_AL: readonly AjusteDaUf[] = [
  {
    uf: 'AL',
    uso: 'FECOEP_DEDUCAO',
    codigo: 'AL040001',
    descricao:
      'Deducoes - FECOEP apurado mensalmente, a recolher, deduzido do ICMS proprio, nos ' +
      'termos do art. 6o, par. 1o da IN no 6/17',
    indicadorDeBeneficio: SEM_BENEFICIO,
    vigenciaInicio: '2022-01-01',
    vigenciaFim: null,
    fonte: FONTE_FECOEP
  },
  {
    uf: 'AL',
    uso: 'FECOEP_DEBITO_ESPECIAL',
    codigo: 'AL050001',
    descricao:
      'Debito Especial - FECOEP apurado mensalmente, a recolher, nos termos do art. 7o da ' +
      'IN no 6/17',
    indicadorDeBeneficio: SEM_BENEFICIO,
    vigenciaInicio: '2022-01-01',
    vigenciaFim: null,
    fonte: FONTE_FECOEP
  }
];
