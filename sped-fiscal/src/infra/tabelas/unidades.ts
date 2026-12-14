import { UnidadeDeMedida } from '@sped/contracts/TabelasFiscais';

/**
 * Descricoes padrao das unidades de medida para o registro 0190.
 *
 * O leiaute NAO fixa tabela de unidades: o campo DESCR e texto livre e o
 * codigo e o usado pelo contribuinte nos documentos (Guia Pratico 3.2.4,
 * registro 0190, p. 35 e 36). Estas descricoes sao convencao da lib, sem valor
 * normativo; o ERP pode mandar as proprias em `unidades`, que prevalecem.
 * Unidade usada no arquivo e sem descricao (aqui ou na entrada) bloqueia.
 */
const FONTE =
  'Guia Pratico da EFD ICMS/IPI 3.2.4, registro 0190 (p. 35-36): DESCR e texto livre. ' +
  'Descricao convencionada pela lib, sem valor normativo.';

const DESCRICOES: ReadonlyArray<readonly [string, string]> = [
  ['UN', 'Unidade'],
  ['UND', 'Unidade'],
  ['UNID', 'Unidade'],
  ['PC', 'Peca'],
  ['PCA', 'Peca'],
  ['CX', 'Caixa'],
  ['FD', 'Fardo'],
  ['PCT', 'Pacote'],
  ['PT', 'Pacote'],
  ['SC', 'Saco'],
  ['DZ', 'Duzia'],
  ['PAR', 'Par'],
  ['KIT', 'Kit'],
  ['JG', 'Jogo'],
  ['RL', 'Rolo'],
  ['GF', 'Garrafa'],
  ['LT', 'Lata'],
  ['FR', 'Frasco'],
  ['BD', 'Balde'],
  ['GL', 'Galao'],
  ['KG', 'Quilograma'],
  ['G', 'Grama'],
  ['TON', 'Tonelada'],
  ['L', 'Litro'],
  ['ML', 'Mililitro'],
  ['M', 'Metro'],
  ['M2', 'Metro quadrado'],
  ['M3', 'Metro cubico'],
  ['CM', 'Centimetro']
];

export const UNIDADES_DE_MEDIDA: readonly UnidadeDeMedida[] = DESCRICOES.map(
  ([codigo, descricao]) => ({
    codigo,
    descricao,
    vigenciaInicio: '2009-01-01',
    vigenciaFim: null,
    fonte: FONTE
  })
);
