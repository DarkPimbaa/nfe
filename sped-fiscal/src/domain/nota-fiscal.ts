/**
 * Nota fiscal como lida do XML autorizado. Valores monetarios em centavos
 * inteiros; aliquotas e quantidades como texto decimal do XML (ponto).
 * Nada aqui e recalculado: e o que o documento traz.
 */

export type IcmsDoItem = {
  /** Origem da mercadoria (`orig`), 1 digito. */
  readonly origem: string;
  /** CST de 2 digitos (regime normal) ou null quando a nota traz CSOSN. */
  readonly cst: string | null;
  /** CSOSN de 3 digitos (emitente do Simples) ou null. */
  readonly csosn: string | null;
  readonly vBCCentavos: number;
  /** Aliquota do ICMS proprio, texto decimal, ou null se o grupo nao traz. */
  readonly pICMS: string | null;
  readonly vICMSCentavos: number;
  readonly pRedBC: string | null;
  readonly vBCFCPCentavos: number;
  /** Percentual do FCP proprio, texto decimal, ou null. */
  readonly pFCP: string | null;
  /** FCP proprio. Fica FORA do `vICMS` no XML. */
  readonly vFCPCentavos: number;
  readonly vBCSTCentavos: number;
  readonly pICMSST: string | null;
  readonly vICMSSTCentavos: number;
  readonly pFCPST: string | null;
  readonly vFCPSTCentavos: number;
  /** ST retida anteriormente (informativo, nao e debito do emitente). */
  readonly vBCSTRetCentavos: number;
  readonly vICMSSTRetCentavos: number;
  /** FCP retido anteriormente por ST (informativo). */
  readonly vFCPSTRetCentavos: number;
  readonly vICMSDesonCentavos: number;
  /** Credito do Simples Nacional (`pCredSN` / `vCredICMSSN`). */
  readonly pCredSN: string | null;
  readonly vCredICMSSNCentavos: number;
};

export type DifalDoItem = {
  readonly vICMSUFDestCentavos: number;
  readonly vFCPUFDestCentavos: number;
  readonly vICMSUFRemetCentavos: number;
};

export type IpiDoItem = {
  readonly cst: string | null;
  readonly vIPICentavos: number;
  /** IPI devolvido (`impostoDevol`): fora do grupo `IPI`, mas dentro do vNF. */
  readonly vIPIDevolCentavos: number;
};

export type ContribuicaoDoItem = {
  readonly cst: string | null;
  readonly valorCentavos: number;
};

/** Leitura de impostos de um item (`<det>`), exportada para o ERP. */
export type ImpostosDoItem = {
  readonly icms: IcmsDoItem;
  /** Grupo `ICMSUFDest` (DIFAL de saida, EC 87/15), quando existir. */
  readonly difal: DifalDoItem | null;
  readonly ipi: IpiDoItem;
  readonly pis: ContribuicaoDoItem;
  readonly cofins: ContribuicaoDoItem;
  readonly vIICentavos: number;
};

export type ItemDaNota = {
  readonly numero: number;
  readonly codigoProduto: string;
  readonly descricao: string;
  readonly ncm: string;
  readonly cfop: string;
  readonly unidade: string;
  /** Quantidade comercial (`qCom`), texto decimal. */
  readonly quantidade: string;
  readonly vProdCentavos: number;
  readonly vDescCentavos: number;
  readonly vFreteCentavos: number;
  readonly vSegCentavos: number;
  readonly vOutroCentavos: number;
  readonly impostos: ImpostosDoItem;
};

export type ParticipanteDaNota = {
  readonly cnpj: string | null;
  readonly cpf: string | null;
  readonly idEstrangeiro: string | null;
  readonly nome: string;
  readonly inscricaoEstadual: string | null;
  readonly uf: string | null;
  readonly codigoMunicipio: string | null;
  readonly codigoPais: string | null;
  readonly logradouro: string | null;
  readonly numero: string | null;
  readonly complemento: string | null;
  readonly bairro: string | null;
};

export type TotaisDaNota = {
  readonly vBCCentavos: number;
  readonly vICMSCentavos: number;
  readonly vICMSDesonCentavos: number;
  readonly vFCPCentavos: number;
  readonly vBCSTCentavos: number;
  readonly vSTCentavos: number;
  readonly vFCPSTCentavos: number;
  readonly vFCPSTRetCentavos: number;
  readonly vFCPUFDestCentavos: number;
  readonly vICMSUFDestCentavos: number;
  readonly vProdCentavos: number;
  readonly vFreteCentavos: number;
  readonly vSegCentavos: number;
  readonly vDescCentavos: number;
  readonly vIICentavos: number;
  readonly vIPICentavos: number;
  readonly vPISCentavos: number;
  readonly vCOFINSCentavos: number;
  readonly vOutroCentavos: number;
  readonly vNFCentavos: number;
};

export type PagamentoDaNota = {
  /** Meio de pagamento (`tPag`), 2 digitos. */
  readonly tPag: string;
  readonly vPagCentavos: number;
  /** `indPag` do detalhe: 0 a vista, 1 a prazo; null se ausente. */
  readonly indPag: string | null;
  /** CNPJ da instituicao de pagamento (`card/CNPJ`), quando o XML traz. */
  readonly cnpjInstituicao: string | null;
};

export type TransportadoraDaNota = {
  readonly nome: string | null;
  readonly cnpj: string | null;
  readonly cpf: string | null;
};

export type NotaFiscalLida = {
  readonly chave: string;
  /** `mod`: 55 (NF-e) ou 65 (NFC-e). */
  readonly modelo: string;
  readonly serie: string;
  readonly numero: string;
  /** Data de emissao "AAAA-MM-DD", como escrita no `dhEmi` (sem converter fuso). */
  readonly dataEmissao: string;
  /** Data de saida/entrada (`dhSaiEnt`) "AAAA-MM-DD", ou null. */
  readonly dataSaidaEntrada: string | null;
  /** `tpNF`: 0 entrada, 1 saida. */
  readonly tipoOperacao: string;
  /** `finNFe`: 1 normal, 2 complementar, 3 ajuste, 4 devolucao... */
  readonly finalidade: string;
  /** `tpAmb`: 1 producao, 2 homologacao. */
  readonly ambiente: string;
  /** `idDest`: 1 interna, 2 interestadual, 3 exterior. */
  readonly destinoOperacao: string | null;
  /** `cStat` do protocolo de autorizacao, ou null se o XML nao traz protocolo. */
  readonly statusProtocolo: string | null;
  /** `CRT` do emitente. */
  readonly regimeEmitente: string | null;
  readonly emitente: ParticipanteDaNota;
  readonly destinatario: ParticipanteDaNota | null;
  readonly itens: readonly ItemDaNota[];
  readonly totais: TotaisDaNota;
  /** `modFrete`: 0, 1, 2, 3, 4 ou 9. */
  readonly modalidadeFrete: string | null;
  readonly transportadora: TransportadoraDaNota | null;
  readonly pagamentos: readonly PagamentoDaNota[];
};
