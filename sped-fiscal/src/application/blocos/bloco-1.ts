import { Pendencias } from '@sped/application/Pendencias';
import { FONTE_DO_END_DO_0150 } from '@sped/application/documentos/comum';
import { CadastroDeParticipantes, DadosDoParticipante } from '@sped/application/participantes';
import {
  InstituicaoProps,
  RecebimentoEletronicoProps,
  Respostas1010Props
} from '@sped/domain/entrada';
import { Registro, registro } from '@sped/domain/registro';
import { formatarCentavos } from '@sped/shared/decimal';
import { formatarTexto, semMascara } from '@sped/shared/formato';

type Pergunta = {
  readonly chave: keyof Respostas1010Props;
  readonly campo: string;
  /** Registro exigido quando a resposta e "S"; null = registro que o gerador produz. */
  readonly registroExigido: string | null;
};

/** Campos 02 a 14 do registro 1010, na ordem do leiaute (Guia 3.2.4, p. 290-291). */
const PERGUNTAS: readonly Pergunta[] = [
  { chave: 'exportacao', campo: 'IND_EXP', registroExigido: '1100' },
  { chave: 'creditosFiscaisControlados', campo: 'IND_CCRF', registroExigido: '1200' },
  { chave: 'combustiveis', campo: 'IND_COMB', registroExigido: '1300' },
  { chave: 'usinaAcucarAlcool', campo: 'IND_USINA', registroExigido: '1390' },
  { chave: 'valoresAgregados', campo: 'IND_VA', registroExigido: '1400' },
  { chave: 'energiaEletrica', campo: 'IND_EE', registroExigido: '1500' },
  { chave: 'pagamentosEletronicos', campo: 'IND_CART', registroExigido: null },
  { chave: 'documentosEmPapel', campo: 'IND_FORM', registroExigido: '1700' },
  { chave: 'transporteAereo', campo: 'IND_AER', registroExigido: '1800' },
  { chave: 'giaf1', campo: 'IND_GIAF1', registroExigido: '1960' },
  { chave: 'giaf3', campo: 'IND_GIAF3', registroExigido: '1970' },
  { chave: 'giaf4', campo: 'IND_GIAF4', registroExigido: '1980' },
  {
    chave: 'restituicaoRessarcimentoComplementacao',
    campo: 'IND_REST_RESSARC_COMPL_ICMS',
    registroExigido: '1250'
  }
];

export type DadosDoBloco1 = {
  readonly respostas: Respostas1010Props | undefined;
  readonly recebimentos: readonly RecebimentoEletronicoProps[];
  /** Chaves das notas de saida autorizadas com meio de pagamento eletronico no XML. */
  readonly notasComPagamentoEletronico: readonly string[];
  readonly dataInicial: string;
  readonly dataFinal: string;
};

function participanteDaInstituicao(
  cnpj: string,
  dados: Omit<InstituicaoProps, 'cnpj' | 'alteracoes'>
): DadosDoParticipante {
  return {
    documento: cnpj,
    inscricaoEstadual: '',
    nome: dados.nome,
    codigoMunicipio: dados.codigoMunicipio,
    logradouro: dados.logradouro ?? '',
    numero: dados.numero ?? '',
    complemento: dados.complemento ?? '',
    bairro: dados.bairro ?? ''
  };
}

function instituicao(
  dados: InstituicaoProps,
  cadastro: CadastroDeParticipantes,
  dataFinal: string
): string {
  return cadastro.registrarInstituicao(
    participanteDaInstituicao(dados.cnpj, dados),
    dataFinal,
    (dados.alteracoes ?? []).map((a) => ({
      data: a.data,
      anterior: participanteDaInstituicao(dados.cnpj, a.anterior)
    }))
  );
}

/**
 * O 0175 so informa alteracao dentro do periodo (Guia, 0175: DT_ALT). Fora
 * dele, quem monta a entrada errou a janela: bloqueia em vez de inventar data.
 */
function alteracoesNoPeriodo(
  dados: InstituicaoProps,
  periodo: { readonly dataInicial: string; readonly dataFinal: string },
  pendencias: Pendencias
): boolean {
  const alteracoes = dados.alteracoes ?? [];
  // A sequencia de estados depende da ordem: fora de ordem, o 0175 sairia
  // com o conteudo anterior errado sem ninguem perceber.
  if (alteracoes.some((a, i) => i > 0 && a.data < alteracoes[i - 1].data)) {
    pendencias.bloquear({
      codigo: 'ALTERACOES_FORA_DE_ORDEM',
      mensagem:
        `Alteracoes do cadastro de "${dados.nome}" (CNPJ ${dados.cnpj}) fora da ordem das ` +
        'datas: mande em ordem crescente',
      registro: '0175',
      referencia: dados.cnpj
    });
    return false;
  }
  const fora = alteracoes.filter((a) => a.data < periodo.dataInicial || a.data > periodo.dataFinal);
  if (fora.length === 0) return true;
  pendencias.bloquear({
    codigo: 'ALTERACAO_FORA_DO_PERIODO',
    mensagem:
      `Alteracao do cadastro de "${dados.nome}" (CNPJ ${dados.cnpj}) em ${fora[0].data}, ` +
      'fora do periodo do arquivo: o 0175 so informa alteracao dentro do periodo',
    registro: '0175',
    referencia: dados.cnpj
  });
  return false;
}

/**
 * A instituicao vira um 0150, cujo END e obrigatorio. Sem logradouro, bloqueia
 * em vez de emitir o campo vazio. Se o CNPJ ja e participante por documento
 * fiscal, o 0150 sai com os dados do documento e o endereco daqui nao e usado.
 */
function enderecoInformado(
  dados: InstituicaoProps,
  papel: string,
  cadastro: CadastroDeParticipantes,
  pendencias: Pendencias
): boolean {
  if (cadastro.possui(dados.cnpj) || formatarTexto(dados.logradouro, 60) !== '') return true;
  pendencias.bloquear({
    codigo: 'INSTITUICAO_SEM_ENDERECO',
    mensagem:
      `${papel} "${dados.nome}" (CNPJ ${dados.cnpj}) sem logradouro: o campo END do 0150 e ` +
      'obrigatorio',
    registro: '0150',
    referencia: dados.cnpj,
    fonte: FONTE_DO_END_DO_0150
  });
  return false;
}

/**
 * Bloco 1: 1010 (sempre) e 1601 (recebimentos por instrumento eletronico).
 * Nenhuma resposta do 1010 tem padrao: resposta ausente bloqueia.
 */
export function montarBloco1(
  dados: DadosDoBloco1,
  cadastro: CadastroDeParticipantes,
  pendencias: Pendencias
): Registro[] {
  const respostas = dados.respostas ?? {};
  const faltando = PERGUNTAS.filter((p) => respostas[p.chave] === undefined);
  if (faltando.length > 0) {
    pendencias.bloquear({
      codigo: 'RESPOSTA_DO_1010_AUSENTE',
      mensagem:
        'Registro 1010 sem resposta para: ' +
        faltando.map((p) => `${p.chave} (${p.campo})`).join(', ') +
        '. Nenhuma resposta e assumida como "N"',
      registro: '1010',
      fonte: 'Guia Pratico 3.2.4, registro 1010 (p. 290-291): 13 campos obrigatorios'
    });
  }
  for (const pergunta of PERGUNTAS) {
    if (pergunta.registroExigido !== null && respostas[pergunta.chave] === 'S') {
      pendencias.bloquear({
        codigo: 'REGISTRO_DO_BLOCO_1_FORA_DO_ESCOPO',
        mensagem:
          `Resposta "S" em ${pergunta.chave} (${pergunta.campo}) exige o registro ` +
          `${pergunta.registroExigido}, que esta fora do escopo`,
        registro: pergunta.registroExigido
      });
    }
  }

  const eletronicos = respostas.pagamentosEletronicos;
  const haRecebimentos = dados.recebimentos.length > 0;
  const haNotas = dados.notasComPagamentoEletronico.length > 0;
  if (haNotas && !haRecebimentos) {
    pendencias.bloquear({
      codigo: 'RECEBIMENTOS_ELETRONICOS_AUSENTES',
      mensagem:
        `${dados.notasComPagamentoEletronico.length} nota(s) de saida com pagamento eletronico ` +
        '(cartao ou Pix) no XML e nenhuma linha em "recebimentosEletronicos" (registro 1601)',
      registro: '1601',
      referencia: dados.notasComPagamentoEletronico[0]
    });
  }
  if (eletronicos === 'S' && !haRecebimentos && !haNotas) {
    pendencias.bloquear({
      codigo: 'RECEBIMENTOS_ELETRONICOS_AUSENTES',
      mensagem: 'IND_CART respondido "S" e nenhuma linha em "recebimentosEletronicos" (1601)',
      registro: '1601'
    });
  }
  if (eletronicos === 'N' && (haRecebimentos || haNotas)) {
    pendencias.bloquear({
      codigo: 'RESPOSTA_DO_1010_INCOERENTE',
      mensagem:
        'IND_CART respondido "N", mas ha recebimentos eletronicos informados ou nota de saida ' +
        'com pagamento eletronico no XML',
      registro: '1010'
    });
  }

  const linhas1601: Registro[] = [];
  const combinacoes = new Set<string>();
  if (eletronicos === 'S') {
    for (const recebimento of dados.recebimentos) {
      const chave =
        semMascara(recebimento.instituicao.cnpj) +
        '|' +
        semMascara(recebimento.intermediador?.cnpj ?? '');
      if (combinacoes.has(chave)) {
        pendencias.bloquear({
          codigo: 'RECEBIMENTO_ELETRONICO_REPETIDO',
          mensagem:
            `Recebimentos eletronicos repetidos para a instituicao ${recebimento.instituicao.cnpj}` +
            ': mande uma linha por instituicao e intermediador',
          registro: '1601',
          referencia: recebimento.instituicao.cnpj
        });
        continue;
      }
      combinacoes.add(chave);
      const documento = semMascara(recebimento.instituicao.cnpj);
      if (documento.length !== 14) {
        pendencias.bloquear({
          codigo: 'INSTITUICAO_SEM_CNPJ',
          mensagem: `Instituicao de pagamento "${recebimento.instituicao.nome}" sem CNPJ de 14 posicoes`,
          registro: '1601',
          fonte: 'Guia Pratico 3.2.4, 1601 campo 02 (p. 309)'
        });
        continue;
      }
      const comEndereco = [
        enderecoInformado(
          recebimento.instituicao,
          'Instituicao de pagamento',
          cadastro,
          pendencias
        ),
        recebimento.intermediador === undefined ||
          enderecoInformado(recebimento.intermediador, 'Intermediador', cadastro, pendencias)
      ];
      const noPeriodo = [
        alteracoesNoPeriodo(recebimento.instituicao, dados, pendencias),
        recebimento.intermediador === undefined ||
          alteracoesNoPeriodo(recebimento.intermediador, dados, pendencias)
      ];
      if (comEndereco.includes(false) || noPeriodo.includes(false)) continue;
      const codigoIP = instituicao(recebimento.instituicao, cadastro, dados.dataFinal);
      const codigoIT = recebimento.intermediador
        ? instituicao(recebimento.intermediador, cadastro, dados.dataFinal)
        : '';
      linhas1601.push(
        registro(
          '1601',
          codigoIP,
          codigoIT,
          formatarCentavos(recebimento.totalVendasCentavos),
          formatarCentavos(recebimento.totalServicosCentavos),
          formatarCentavos(recebimento.totalOutrosCentavos)
        )
      );
    }
  }

  return [
    registro('1001', '0'),
    registro('1010', ...PERGUNTAS.map((p) => respostas[p.chave] ?? '')),
    ...linhas1601
  ];
}
