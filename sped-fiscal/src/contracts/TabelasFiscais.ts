/**
 * Tabelas de que o gerador depende. Cada linha tem vigencia e fonte citada:
 * nenhum codigo entra no arquivo sem dizer de onde veio.
 *
 * Datas em "AAAA-MM-DD"; `vigenciaFim` null = sem fim conhecido.
 */

export type LinhaComVigencia = {
  readonly vigenciaInicio: string;
  readonly vigenciaFim: string | null;
  /** Documento, versao e pagina/artigo; e se foi lido no original ou em espelho. */
  readonly fonte: string;
};

export type VersaoDoLeiaute = LinhaComVigencia & {
  /** COD_VER do registro 0000 (ex.: "021"). */
  readonly codigo: string;
  readonly versao: string;
};

export type UsoDoAjuste = 'FECOEP_DEDUCAO' | 'FECOEP_DEBITO_ESPECIAL';

export type AjusteDaUf = LinhaComVigencia & {
  readonly uf: string;
  readonly uso: UsoDoAjuste;
  /** COD_AJ_APUR, 8 caracteres (tabela 5.1.1 da UF). */
  readonly codigo: string;
  readonly descricao: string;
  /** IND_BENEFICIO do E111 (leiaute 021). */
  readonly indicadorDeBeneficio: string;
};

export type TipoDeObrigacao = 'ICMS_NORMAL' | 'FECOEP';

/**
 * Linha do E116: codigo da obrigacao e codigo de receita. Campo ainda sem
 * fonte confirmada fica null: enquanto estiver null, mes com valor a recolher
 * nessa obrigacao bloqueia a geracao.
 */
export type ObrigacaoDaUf = LinhaComVigencia & {
  readonly uf: string;
  readonly obrigacao: TipoDeObrigacao;
  /** COD_OR, tabela 5.4 do leiaute. */
  readonly codigoObrigacao: string | null;
  /** COD_REC, codigo de receita da UF. */
  readonly codigoReceita: string | null;
  /** O que falta confirmar, quando algum campo esta null. */
  readonly pendencia?: string;
};

/**
 * Vencimento de uma obrigacao para UM mes de referencia: data explicita do
 * calendario de recolhimento da UF (a lib nao calcula dia util nem feriado).
 */
export type VencimentoDaObrigacao = {
  readonly uf: string;
  readonly obrigacao: TipoDeObrigacao;
  /** Mes de apuracao, "AAAA-MM". */
  readonly mesDeReferencia: string;
  /** Data de vencimento, "AAAA-MM-DD". */
  readonly dataDeVencimento: string;
  readonly fonte: string;
};

export type UnidadeDeMedida = LinhaComVigencia & {
  readonly codigo: string;
  readonly descricao: string;
};

export type MeioDePagamentoEletronico = LinhaComVigencia & {
  /** `tPag` da NF-e. */
  readonly tPag: string;
  readonly descricao: string;
};

export interface TabelasFiscais {
  /** Leiaute vigente na data final do periodo, ou null se a tabela nao cobre. */
  versaoDoLeiaute(dataFinal: string): VersaoDoLeiaute | null;
  /** A UF tem as tabelas proprias carregadas? */
  ufSuportada(uf: string): boolean;
  ajusteDaUf(uf: string, uso: UsoDoAjuste, data: string): AjusteDaUf | null;
  obrigacaoDaUf(uf: string, obrigacao: TipoDeObrigacao, data: string): ObrigacaoDaUf | null;
  /** Vencimento da obrigacao para o mes de referencia ("AAAA-MM"), ou null. */
  vencimentoDaObrigacao(
    uf: string,
    obrigacao: TipoDeObrigacao,
    mesDeReferencia: string
  ): VencimentoDaObrigacao | null;
  /** Descricao padrao da unidade de medida (0190), ou null se a lib nao conhece. */
  unidadeDeMedida(codigo: string, data: string): UnidadeDeMedida | null;
  /** O `tPag` e instrumento eletronico de pagamento para a conferencia do 1601? */
  meioDePagamentoEletronico(tPag: string, data: string): MeioDePagamentoEletronico | null;
}
