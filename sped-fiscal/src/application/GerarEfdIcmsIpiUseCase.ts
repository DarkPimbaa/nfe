import { LeitorNotaFiscal } from '@sped/contracts/LeitorNotaFiscal';
import { TabelasFiscais } from '@sped/contracts/TabelasFiscais';
import { EntradaEfdProps, FichaDoItemProps, entradaEfdSchema } from '@sped/domain/entrada';
import { VERSAO_MATRIZ_CREDITO, ehCompraParaUsoOuAtivo } from '@sped/domain/matriz-credito';
import { NotaFiscalLida } from '@sped/domain/nota-fiscal';
import { Registro } from '@sped/domain/registro';
import { ResultadoEfd, ResumoApuracao } from '@sped/domain/resultado';
import {
  FIM_DE_LINHA,
  codificarLatin1,
  dataValida,
  montarLinha,
  restringirALatin1,
  semMascara,
  ultimoDiaDoMes
} from '@sped/shared/formato';
import { autovalidar } from './autovalidacao';
import { montarBloco0 } from './blocos/bloco-0';
import { montarBloco1 } from './blocos/bloco-1';
import { fecharArquivo } from './blocos/bloco-9';
import { montarBlocoC } from './blocos/bloco-c';
import { montarBlocoE } from './blocos/bloco-e';
import { montarBlocoH } from './blocos/bloco-h';
import { blocoSemDados } from './blocos/sem-dados';
import { identificacao } from './documentos/comum';
import { escriturarEntrada } from './documentos/entrada';
import { escriturarSaida } from './documentos/saida';
import { DocumentoEscriturado } from './documentos/tipos';
import { CadastroDeParticipantes } from './participantes';
import { Pendencias } from './Pendencias';

/** Primeiro periodo aceito: o gerador so conhece o leiaute de 2027 em diante. */
const INICIO_DO_ESCOPO = '2027-01-01';

/** Texto do aviso do ICMS antecipado de AL (decisao do dono, 14/12/2026). */
const AVISO_DO_ANTECIPADO = 'ICMS antecipado (Lei 6.474/2004) não escriturado neste arquivo';

/**
 * Gera o arquivo da EFD ICMS/IPI a partir de dados ja resolvidos.
 *
 * Puro: sem banco, sem rede, sem relogio. Com qualquer pendencia bloqueante
 * NAO devolve arquivo, so a lista do que falta.
 */
export class GerarEfdIcmsIpiUseCase {
  constructor(
    private readonly leitor: LeitorNotaFiscal,
    private readonly tabelas: TabelasFiscais
  ) {}

  execute(props: unknown): ResultadoEfd {
    const pendencias = new Pendencias();
    const lido = entradaEfdSchema.safeParse(props);
    if (!lido.success) {
      for (const problema of lido.error.issues) {
        pendencias.bloquear({
          codigo: 'ENTRADA_INVALIDA',
          mensagem: `${problema.path.join('.') || '(raiz)'}: ${problema.message}`
        });
      }
      return this.recusar(pendencias, null, null);
    }
    const entrada = lido.data;
    const { dataInicial, dataFinal } = entrada.periodo;

    if (!this.periodoValido(dataInicial, dataFinal, pendencias)) {
      return this.recusar(pendencias, null, null);
    }
    const versao = this.tabelas.versaoDoLeiaute(dataFinal);
    this.validarEscopo(entrada, versao === null, pendencias);

    const fichas = this.indexarFichas(entrada, pendencias);
    const participantes = new CadastroDeParticipantes();
    const documentos = this.escriturarDocumentos(entrada, fichas, participantes, pendencias);
    this.avisarAntecipado(entrada, documentos, pendencias);
    this.avisarDiferencialDeAliquota(documentos, entrada.emitente, pendencias);
    this.avisarDiferencaDeTotal(documentos, pendencias);

    const blocoH = montarBlocoH(entrada.inventario, fichas, dataFinal, pendencias);
    const bloco1 = montarBloco1(
      {
        respostas: entrada.respostas1010,
        recebimentos: entrada.recebimentosEletronicos,
        notasComPagamentoEletronico: this.notasComPagamentoEletronico(documentos, dataFinal),
        dataInicial,
        dataFinal
      },
      participantes,
      pendencias
    );
    const soma = (operacao: 'entrada' | 'saida', campo: 'icms' | 'fcp'): number =>
      documentos
        .filter((d) => d.operacao === operacao && !d.cancelado)
        .reduce(
          (total, d) =>
            total +
            (campo === 'fcp'
              ? d.fcpParaOFundoCentavos
              : d.analiticos.reduce((s, l) => s + l.icmsCentavos, 0)),
          0
        );
    const blocoE = montarBlocoE(
      {
        uf: entrada.emitente.uf,
        dataInicial,
        dataFinal,
        totalDebitosCentavos: soma('saida', 'icms'),
        totalCreditosCentavos: soma('entrada', 'icms'),
        saldoCredorAnteriorCentavos: entrada.saldoCredorAnteriorCentavos,
        fcpSaidasCentavos: soma('saida', 'fcp'),
        fcpEntradasCreditadasCentavos: soma('entrada', 'fcp')
      },
      this.tabelas,
      pendencias
    );

    if (entrada.contabilista === undefined || versao === null) {
      return this.recusar(pendencias, versao?.codigo ?? null, blocoE.apuracao);
    }

    const unidadesDosDocumentos = new Map<string, Set<string>>();
    const itensUsados = new Set<string>(blocoH.itensUsados);
    for (const doc of documentos) {
      for (const item of doc.itens) {
        itensUsados.add(item.codigoItem);
        const unidades = unidadesDosDocumentos.get(item.codigoItem) ?? new Set<string>();
        unidades.add(item.unidade);
        unidadesDosDocumentos.set(item.codigoItem, unidades);
      }
    }
    const bloco0 = montarBloco0(
      {
        codigoDaVersao: versao.codigo,
        finalidade: entrada.finalidade,
        dataInicial,
        dataFinal,
        emitente: entrada.emitente,
        contabilista: entrada.contabilista,
        participantes: participantes.registros(),
        fichas,
        itensUsados,
        unidadesDosDocumentos,
        unidades: entrada.unidades ?? []
      },
      this.tabelas,
      pendencias
    );

    if (pendencias.haBloqueio) return this.recusar(pendencias, versao.codigo, blocoE.apuracao);

    const linhas = fecharArquivo([
      bloco0,
      blocoSemDados('B'),
      montarBlocoC(documentos),
      blocoSemDados('D'),
      blocoE.registros,
      blocoSemDados('G'),
      blocoH.registros,
      blocoSemDados('K'),
      bloco1
    ]);
    for (const falha of autovalidar(linhas)) pendencias.bloquear(falha);
    if (pendencias.haBloqueio) return this.recusar(pendencias, versao.codigo, blocoE.apuracao);

    return this.entregar(linhas, pendencias, versao.codigo, blocoE.apuracao);
  }

  private periodoValido(dataInicial: string, dataFinal: string, pendencias: Pendencias): boolean {
    if (!dataValida(dataInicial) || !dataValida(dataFinal)) {
      pendencias.bloquear({
        codigo: 'PERIODO_INVALIDO',
        mensagem: `Periodo com data invalida: ${dataInicial} a ${dataFinal}`,
        registro: '0000'
      });
      return false;
    }
    const ano = Number(dataFinal.slice(0, 4));
    const mes = Number(dataFinal.slice(5, 7));
    const mesCompleto =
      dataInicial === `${dataFinal.slice(0, 7)}-01` &&
      Number(dataFinal.slice(8, 10)) === ultimoDiaDoMes(ano, mes);
    if (!mesCompleto) {
      pendencias.bloquear({
        codigo: 'PERIODO_INVALIDO',
        mensagem:
          `Periodo ${dataInicial} a ${dataFinal}: o gerador so aceita um mes civil completo ` +
          '(inicio ou encerramento de atividade no meio do mes esta fora do escopo)',
        registro: '0000',
        fonte: 'Guia Pratico 3.2.4, 0000 campos 04 e 05 (p. 29)'
      });
      return false;
    }
    if (dataFinal < INICIO_DO_ESCOPO) {
      pendencias.bloquear({
        codigo: 'PERIODO_ANTERIOR_A_2027',
        mensagem:
          `Periodo encerrado em ${dataFinal}: o gerador so produz o leiaute 021, obrigatorio a ` +
          'partir de 01/01/2027',
        registro: '0000',
        fonte: 'NT 2026.001 v1.0, item 3.1.1 (p. 30) e Anexo I (p. 143)'
      });
      return false;
    }
    return true;
  }

  private validarEscopo(
    entrada: EntradaEfdProps,
    semLeiaute: boolean,
    pendencias: Pendencias
  ): void {
    if (semLeiaute) {
      pendencias.bloquear({
        codigo: 'LEIAUTE_SEM_VERSAO',
        mensagem:
          `Nao ha versao de leiaute na tabela da lib para o periodo encerrado em ` +
          `${entrada.periodo.dataFinal}`,
        registro: '0000'
      });
    }
    if (entrada.perfil !== 'A') {
      pendencias.bloquear({
        codigo: 'PERFIL_FORA_DO_ESCOPO',
        mensagem: `Perfil ${entrada.perfil}: so o perfil A esta no escopo`,
        registro: '0000'
      });
    }
    if (entrada.atividade !== 'outros') {
      pendencias.bloquear({
        codigo: 'ATIVIDADE_FORA_DO_ESCOPO',
        mensagem: 'Atividade industrial ou equiparada esta fora do escopo',
        registro: '0000'
      });
    }
    if (!['1', '3'].includes(entrada.emitente.crt)) {
      pendencias.bloquear({
        codigo: 'REGIME_FORA_DO_ESCOPO',
        mensagem: `CRT ${entrada.emitente.crt}: so o Simples Nacional (CRT 1) e o regime normal (CRT 3) estao no escopo`,
        registro: '0000'
      });
    }
    if (!this.tabelas.ufSuportada(entrada.emitente.uf)) {
      pendencias.bloquear({
        codigo: 'UF_SEM_TABELA',
        mensagem: `UF ${entrada.emitente.uf} sem tabelas de ajuste e de obrigacoes na lib`,
        registro: '0000'
      });
    }
    if (entrada.contabilista === undefined) {
      pendencias.bloquear({
        codigo: 'CONTABILISTA_AUSENTE',
        mensagem: 'Dados do contabilista ausentes (registro 0100, obrigatorio)',
        registro: '0100',
        fonte: 'Guia Pratico 3.2.4, registro 0100 (p. 32-33)'
      });
    }
    if (entrada.declaracaoBlocoD === undefined) {
      pendencias.bloquear({
        codigo: 'BLOCO_D_SEM_DECLARACAO',
        mensagem:
          'Falta a declaracao do periodo de que nao ha documento de transporte ou de ' +
          'comunicacao a escriturar (Bloco D sem dados)',
        registro: 'D001'
      });
    } else if ('naoEscrituradoPeloGerador' in entrada.declaracaoBlocoD) {
      pendencias.avisar({
        codigo: 'BLOCO_D_NAO_ESCRITURADO',
        mensagem:
          'Bloco D (transporte e comunicacao) vai sem documentos (D001 sem dados). O sistema ' +
          'nao escritura CT-e nem documentos de servico de comunicacao tomados ou prestados. ' +
          'Se a loja teve algum no mes, lance no seu sistema antes de transmitir: sem isso, a ' +
          'escrituracao fica incompleta.',
        registro: 'D001',
        fonte: entrada.declaracaoBlocoD.fonte
      });
    }
  }

  private indexarFichas(
    entrada: EntradaEfdProps,
    pendencias: Pendencias
  ): Map<string, FichaDoItemProps> {
    const fichas = new Map<string, FichaDoItemProps>();
    for (const ficha of entrada.itens) {
      if (fichas.has(ficha.codigo)) {
        pendencias.bloquear({
          codigo: 'FICHA_DO_ITEM_REPETIDA',
          mensagem: `Mais de uma ficha para o item ${ficha.codigo}`,
          registro: '0200',
          referencia: ficha.codigo
        });
        continue;
      }
      fichas.set(ficha.codigo, ficha);
    }
    return fichas;
  }

  private ler(xml: string, origem: string, pendencias: Pendencias): NotaFiscalLida | null {
    try {
      return this.leitor.ler(xml);
    } catch (erro) {
      pendencias.bloquear({
        codigo: 'XML_ILEGIVEL',
        mensagem: `${origem}: ${erro instanceof Error ? erro.message : String(erro)}`,
        registro: 'C100',
        referencia: origem
      });
      return null;
    }
  }

  private escriturarDocumentos(
    entrada: EntradaEfdProps,
    fichas: ReadonlyMap<string, FichaDoItemProps>,
    participantes: CadastroDeParticipantes,
    pendencias: Pendencias
  ): DocumentoEscriturado[] {
    const { dataInicial, dataFinal } = entrada.periodo;
    const documentos: DocumentoEscriturado[] = [];
    const chaves = new Set<string>();
    const repetida = (nota: NotaFiscalLida): boolean => {
      if (!chaves.has(nota.chave)) {
        chaves.add(nota.chave);
        return false;
      }
      pendencias.bloquear({
        codigo: 'DOCUMENTO_REPETIDO',
        mensagem: `Documento enviado mais de uma vez (${identificacao(nota)})`,
        registro: 'C100',
        referencia: nota.chave
      });
      return true;
    };

    entrada.entradas.forEach((doc, i) => {
      const nota = this.ler(doc.xml, `entradas[${i}]`, pendencias);
      if (nota === null || repetida(nota)) return;
      const escriturado = escriturarEntrada(nota, doc, {
        emitente: entrada.emitente,
        dataInicial,
        dataFinal,
        fichas,
        participantes,
        pendencias
      });
      if (escriturado) documentos.push(escriturado);
    });
    entrada.saidas.forEach((doc, i) => {
      const nota = this.ler(doc.xml, `saidas[${i}]`, pendencias);
      if (nota === null || repetida(nota)) return;
      const escriturado = escriturarSaida(nota, doc.situacao === 'cancelada', {
        emitente: entrada.emitente,
        dataInicial,
        dataFinal,
        participantes,
        pendencias
      });
      if (escriturado) documentos.push(escriturado);
    });
    return documentos;
  }

  /**
   * ICMS antecipado de AL: fica FORA do arquivo nesta versao (decisao do dono).
   * Nao bloqueia; lista as entradas interestaduais (CFOP 2.xxx) do periodo,
   * inclusive a devolucao de venda de emissao propria (2.202).
   */
  private avisarAntecipado(
    entrada: EntradaEfdProps,
    documentos: readonly DocumentoEscriturado[],
    pendencias: Pendencias
  ): void {
    if (semMascara(entrada.emitente.uf) !== 'AL') return;
    const interestaduais = documentos.filter(
      (d) =>
        d.operacao === 'entrada' && !d.cancelado && d.analiticos.some((l) => l.cfop.startsWith('2'))
    );
    if (interestaduais.length === 0) return;
    pendencias.avisar({
      codigo: 'ICMS_ANTECIPADO_NAO_ESCRITURADO',
      mensagem:
        `${AVISO_DO_ANTECIPADO}. Entradas com CFOP 2.xxx no periodo (${interestaduais.length}): ` +
        interestaduais
          .map((d) => `NF-e ${d.nota.numero} serie ${d.nota.serie}, chave ${d.nota.chave}`)
          .join('; '),
      registro: 'E110',
      fonte: 'Decisao do dono (14/12/2026). Lei 6.474/2004 de AL nao lida pela lib'
    });
  }

  /**
   * Compra de outro Estado para uso, consumo ou ativo: o diferencial de aliquota
   * nao e calculado nem lancado aqui. Omiti-lo em silencio seria imposto a menos.
   */
  private avisarDiferencialDeAliquota(
    documentos: readonly DocumentoEscriturado[],
    loja: EntradaEfdProps['emitente'],
    pendencias: Pendencias
  ): void {
    const deOutroEstado = (d: DocumentoEscriturado, cfop: string): boolean =>
      d.nota.emitente.uf ? d.nota.emitente.uf !== loja.uf : cfop.startsWith('2');
    const notas = documentos
      .filter((d) => d.operacao === 'entrada' && !d.cancelado)
      .map((d) => ({
        nota: d.nota,
        linhas: d.analiticos.filter(
          (l) => ehCompraParaUsoOuAtivo(l.cfop) && deOutroEstado(d, l.cfop)
        )
      }))
      .filter((n) => n.linhas.length > 0);
    if (notas.length === 0) return;
    const reais = (centavos: number): string =>
      (centavos / 100).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    pendencias.avisar({
      codigo: 'DIFERENCIAL_DE_ALIQUOTA_NAO_CALCULADO',
      mensagem:
        `Falta o diferencial de alíquota de ${notas.length} ` +
        `${notas.length === 1 ? 'compra' : 'compras'} de outro Estado para uso ou ativo da loja: ` +
        notas
          .map(
            ({ nota, linhas }) =>
              `NF-e ${nota.numero}, série ${nota.serie}, de ${nota.emitente.uf ?? 'outro Estado'}, ` +
              `R$ ${reais(linhas.reduce((s, l) => s + l.valorOperacaoCentavos, 0))}, chave ${nota.chave}`
          )
          .join('; ') +
        // No Simples o imposto pode ir na DeSTDA: o arquivo nao espera por ele.
        (loja.crt === '1'
          ? '. O imposto não está no arquivo: declare na DeSTDA ou lance no SPED (E110, E111 e ' +
            'E116), nunca nos dois.'
          : '. Inclua o imposto antes de transmitir.') +
        ' Nas notas com substituição tributária, ' +
        'confira se o fornecedor já recolheu.' +
        // No Simples nao ha saldo credor a levar para o mes seguinte.
        (loja.crt === '1'
          ? ''
          : ' Se o saldo credor final mudar, avise a loja: o SPED do mês seguinte usa o saldo ' +
            'deste arquivo.'),
      registro: 'E110',
      fonte: 'LC 87/1996, art. 12, XV (LC 190/2022). Forma de recolher em AL nao lida'
    });
  }

  /**
   * Com CBS, IBS e IS (2027), o VL_DOC deixa de bater com a soma do VL_OPR dos
   * C190 (Guia 3.2.4, C100 campo 12 e C190 campo 05). So avisa.
   */
  private avisarDiferencaDeTotal(
    documentos: readonly DocumentoEscriturado[],
    pendencias: Pendencias
  ): void {
    const diferentes = documentos.filter(
      (d) =>
        !d.cancelado &&
        d.analiticos.reduce((s, l) => s + l.valorOperacaoCentavos, 0) !== d.valorDocumentoCentavos
    );
    if (diferentes.length === 0) return;
    pendencias.avisar({
      codigo: 'VL_DOC_DIFERENTE_DA_SOMA_DO_VL_OPR',
      mensagem:
        `${diferentes.length} documento(s) com valor total (vNF) diferente da soma do valor da ` +
        'operacao dos registros analiticos. Esperado quando ha CBS, IBS ou IS; confira os ' +
        `demais. Primeiros: ${diferentes
          .slice(0, 10)
          .map((d) => d.nota.chave)
          .join(', ')}`,
      registro: 'C190',
      fonte: 'Guia Pratico 3.2.4, C100 campo 12 (p. 67) e C190 campo 05 (p. 107)'
    });
  }

  private notasComPagamentoEletronico(
    documentos: readonly DocumentoEscriturado[],
    dataFinal: string
  ): string[] {
    return documentos
      .filter(
        (d) =>
          d.operacao === 'saida' &&
          !d.cancelado &&
          d.nota.pagamentos.some(
            (p) => this.tabelas.meioDePagamentoEletronico(p.tPag, dataFinal) !== null
          )
      )
      .map((d) => d.nota.chave);
  }

  private recusar(
    pendencias: Pendencias,
    versaoLeiaute: string | null,
    apuracao: ResumoApuracao | null
  ): ResultadoEfd {
    return {
      arquivo: null,
      bloqueantes: pendencias.bloqueantes,
      avisos: pendencias.avisos,
      resumo: {
        versaoLeiaute,
        versaoMatrizCredito: VERSAO_MATRIZ_CREDITO,
        apuracao,
        contagemPorRegistro: {},
        totalLinhas: 0
      }
    };
  }

  private entregar(
    linhas: readonly Registro[],
    pendencias: Pendencias,
    versaoLeiaute: string,
    apuracao: ResumoApuracao
  ): ResultadoEfd {
    const bruto =
      linhas.map((l) => montarLinha([l.reg, ...l.campos])).join(FIM_DE_LINHA) + FIM_DE_LINHA;
    const texto = restringirALatin1(bruto);
    const { bytes, substituidos } = codificarLatin1(texto);
    const trocados = Array.from(bruto.normalize('NFC')).filter(
      (c) => (c.codePointAt(0) ?? 0) > 255
    ).length;
    if (trocados + substituidos > 0) {
      pendencias.avisar({
        codigo: 'CARACTERE_FORA_DO_LATIN1',
        mensagem:
          `${trocados} caractere(s) sem representacao em ISO 8859-1 foram trocados por "?" ` +
          '(nomes, enderecos ou descricoes)',
        fonte: 'NT 2026.001 v1.0, item 2.1.1'
      });
    }
    const contagemPorRegistro: Record<string, number> = {};
    for (const linha of linhas) {
      contagemPorRegistro[linha.reg] = (contagemPorRegistro[linha.reg] ?? 0) + 1;
    }
    return {
      arquivo: { texto, bytes },
      bloqueantes: [],
      avisos: pendencias.avisos,
      resumo: {
        versaoLeiaute,
        versaoMatrizCredito: VERSAO_MATRIZ_CREDITO,
        apuracao,
        contagemPorRegistro,
        totalLinhas: linhas.length
      }
    };
  }
}
