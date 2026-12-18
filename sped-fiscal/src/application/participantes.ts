import { Registro, registro } from '@sped/domain/registro';
import { formatarData, formatarTexto, semMascara } from '@sped/shared/formato';

/** Codigo do Brasil na tabela de paises (NT 2026.001, item 3.2.1; Guia, 0150 campo 04). */
const BRASIL = '1058';

export type DadosDoParticipante = {
  /** CNPJ (14) ou CPF (11), sem mascara. */
  readonly documento: string;
  readonly inscricaoEstadual: string;
  readonly nome: string;
  readonly codigoMunicipio: string;
  readonly logradouro: string;
  readonly numero: string;
  readonly complemento: string;
  readonly bairro: string;
};

type Ocorrencia = {
  readonly data: string;
  readonly ordem: number;
  readonly dados: DadosDoParticipante;
};

type Participante = {
  readonly codigo: string;
  readonly documento: string;
  readonly inscricaoEstadual: string;
  readonly ocorrencias: Ocorrencia[];
};

/** Campos do 0150 que geram 0175 quando mudam (Guia, 0175 campo 03). */
const CAMPOS_ALTERAVEIS: ReadonlyArray<readonly [string, keyof DadosDoParticipante, number]> = [
  ['03', 'nome', 100],
  ['08', 'codigoMunicipio', 7],
  ['10', 'logradouro', 60],
  ['11', 'numero', 10],
  ['12', 'complemento', 60],
  ['13', 'bairro', 60]
];

/**
 * Cadastro de participantes do arquivo (0150 e 0175).
 *
 * - COD_PART e o CNPJ/CPF; uma segunda inscricao estadual do mesmo documento
 *   vira outro participante ("documento-IE"), como manda o Guia para mudanca
 *   de IE (0175: "deve ser criado novo participante").
 * - O 0150 traz os dados do ULTIMO evento do periodo; cada campo que mudou
 *   entre dois eventos vira um 0175 com o conteudo anterior.
 */
export class CadastroDeParticipantes {
  private readonly porCodigo = new Map<string, Participante>();
  private ordem = 0;

  /** Registra um evento do participante e devolve o COD_PART. */
  registrar(dados: DadosDoParticipante, data: string): string {
    const documento = semMascara(dados.documento);
    const ie = semMascara(dados.inscricaoEstadual);
    const doDocumento = [...this.porCodigo.values()].filter((p) => p.documento === documento);
    let participante = doDocumento.find((p) => p.inscricaoEstadual === ie);
    if (!participante) {
      const codigo = doDocumento.length === 0 ? documento : `${documento}-${ie || 'SEMIE'}`;
      participante = { codigo, documento, inscricaoEstadual: ie, ocorrencias: [] };
      this.porCodigo.set(codigo, participante);
    }
    this.ordem += 1;
    participante.ocorrencias.push({ data, ordem: this.ordem, dados });
    return participante.codigo;
  }

  /** O documento (CNPJ/CPF) ja e participante do arquivo? */
  possui(documento: string): boolean {
    const procurado = semMascara(documento);
    return [...this.porCodigo.values()].some((p) => p.documento === procurado);
  }

  /**
   * Registra uma instituicao de pagamento (1601). Se o CNPJ ja e participante
   * por documento fiscal, reaproveita o codigo sem alterar o cadastro.
   */
  registrarInstituicao(
    dados: DadosDoParticipante,
    data: string,
    alteracoes: ReadonlyArray<{
      readonly data: string;
      readonly anterior: DadosDoParticipante;
    }> = []
  ): string {
    const documento = semMascara(dados.documento);
    const existente = [...this.porCodigo.values()].find((p) => p.documento === documento);
    if (existente) return existente.codigo;
    if (alteracoes.length === 0) return this.registrar(dados, data);
    // Cada alteracao traz o cadastro de ANTES dela: o de depois e o anterior da
    // seguinte (ou o do fim do periodo). O primeiro estado nao tem data (nunca
    // vira 0175). Varias alteracoes no mesmo dia viram uma so: vale o ultimo
    // estado do dia contra o de antes do dia.
    const estados: Array<{ data: string; dados: DadosDoParticipante }> = [
      { data: '', dados: alteracoes[0].anterior }
    ];
    alteracoes.forEach((alteracao, i) => {
      const depois = i + 1 < alteracoes.length ? alteracoes[i + 1].anterior : dados;
      const ultimo = estados[estados.length - 1];
      if (estados.length > 1 && ultimo.data === alteracao.data) ultimo.dados = depois;
      else estados.push({ data: alteracao.data, dados: depois });
    });
    let codigo = '';
    for (const estado of estados) codigo = this.registrar(estado.dados, estado.data);
    return codigo;
  }

  registros(): Registro[] {
    const saida: Registro[] = [];
    const participantes = [...this.porCodigo.values()].sort((a, b) =>
      a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0
    );
    for (const participante of participantes) {
      const ocorrencias = [...participante.ocorrencias].sort(
        (a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0) || a.ordem - b.ordem
      );
      const atual = ocorrencias[ocorrencias.length - 1].dados;
      const cnpj = participante.documento.length === 14 ? participante.documento : '';
      const cpf = participante.documento.length === 11 ? participante.documento : '';
      saida.push(
        registro(
          '0150',
          participante.codigo,
          formatarTexto(atual.nome, 100),
          BRASIL,
          cnpj,
          cpf,
          participante.inscricaoEstadual,
          atual.codigoMunicipio,
          '',
          formatarTexto(atual.logradouro, 60),
          formatarTexto(atual.numero, 10),
          formatarTexto(atual.complemento, 60),
          formatarTexto(atual.bairro, 60)
        )
      );
      for (let i = 1; i < ocorrencias.length; i += 1) {
        const anterior = ocorrencias[i - 1].dados;
        const nova = ocorrencias[i];
        for (const [numeroDoCampo, campo, tamanho] of CAMPOS_ALTERAVEIS) {
          const antes = formatarTexto(anterior[campo], tamanho);
          const depois = formatarTexto(nova.dados[campo], tamanho);
          // CONT_ANT e obrigatorio: campo que estava vazio nao tem conteudo anterior a informar.
          if (antes !== depois && antes !== '') {
            saida.push(registro('0175', formatarData(nova.data), numeroDoCampo, antes));
          }
        }
      }
    }
    return saida;
  }
}
