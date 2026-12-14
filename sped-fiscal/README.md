# @brasil-fiscal/sped-fiscal

Gerador **puro** do arquivo da EFD ICMS/IPI (SPED Fiscal), leiaute 021.

Recebe os dados do mês já resolvidos pelo ERP e devolve o texto do arquivo e um relatório de
validação. Não acessa banco, rede nem relógio: toda data chega por parâmetro.

> **Atenção:** o arquivo gerado por esta versão **ainda não foi validado no PVA** da EFD ICMS/IPI.
> Antes de transmitir, importe o arquivo no PVA e confira com o contador. As regras fiscais de
> Alagoas embutidas nas tabelas foram lidas em espelho e dependem de conferência do consultor
> fiscal.

## Escopo desta versão

| Dentro                                      | Fora (o gerador recusa)                                        |
| ------------------------------------------- | -------------------------------------------------------------- |
| Leiaute 021 (períodos de 01/2027 a 12/2027) | Períodos anteriores a 01/01/2027                               |
| Perfil A, atividade "outros" (comércio)     | Indústria, IPI, CIAP, Bloco K com dados                        |
| Emitente do regime normal (CRT 3), UF AL    | Simples Nacional e MEI                                         |
| NF-e 55 e NFC-e 65 de emissão própria       | CT-e, energia, documentos em papel                             |
| NF-e 55 de entrada de terceiros             | Importação e exportação                                        |
| Apuração própria do ICMS com FECOEP         | Loja como substituta de ST (E200), DIFAL de saída (C101, E300) |
| Inventário (H005/H010), 1010 e 1601         | Uso/consumo ou ativo interestadual                             |

O arquivo sai sempre completo, com todos os blocos abertos e fechados (0, B, C, D, E, G, H, K, 1
e 9). Blocos B, D, G e K saem sem dados.

## Uso

```typescript
import { gerarEfdIcmsIpi } from '@brasil-fiscal/sped-fiscal';

const resultado = gerarEfdIcmsIpi({
  periodo: { dataInicial: '2027-01-01', dataFinal: '2027-01-31' },
  finalidade: 'original',
  perfil: 'A',
  atividade: 'outros',
  emitente,
  contabilista,
  saidas, // notas emitidas pela loja: [{ xml, situacao: 'autorizada' | 'cancelada' }]
  entradas, // [{ xml, dataEntrada, itens: [{ numeroItem, codigoItem, cfopEntrada, tipoItem }] }]
  itens, // fichas dos itens da loja
  saldoCredorAnteriorCentavos: 0,
  respostas1010,
  declaracaoBlocoD: { semDocumentosNoPeriodo: true },
  recebimentosEletronicos,
  inventario // opcional
});

if (resultado.arquivo === null) {
  // Nada de arquivo "marcado": com pendência bloqueante só volta a lista.
  console.table(resultado.bloqueantes);
} else {
  await fs.writeFile('efd.txt', resultado.arquivo.bytes); // já em ISO 8859-1, com CR LF
}
```

O contrato completo de entrada está em `src/domain/entrada.ts` (schemas Zod e tipos `Props`) e o
de saída em `src/domain/resultado.ts`.

### Resultado

```typescript
type ResultadoEfd = {
  arquivo: { texto: string; bytes: Uint8Array } | null;
  bloqueantes: Pendencia[]; // qualquer item aqui => arquivo null
  avisos: Pendencia[]; // não impedem a geração
  resumo: {
    versaoLeiaute: string | null; // "021"
    versaoMatrizCredito: string;
    apuracao: ResumoApuracao | null; // totais do E110 + FECOEP, em centavos
    contagemPorRegistro: Record<string, number>;
    totalLinhas: number;
  };
};
```

Cada `Pendencia` tem `codigo` estável (por exemplo `PERIODO_ANTERIOR_A_2027`,
`BLOCO_D_SEM_DECLARACAO`, `RESPOSTA_DO_1010_AUSENTE`, `ITEM_FORA_DA_MATRIZ_DE_CREDITO`,
`E116_SEM_TABELA`), `mensagem`, e, quando cabe, `registro`, `referencia` e `fonte`.

## Regras que valem a pena conhecer

- **Valores vêm do XML autorizado**, nunca recalculados. Dinheiro trafega em centavos inteiros;
  quantidades e alíquotas, como texto decimal.
- **Saídas** (NF-e e NFC-e próprias): C100 + C190 (+ C191 quando há FCP). Nunca C170. Cancelada
  leva só os campos da exceção do Guia Prático. Nota de homologação bloqueia.
- **Devolução de venda emitida pela loja** (NF-e 55 com `tpNF` 0 e todos os itens no CFOP 1.202
  ou 2.202): vai em `saidas`, junto das demais notas próprias, e sai como C100 de entrada com
  emissão própria (`IND_OPER` 0, `IND_EMIT` 0) + C190, sem C170 e sem C191. Recebe a linha de
  devolução de venda da matriz: sem crédito (base, alíquota e imposto zerados) e aviso
  `CREDITO_NAO_APROVEITADO`. `DT_E_S` é o `dhSaiEnt` do XML quando cai entre a emissão e o fim do
  período; senão, a data de emissão. Qualquer outra nota própria com `tpNF` 0 bloqueia
  (`NOTA_PROPRIA_DE_ENTRADA`), inclusive devolução com ST (1.411/2.411).
- **Entradas de terceiros**: C100 + C170 + C190, com o código de item da loja e a data de entrada
  informados pelo ERP. O crédito de ICMS é decidido por `decidirCreditoDeIcms`, função pura e
  versionada (`VERSAO_MATRIZ_CREDITO`); o que fica fora da matriz bloqueia. CFOP 1.xxx com
  fornecedor de outra UF, ou 2.xxx com fornecedor da mesma UF, não bloqueia: gera o aviso
  `CFOP_INCOERENTE_COM_A_UF` e o CFOP vai para o arquivo como a loja escolheu.
- **ST retida e IPI na entrada** não geram crédito e somam ao valor do item e da mercadoria.
- **Redução de base (CST 20, 70 e 90)**: o `VL_RED_BC` do C190 é, por item, a base cheia
  (`vProd + vFrete + vSeg + vOutro − vDesc`, com o IPI só quando ele integra a base do ICMS) menos
  o `vBC` do XML, somado item a item. A conta é conferida pelo `pRedBC` com tolerância de R$ 0,01
  (`calcularReducaoDeBase`); item que não fecha recusa citando a nota e o item. Texto e validação
  do campo: Guia Prático, C190, campo 10. A fórmula é decisão do dono (14/12/2026) e não consta do
  Guia. **Não confirmado em fonte:** `pRedBCST` no CST 70, desoneração deduzida, `VL_RED_BC` em
  CST 51 e 90, e entradas sem direito a crédito. CST 51 com `pRedBC` é recusado.
- **Apuração**: débitos = soma dos C190 de saída; créditos = soma dos C190 de entrada. O adicional
  do FECOEP segue `calcularFecoep` (IN SEF/AL 6/2017, arts. 6º e 7º).
- **E116**: código da obrigação, código de receita e vencimento só saem de tabela com fonte e
  vigência. Enquanto faltar linha na tabela, mês com valor a recolher bloqueia
  (`E116_SEM_TABELA`).
- **ICMS antecipado de AL** (Lei 6.474/2004) não é escriturado nesta versão: o gerador devolve o
  aviso `ICMS_ANTECIPADO_NAO_ESCRITURADO` com as entradas interestaduais do período (CFOP 2.xxx,
  inclusive a devolução de venda 2.202 emitida pela loja).
- **1010**: as 13 respostas chegam na entrada; resposta faltando bloqueia. **1601**: um por
  instituição de pagamento, com o 0150 correspondente.
- **0150**: o campo `END` é obrigatório (Guia Prático 3.2.4, registro 0150, campo 10). Instituição
  de pagamento ou intermediador sem logradouro bloqueia (`INSTITUICAO_SEM_ENDERECO`), e
  participante de nota sem `xLgr` no XML também (`PARTICIPANTE_SEM_ENDERECO`). A instituição cujo
  CNPJ já é participante por nota usa o 0150 da nota e não precisa de endereço.
- **Autovalidação**: antes de devolver o arquivo, o gerador confere C190 × C100, o CFOP de cada
  C190 contra o `IND_OPER` do documento, o `END` dos 0150, o fechamento do
  E110, E116 × valores a recolher, cadastros usados e as contagens do bloco 9. Qualquer falha vira
  pendência bloqueante.

## Tabelas

Toda linha das tabelas da lib tem vigência e fonte citada (`src/infra/tabelas/`). Para completar
ou corrigir uma tabela sem esperar uma versão nova, injete os dados:

```typescript
import { TabelasFiscaisPadrao, gerarEfdIcmsIpi } from '@brasil-fiscal/sped-fiscal';

const tabelas = new TabelasFiscaisPadrao({
  obrigacoes: [...], // COD_OR e COD_REC por obrigação, com fonte e vigência
  vencimentos: [...] // data de vencimento por mês de referência
});

gerarEfdIcmsIpi(entrada, { tabelas });
```

## Leitura de XML

O leitor próprio da lib também é exportado, inclusive a leitura de impostos por item:

```typescript
import { lerNotaFiscal, lerImpostosDoItem } from '@brasil-fiscal/sped-fiscal';

const nota = lerNotaFiscal(xmlAutorizado);
nota.itens[0].impostos.icms.vFCPCentavos;
```

## Arquitetura

Mesma organização dos demais pacotes `@brasil-fiscal/*`:

```
src/
  core/         → fachada gerarEfdIcmsIpi
  domain/       → contrato de entrada (Zod), resultado, matriz de crédito, apuração, FECOEP
  contracts/    → LeitorNotaFiscal, TabelasFiscais
  application/  → GerarEfdIcmsIpiUseCase, montagem dos blocos, autovalidação
  infra/        → leitor de XML e tabelas com vigência e fonte
  shared/       → aritmética decimal, formatação do leiaute, erros
```

Única dependência de runtime: `zod`.

## Fontes

- NT EFD ICMS/IPI 2026.001 v1.0 (leiaute 021).
- Guia Prático da EFD ICMS/IPI, versão 3.2.4.

Posição, tipo, tamanho e obrigatoriedade de campo vêm só desses dois documentos.

## Desenvolvimento

```bash
npm run build:sped-fiscal   # na raiz do repositório
npm run test:sped-fiscal
```

Os testes usam apenas dados fictícios. O arquivo completo de exemplo fica em
`tests/fixtures/efd-icms-ipi-exemplo.txt`; para regravá-lo depois de uma mudança intencional,
rode os testes com `ATUALIZAR_EXEMPLO=1`.
