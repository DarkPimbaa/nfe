/** Pendencia que impede a geracao do arquivo, ou aviso que nao impede. */
export type Pendencia = {
  /** Codigo estavel, para o ERP agrupar e traduzir (ex.: `PERIODO_ANTERIOR_A_2027`). */
  readonly codigo: string;
  readonly mensagem: string;
  /** Registro do leiaute afetado, quando fizer sentido. */
  readonly registro?: string;
  /** Chave da nota, codigo do item ou outro identificador do dado de origem. */
  readonly referencia?: string;
  /** Item do XML sem nenhum vinculo (`ITEM_SEM_VINCULO`); os outros casos vem sem ele. */
  readonly numeroItem?: number;
  /** Unidade de medida envolvida (`FATOR_DE_CONVERSAO_AUSENTE`, `UNIDADE_SEM_DESCRICAO`). */
  readonly unidade?: string;
  /** Fonte da regra: o que foi lido e o que nao foi. */
  readonly fonte?: string;
};

/** Totais do registro E110, em centavos. */
export type ResumoApuracao = {
  readonly totalDebitosCentavos: number;
  readonly ajustesDebitoDocumentoCentavos: number;
  readonly totalAjustesDebitoCentavos: number;
  readonly estornosCreditoCentavos: number;
  readonly totalCreditosCentavos: number;
  readonly ajustesCreditoDocumentoCentavos: number;
  readonly totalAjustesCreditoCentavos: number;
  readonly estornosDebitoCentavos: number;
  readonly saldoCredorAnteriorCentavos: number;
  readonly saldoDevedorApuradoCentavos: number;
  readonly totalDeducoesCentavos: number;
  readonly icmsARecolherCentavos: number;
  /** Saldo credor a transportar para o periodo seguinte. */
  readonly saldoCredorATransportarCentavos: number;
  readonly debitosEspeciaisCentavos: number;
  /** FCP das saidas do periodo (FECOEP), informativo. */
  readonly fcpSaidasCentavos: number;
  /** FCP das entradas cujo imposto foi creditado, informativo. */
  readonly fcpEntradasCreditadasCentavos: number;
  /** Valor levado a deducao (AL040001) e a debito especial (AL050001). */
  readonly fecoepARecolherCentavos: number;
};

export type ResumoEfd = {
  /** `COD_VER` usado (ex.: "021"); null quando o periodo nao tem leiaute na tabela. */
  readonly versaoLeiaute: string | null;
  readonly versaoMatrizCredito: string;
  /** null quando a geracao parou antes da apuracao. */
  readonly apuracao: ResumoApuracao | null;
  /** Quantidade de linhas por registro (so quando o arquivo e gerado). */
  readonly contagemPorRegistro: Readonly<Record<string, number>>;
  readonly totalLinhas: number;
};

export type ArquivoEfd = {
  /** Conteudo do arquivo, com CR LF e so caracteres do ISO 8859-1. */
  readonly texto: string;
  /** O mesmo conteudo codificado em ISO 8859-1, pronto para gravar. */
  readonly bytes: Uint8Array;
};

export type ResultadoEfd = {
  /** Ausente (null) sempre que houver ao menos uma pendencia bloqueante. */
  readonly arquivo: ArquivoEfd | null;
  readonly bloqueantes: readonly Pendencia[];
  readonly avisos: readonly Pendencia[];
  readonly resumo: ResumoEfd;
};
