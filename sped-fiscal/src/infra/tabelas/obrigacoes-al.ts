import { ObrigacaoDaUf, VencimentoDaObrigacao } from '@sped/contracts/TabelasFiscais';

/**
 * Obrigacoes do ICMS a recolher em Alagoas (registro E116).
 *
 * O que ja tem fonte:
 *  - COD_OR "000 ICMS a recolher": tabela 5.4 da NT 2026.001 v1.0 (p. 43);
 *  - codigo de receita do FECOEP na apuracao normal, "5005-9": IN SEF/AL
 *    6/2017, art. 8o, I (lida em espelho).
 *
 * O que NAO tem fonte confirmada e por isso esta null (mes com valor a
 * recolher bloqueia ate ser preenchido):
 *  - codigo de receita e vencimento do ICMS normal do comercio em AL (o
 *    "13170" visto em fonte secundaria nao foi confirmado);
 *  - COD_OR do FECOEP: a tabela 5.4 tem "006 ICMS resultante da aliquota
 *    adicional dos itens incluidos no Fundo de Combate a Pobreza" e "090 Outras
 *    obrigacoes do ICMS"; a escolha e do contador;
 *  - vencimentos (ICMS normal e FECOEP): a tabela `VENCIMENTOS_DE_AL` esta
 *    vazia. Cada linha e a data do calendario de recolhimento de AL para um mes
 *    de referencia; a lib nao calcula dia util.
 *
 * Quando o contador confirmar, basta preencher aqui (com a fonte) ou injetar
 * uma `TabelasFiscais` completa no gerador.
 */
export const OBRIGACOES_DE_AL: readonly ObrigacaoDaUf[] = [
  {
    uf: 'AL',
    obrigacao: 'ICMS_NORMAL',
    codigoObrigacao: '000',
    codigoReceita: null,
    vigenciaInicio: '2027-01-01',
    vigenciaFim: null,
    fonte: 'COD_OR: NT 2026.001 v1.0, tabela 5.4 (p. 43), "000 ICMS a recolher".',
    pendencia: 'codigo de receita do ICMS normal em Alagoas sem fonte confirmada'
  },
  {
    uf: 'AL',
    obrigacao: 'FECOEP',
    codigoObrigacao: null,
    codigoReceita: '5005-9',
    vigenciaInicio: '2027-01-01',
    vigenciaFim: null,
    fonte:
      'COD_REC: IN SEF/AL 6/2017, art. 8o, I ("5005-9 FECOEP - ICMS APURACAO NORMAL"), ' +
      'lida em ESPELHO em 14/12/2026.',
    pendencia: 'codigo da obrigacao do FECOEP (tabela 5.4: 006 ou 090) sem confirmacao do contador'
  }
];

/** Calendario de vencimentos de AL por mes de referencia. Vazio ate haver fonte. */
export const VENCIMENTOS_DE_AL: readonly VencimentoDaObrigacao[] = [];
