import { DecisaoDeCredito } from '@sped/domain/matriz-credito';
import { NotaFiscalLida } from '@sped/domain/nota-fiscal';

/** Linha do registro analitico (C190), com os valores do C191 ao lado. */
export type LinhaAnalitica = {
  /** CST_ICMS com 3 digitos (origem + tributacao). */
  readonly cst: string;
  readonly cfop: string;
  /** ALIQ_ICMS ja formatada ("18,00"). */
  readonly aliquota: string;
  valorOperacaoCentavos: number;
  baseCentavos: number;
  icmsCentavos: number;
  baseSTCentavos: number;
  icmsSTCentavos: number;
  reducaoCentavos: number;
  ipiCentavos: number;
  /** C191 VL_FCP_OP. */
  fcpCentavos: number;
  /** C191 VL_FCP_ST. */
  fcpSTCentavos: number;
  /** C191 VL_FCP_RET. */
  fcpRetidoCentavos: number;
};

/** Item de documento de entrada (C170), sob o enfoque do declarante. */
export type ItemEscriturado = {
  readonly numero: number;
  readonly codigoItem: string;
  /** QTD ja formatada (5 casas). */
  readonly quantidade: string;
  readonly unidade: string;
  readonly valorItemCentavos: number;
  readonly descontoCentavos: number;
  readonly cst: string;
  readonly cfop: string;
  readonly baseCentavos: number;
  /** ALIQ_ICMS ja formatada. */
  readonly aliquota: string;
  readonly icmsCentavos: number;
  /** Parcela do item no VL_RED_BC do C190 (o C170 nao tem esse campo). */
  readonly reducaoCentavos: number;
  readonly decisao: DecisaoDeCredito;
};

/** Campo numerico do C100: centavos, ou null quando o campo vai vazio. */
export type ValorOpcional = number | null;

export type DocumentoEscriturado = {
  readonly operacao: 'entrada' | 'saida';
  /** IND_EMIT: emitido pelo declarante (true) ou por terceiros (false). */
  readonly emissaoPropria: boolean;
  readonly cancelado: boolean;
  readonly nota: NotaFiscalLida;
  /** COD_PART; null quando o campo vai vazio (NFC-e e cancelada). */
  readonly codigoParticipante: string | null;
  /** DT_DOC e DT_E_S em "AAAA-MM-DD". */
  readonly dataDocumento: string;
  readonly dataEntradaSaida: string;
  readonly indicadorPagamento: string;
  readonly indicadorFrete: string;
  readonly valorDocumentoCentavos: number;
  readonly descontoCentavos: number;
  readonly abatimentoCentavos: number;
  readonly mercadoriaCentavos: number;
  readonly freteCentavos: number;
  readonly seguroCentavos: number;
  readonly outrasDespesasCentavos: number;
  readonly baseCentavos: number;
  readonly icmsCentavos: number;
  readonly baseSTCentavos: ValorOpcional;
  readonly icmsSTCentavos: ValorOpcional;
  readonly ipiCentavos: ValorOpcional;
  readonly pisCentavos: ValorOpcional;
  readonly cofinsCentavos: ValorOpcional;
  readonly pisSTCentavos: ValorOpcional;
  readonly cofinsSTCentavos: ValorOpcional;
  readonly itens: readonly ItemEscriturado[];
  readonly analiticos: readonly LinhaAnalitica[];
  /** FCP proprio das saidas, ou FCP das entradas com credito. */
  readonly fcpParaOFundoCentavos: number;
};
