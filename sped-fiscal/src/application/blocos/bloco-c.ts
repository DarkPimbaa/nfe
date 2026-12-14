import {
  DocumentoEscriturado,
  LinhaAnalitica,
  ValorOpcional
} from '@sped/application/documentos/tipos';
import { Registro, registro } from '@sped/domain/registro';
import { formatarCentavos } from '@sped/shared/decimal';
import { formatarData } from '@sped/shared/formato';

function opcional(valor: ValorOpcional): string {
  return valor === null ? '' : formatarCentavos(valor);
}

/** SER com tres posicoes para os modelos 55 e 65 (Guia 3.2.4, C100 campo 07, p. 66). */
function serie(valor: string): string {
  return valor.padStart(3, '0');
}

function numero(valor: string): string {
  return valor.replace(/^0+(?=\d)/, '');
}

/** C100 de documento cancelado: so os 8 campos da excecao 1 (Guia 3.2.4, p. 63). */
function c100Cancelado(doc: DocumentoEscriturado): Registro {
  const vazios: string[] = new Array<string>(20).fill('');
  return registro(
    'C100',
    doc.operacao === 'saida' ? '1' : '0',
    doc.emissaoPropria ? '0' : '1',
    '',
    doc.nota.modelo,
    '02',
    serie(doc.nota.serie),
    numero(doc.nota.numero),
    doc.nota.chave,
    ...vazios
  );
}

/**
 * IND_OPER e IND_EMIT sao independentes: a devolucao de venda emitida pela loja
 * e entrada (0) de emissao propria (0). Guia 3.2.4, C100 campos 02 e 03 (p. 66).
 */
function c100(doc: DocumentoEscriturado): Registro {
  return registro(
    'C100',
    doc.operacao === 'saida' ? '1' : '0',
    doc.emissaoPropria ? '0' : '1',
    doc.codigoParticipante ?? '',
    doc.nota.modelo,
    '00',
    serie(doc.nota.serie),
    numero(doc.nota.numero),
    doc.nota.chave,
    formatarData(doc.dataDocumento),
    formatarData(doc.dataEntradaSaida),
    formatarCentavos(doc.valorDocumentoCentavos),
    doc.indicadorPagamento,
    formatarCentavos(doc.descontoCentavos),
    formatarCentavos(doc.abatimentoCentavos),
    formatarCentavos(doc.mercadoriaCentavos),
    doc.indicadorFrete,
    formatarCentavos(doc.freteCentavos),
    formatarCentavos(doc.seguroCentavos),
    formatarCentavos(doc.outrasDespesasCentavos),
    formatarCentavos(doc.baseCentavos),
    formatarCentavos(doc.icmsCentavos),
    opcional(doc.baseSTCentavos),
    opcional(doc.icmsSTCentavos),
    opcional(doc.ipiCentavos),
    opcional(doc.pisCentavos),
    opcional(doc.cofinsCentavos),
    opcional(doc.pisSTCentavos),
    opcional(doc.cofinsSTCentavos)
  );
}

/**
 * C170 de entrada de terceiros (a nota de emissao propria nao tem C170: Guia
 * 3.2.4, C100, excecao 2, p. 63). Campos 16 a 38 (ST, IPI, PIS, COFINS, conta e abatimento)
 * ficam vazios: sem credito desses tributos, nada a informar (Guia 3.2.4, C100,
 * "IMPORTANTE" da p. 62 e resposta 3 da p. 69).
 */
function c170(doc: DocumentoEscriturado): Registro[] {
  return doc.itens.map((item) =>
    registro(
      'C170',
      String(item.numero),
      item.codigoItem,
      '',
      item.quantidade,
      item.unidade,
      formatarCentavos(item.valorItemCentavos),
      formatarCentavos(item.descontoCentavos),
      '0',
      item.cst,
      item.cfop,
      '',
      formatarCentavos(item.baseCentavos),
      item.aliquota,
      formatarCentavos(item.icmsCentavos),
      ...new Array<string>(23).fill('')
    )
  );
}

function positivoOuVazio(centavos: number): string {
  return centavos > 0 ? formatarCentavos(centavos) : '';
}

function c190(linha: LinhaAnalitica): Registro[] {
  const registros = [
    registro(
      'C190',
      linha.cst,
      linha.cfop,
      linha.aliquota,
      formatarCentavos(linha.valorOperacaoCentavos),
      formatarCentavos(linha.baseCentavos),
      formatarCentavos(linha.icmsCentavos),
      formatarCentavos(linha.baseSTCentavos),
      formatarCentavos(linha.icmsSTCentavos),
      formatarCentavos(linha.reducaoCentavos),
      formatarCentavos(linha.ipiCentavos),
      ''
    )
  ];
  // C191: sempre que a linha tiver FCP proprio, FCP-ST ou FCP retido (decisao do dono).
  if (linha.fcpCentavos > 0 || linha.fcpSTCentavos > 0 || linha.fcpRetidoCentavos > 0) {
    registros.push(
      registro(
        'C191',
        positivoOuVazio(linha.fcpCentavos),
        positivoOuVazio(linha.fcpSTCentavos),
        positivoOuVazio(linha.fcpRetidoCentavos)
      )
    );
  }
  return registros;
}

export function registrosDoDocumento(doc: DocumentoEscriturado): Registro[] {
  if (doc.cancelado) return [c100Cancelado(doc)];
  return [c100(doc), ...c170(doc), ...doc.analiticos.flatMap(c190)];
}

/** Bloco C: documentos de entrada primeiro, depois os de saida, na ordem recebida. */
export function montarBlocoC(documentos: readonly DocumentoEscriturado[]): Registro[] {
  const entradas = documentos.filter((d) => d.operacao === 'entrada');
  const saidas = documentos.filter((d) => d.operacao === 'saida');
  const corpo = [...entradas, ...saidas].flatMap(registrosDoDocumento);
  return [registro('C001', corpo.length > 0 ? '0' : '1'), ...corpo];
}
