import {
  EntradaEfdProps,
  FichaDoItemProps,
  ObrigacaoDaUf,
  Registro,
  ResultadoEfd,
  Respostas1010Props,
  TabelasFiscaisPadrao,
  VencimentoDaObrigacao,
  gerarEfdIcmsIpi
} from '@sped/index';
import { LOJA } from './xml';

/** As 13 respostas do 1010, todas "N" (dado de teste, nunca padrao da lib). */
export const RESPOSTAS_NAO: Required<Respostas1010Props> = {
  exportacao: 'N',
  creditosFiscaisControlados: 'N',
  combustiveis: 'N',
  usinaAcucarAlcool: 'N',
  valoresAgregados: 'N',
  energiaEletrica: 'N',
  pagamentosEletronicos: 'N',
  documentosEmPapel: 'N',
  transporteAereo: 'N',
  giaf1: 'N',
  giaf3: 'N',
  giaf4: 'N',
  restituicaoRessarcimentoComplementacao: 'N'
};

export function ficha(codigo: string, extra: Partial<FichaDoItemProps> = {}): FichaDoItemProps {
  return {
    codigo,
    descricao: `MERCADORIA DE TESTE ${codigo}`,
    ncm: '22021000',
    unidadeEstoque: 'UN',
    tipoItem: '00',
    aliquotaInterna: '20.00',
    ...extra
  };
}

/** Entrada minima valida para janeiro de 2027, sem documentos. */
export function entradaBase(extra: Partial<EntradaEfdProps> = {}): EntradaEfdProps {
  return {
    periodo: { dataInicial: '2027-01-01', dataFinal: '2027-01-31' },
    finalidade: 'original',
    perfil: 'A',
    atividade: 'outros',
    emitente: {
      razaoSocial: LOJA.nome,
      nomeFantasia: 'LOJA EXEMPLO',
      cnpj: '11.222.333/0001-81',
      uf: 'AL',
      inscricaoEstadual: LOJA.ie,
      codigoMunicipio: LOJA.cMun,
      crt: '3',
      endereco: {
        cep: '57000-000',
        logradouro: 'AVENIDA DO COMERCIO',
        numero: '500',
        bairro: 'CENTRO'
      },
      telefone: '(82) 3000-0000',
      email: 'fiscal@lojaexemplo.example',
      entregaEfdContribuicoes: true
    },
    contabilista: {
      nome: 'CONTADOR FICTICIO DA SILVA',
      cpf: '111.222.333-96',
      crc: 'AL000000O0',
      email: 'contador@escritorio.example',
      codigoMunicipio: '2704302'
    },
    saidas: [],
    entradas: [],
    itens: [],
    saldoCredorAnteriorCentavos: 0,
    respostas1010: { ...RESPOSTAS_NAO },
    declaracaoBlocoD: { semDocumentosNoPeriodo: true },
    recebimentosEletronicos: [],
    ...extra
  };
}

const FONTE_DE_TESTE = 'Linha FICTICIA, so para teste: nao e codigo de receita nem data real';

export const OBRIGACOES_DE_TESTE: readonly ObrigacaoDaUf[] = [
  {
    uf: 'AL',
    obrigacao: 'ICMS_NORMAL',
    codigoObrigacao: '000',
    codigoReceita: 'TESTE-ICMS',
    vigenciaInicio: '2027-01-01',
    vigenciaFim: null,
    fonte: FONTE_DE_TESTE
  },
  {
    uf: 'AL',
    obrigacao: 'FECOEP',
    codigoObrigacao: '006',
    codigoReceita: '5005-9',
    vigenciaInicio: '2027-01-01',
    vigenciaFim: null,
    fonte: FONTE_DE_TESTE
  }
];

export const VENCIMENTOS_DE_TESTE: readonly VencimentoDaObrigacao[] = [
  {
    uf: 'AL',
    obrigacao: 'ICMS_NORMAL',
    mesDeReferencia: '2027-01',
    dataDeVencimento: '2027-02-10',
    fonte: FONTE_DE_TESTE
  },
  {
    uf: 'AL',
    obrigacao: 'FECOEP',
    mesDeReferencia: '2027-01',
    dataDeVencimento: '2027-02-10',
    fonte: FONTE_DE_TESTE
  }
];

/** Tabelas com as linhas do E116 preenchidas com valores FICTICIOS. */
export function tabelasDeTeste(): TabelasFiscaisPadrao {
  return new TabelasFiscaisPadrao({
    obrigacoes: OBRIGACOES_DE_TESTE,
    vencimentos: VENCIMENTOS_DE_TESTE
  });
}

/** Gera com as tabelas de teste (E116 completo). */
export function gerar(entrada: EntradaEfdProps): ResultadoEfd {
  return gerarEfdIcmsIpi(entrada, { tabelas: tabelasDeTeste() });
}

/** Linhas do arquivo como registros (REG + campos). Falha se o arquivo nao veio. */
export function linhasDe(resultado: ResultadoEfd): Registro[] {
  if (resultado.arquivo === null) {
    throw new Error(
      'Arquivo recusado: ' +
        resultado.bloqueantes.map((b) => `${b.codigo}: ${b.mensagem}`).join(' | ')
    );
  }
  return resultado.arquivo.texto
    .split('\r\n')
    .filter((linha) => linha !== '')
    .map((linha) => {
      const partes = linha.split('|');
      return { reg: partes[1], campos: partes.slice(2, -1) };
    });
}

/** Linhas de um registro, cada uma como texto "|REG|...|". */
export function textoDe(resultado: ResultadoEfd, reg: string): string[] {
  return linhasDe(resultado)
    .filter((l) => l.reg === reg)
    .map((l) => `|${[l.reg, ...l.campos].join('|')}|`);
}

export function codigos(resultado: ResultadoEfd): string[] {
  return resultado.bloqueantes.map((b) => b.codigo);
}
