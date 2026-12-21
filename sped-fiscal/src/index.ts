// Fachada
export { gerarEfdIcmsIpi } from './core/gerar-efd-icms-ipi';
export type { OpcoesDoGerador } from './core/gerar-efd-icms-ipi';

// Use case
export { GerarEfdIcmsIpiUseCase } from './application/GerarEfdIcmsIpiUseCase';
export { autovalidar, CAMPOS_POR_REGISTRO } from './application/autovalidacao';
export { aliquotaAnalitica } from './application/aliquota-analitica';

// Contrato de entrada
export {
  entradaEfdSchema,
  emitenteSchema,
  contabilistaSchema,
  saidaSchema,
  entradaDeTerceirosSchema,
  itemDaEntradaSchema,
  fichaDoItemSchema,
  unidadeSchema,
  respostas1010Schema,
  recebimentoEletronicoSchema,
  instituicaoSchema,
  inventarioSchema,
  tipoItemSchema
} from './domain/entrada';
export type {
  EntradaEfdProps,
  EmitenteProps,
  EnderecoProps,
  ContabilistaProps,
  SaidaProps,
  EntradaDeTerceirosProps,
  ItemDaEntradaProps,
  FichaDoItemProps,
  UnidadeProps,
  Respostas1010Props,
  RecebimentoEletronicoProps,
  InstituicaoProps,
  InventarioProps,
  TipoItem
} from './domain/entrada';

// Resultado
export type {
  ResultadoEfd,
  ArquivoEfd,
  Pendencia,
  ResumoEfd,
  ResumoApuracao
} from './domain/resultado';
export type { Registro } from './domain/registro';

// Regras puras
export {
  decidirCreditoDeIcms,
  temSubstituicaoTributaria,
  ehCompraParaUsoOuAtivo,
  VERSAO_MATRIZ_CREDITO,
  TRIBUTACAO_DE_ENTRADA_COM_ST,
  TRIBUTACAO_DE_ENTRADA_SEM_CREDITO,
  TRIBUTACAO_DE_ENTRADA_DO_SIMPLES
} from './domain/matriz-credito';
export type {
  DecisaoDeCredito,
  FatosDoItemDeEntrada,
  LinhaDaMatriz
} from './domain/matriz-credito';
export { fecharApuracao, saldoDevedorAntesDasDeducoes } from './domain/apuracao-icms';
export type { AjusteDaApuracao, ApuracaoFechada, DadosDaApuracao } from './domain/apuracao-icms';
export { calcularReducaoDeBase, FONTE_DA_REDUCAO_DE_BASE } from './domain/reducao-base';
export type { ComponentesDaBase, ReducaoDeBase } from './domain/reducao-base';
export { calcularFecoep } from './domain/fecoep';
export type { DadosDoFecoep, FecoepCalculado } from './domain/fecoep';

// Leitura do XML (inclui os impostos por item)
export { LeitorNFeXml, lerNotaFiscal, lerImpostosDoItem } from './infra/xml/LeitorNFeXml';
export type {
  NotaFiscalLida,
  ItemDaNota,
  ImpostosDoItem,
  IcmsDoItem,
  DifalDoItem,
  IpiDoItem,
  ContribuicaoDoItem,
  ParticipanteDaNota,
  TotaisDaNota,
  PagamentoDaNota,
  TransportadoraDaNota
} from './domain/nota-fiscal';

// Contratos e tabelas
export type { LeitorNotaFiscal } from './contracts/LeitorNotaFiscal';
export type {
  TabelasFiscais,
  LinhaComVigencia,
  VersaoDoLeiaute,
  AjusteDaUf,
  UsoDoAjuste,
  ObrigacaoDaUf,
  TipoDeObrigacao,
  VencimentoDaObrigacao,
  MeioDePagamentoEletronico,
  UnidadeDeMedida
} from './contracts/TabelasFiscais';
export {
  TabelasFiscaisPadrao,
  DADOS_PADRAO_DAS_TABELAS
} from './infra/tabelas/TabelasFiscaisPadrao';
export type { DadosDasTabelas } from './infra/tabelas/TabelasFiscaisPadrao';
export { VERSOES_DO_LEIAUTE } from './infra/tabelas/versoes-leiaute';
export { AJUSTES_DE_AL } from './infra/tabelas/ajustes-al';
export { OBRIGACOES_DE_AL, VENCIMENTOS_DE_AL } from './infra/tabelas/obrigacoes-al';
export { MEIOS_DE_PAGAMENTO_ELETRONICOS } from './infra/tabelas/meios-de-pagamento';
export { UNIDADES_DE_MEDIDA } from './infra/tabelas/unidades';

// Erros
export { SpedFiscalError } from './shared/errors/SpedFiscalError';
export { XmlIlegivelError } from './shared/errors/XmlIlegivelError';
