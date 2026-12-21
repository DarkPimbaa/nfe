import { Pendencias } from '@sped/application/Pendencias';
import { TabelasFiscais } from '@sped/contracts/TabelasFiscais';
import {
  ContabilistaProps,
  EmitenteProps,
  FichaDoItemProps,
  UnidadeProps
} from '@sped/domain/entrada';
import { Registro, registro } from '@sped/domain/registro';
import { decimalPositivo, formatarDecimal } from '@sped/shared/decimal';
import { dataValida, formatarData, formatarTexto, semMascara } from '@sped/shared/formato';

export type DadosDoBloco0 = {
  readonly codigoDaVersao: string;
  readonly finalidade: 'original' | 'substituto';
  readonly dataInicial: string;
  readonly dataFinal: string;
  readonly emitente: EmitenteProps;
  readonly contabilista: ContabilistaProps;
  /** Registros 0150 e 0175, ja montados. */
  readonly participantes: readonly Registro[];
  readonly fichas: ReadonlyMap<string, FichaDoItemProps>;
  /** Codigos de item referenciados em C170 e H010. */
  readonly itensUsados: ReadonlySet<string>;
  /** Unidades usadas nos documentos, por item (C170). */
  readonly unidadesDosDocumentos: ReadonlyMap<string, ReadonlySet<string>>;
  readonly unidades: readonly UnidadeProps[];
};

function so(digitos: string | undefined): string {
  return (digitos ?? '').replace(/\D/g, '');
}

function unidade(valor: string): string {
  return formatarTexto(valor).toUpperCase();
}

function telefone(valor: string | undefined, quem: string, pendencias: Pendencias): string {
  const digitos = so(valor);
  if (digitos.length <= 11) return digitos;
  pendencias.avisar({
    codigo: 'TELEFONE_NAO_CABE_NO_CAMPO',
    mensagem: `Telefone de ${quem} com mais de 11 digitos: campo FONE deixado vazio`,
    registro: '0005'
  });
  return '';
}

function abertura(dados: DadosDoBloco0, pendencias: Pendencias): Registro[] {
  const { emitente, contabilista } = dados;
  const cnpj = semMascara(emitente.cnpj);
  if (cnpj.length !== 14) {
    pendencias.bloquear({
      codigo: 'CNPJ_DO_DECLARANTE_INVALIDO',
      mensagem: `CNPJ do declarante com ${cnpj.length} posicoes (esperado 14)`,
      registro: '0000',
      fonte: 'NT 2026.001 v1.0, 0000 campo 07 (p. 45): C 014*'
    });
  }
  const cep = so(emitente.endereco.cep);
  if (cep.length !== 8) {
    pendencias.bloquear({
      codigo: 'CEP_DO_DECLARANTE_INVALIDO',
      mensagem: 'CEP do declarante sem 8 digitos',
      registro: '0005'
    });
  }
  const cpf = so(contabilista.cpf);
  if (cpf.length !== 11) {
    pendencias.bloquear({
      codigo: 'CPF_DO_CONTABILISTA_INVALIDO',
      mensagem: 'CPF do contabilista sem 11 digitos',
      registro: '0100'
    });
  }
  const cepDoContabilista = so(contabilista.cep);
  return [
    registro(
      '0000',
      dados.codigoDaVersao,
      dados.finalidade === 'original' ? '0' : '1',
      formatarData(dados.dataInicial),
      formatarData(dados.dataFinal),
      formatarTexto(emitente.razaoSocial, 100),
      cnpj,
      '',
      emitente.uf,
      semMascara(emitente.inscricaoEstadual),
      emitente.codigoMunicipio,
      formatarTexto(emitente.inscricaoMunicipal),
      '',
      'A',
      '1'
    ),
    registro('0001', '0'),
    registro(
      '0005',
      // Sem nome de fantasia cadastrado, repete o nome empresarial (campo obrigatorio).
      formatarTexto(emitente.nomeFantasia || emitente.razaoSocial, 60),
      cep,
      formatarTexto(emitente.endereco.logradouro, 60),
      formatarTexto(emitente.endereco.numero, 10),
      formatarTexto(emitente.endereco.complemento, 60),
      formatarTexto(emitente.endereco.bairro, 60),
      telefone(emitente.telefone, 'declarante', pendencias),
      '',
      formatarTexto(emitente.email)
    ),
    registro(
      '0100',
      formatarTexto(contabilista.nome, 100),
      cpf,
      formatarTexto(contabilista.crc, 15),
      semMascara(contabilista.cnpj),
      cepDoContabilista.length === 8 ? cepDoContabilista : '',
      formatarTexto(contabilista.logradouro, 60),
      formatarTexto(contabilista.numero, 10),
      formatarTexto(contabilista.complemento, 60),
      formatarTexto(contabilista.bairro, 60),
      telefone(contabilista.telefone, 'contabilista', pendencias),
      '',
      formatarTexto(contabilista.email),
      contabilista.codigoMunicipio
    )
  ];
}

function historico(
  ficha: FichaDoItemProps,
  dados: DadosDoBloco0,
  pendencias: Pendencias
): Registro[] {
  const linhas: Registro[] = [];
  const periodos = [...(ficha.historicoDescricao ?? [])].sort((a, b) =>
    a.dataInicial < b.dataInicial ? -1 : a.dataInicial > b.dataInicial ? 1 : 0
  );
  let fimAnterior = '';
  for (const h of periodos) {
    const valido =
      dataValida(h.dataInicial) &&
      dataValida(h.dataFinal) &&
      h.dataInicial <= h.dataFinal &&
      h.dataFinal < dados.dataFinal &&
      h.dataInicial > fimAnterior;
    if (!valido) {
      pendencias.bloquear({
        codigo: 'HISTORICO_DE_DESCRICAO_INVALIDO',
        mensagem:
          `Item ${ficha.codigo}: historico de descricao de ${h.dataInicial} a ${h.dataFinal} ` +
          'invalido (datas fora de ordem, sobrepostas ou nao anteriores ao fim do periodo)',
        registro: '0205',
        referencia: ficha.codigo,
        fonte: 'Guia Pratico 3.2.4, registro 0205 (p. 39)'
      });
      continue;
    }
    fimAnterior = h.dataFinal;
    linhas.push(
      registro(
        '0205',
        formatarTexto(h.descricaoAnterior),
        formatarData(h.dataInicial),
        formatarData(h.dataFinal),
        ''
      )
    );
  }
  return linhas;
}

function conversoes(
  ficha: FichaDoItemProps,
  dados: DadosDoBloco0,
  usadas: Set<string>,
  pendencias: Pendencias
): Registro[] {
  const linhas: Registro[] = [];
  const deEstoque = unidade(ficha.unidadeEstoque);
  const nosDocumentos = [...(dados.unidadesDosDocumentos.get(ficha.codigo) ?? [])].sort();
  for (const usada of nosDocumentos) {
    // Nunca 0220 da unidade de estoque para ela mesma.
    if (usada === deEstoque) continue;
    const fator = (ficha.fatoresConversao ?? []).find((f) => unidade(f.unidade) === usada);
    const formatado = fator ? formatarDecimal(fator.fator, 6) : null;
    if (!fator || formatado === null || !decimalPositivo(fator.fator)) {
      pendencias.bloquear({
        codigo: 'FATOR_DE_CONVERSAO_AUSENTE',
        mensagem:
          `Item ${ficha.codigo}: documento em "${usada}" e estoque em "${deEstoque}" sem fator ` +
          'de conversao valido (maior que zero, ate 6 casas) na ficha',
        registro: '0220',
        referencia: ficha.codigo,
        unidade: usada,
        fonte: 'Guia Pratico 3.2.4, C170 campo 06 (p. 82) e registro 0220 (p. 41-42)'
      });
      continue;
    }
    usadas.add(usada);
    linhas.push(registro('0220', usada, formatado, formatarTexto(fator.codigoBarras)));
  }
  return linhas;
}

function item(
  ficha: FichaDoItemProps,
  dados: DadosDoBloco0,
  usadas: Set<string>,
  pendencias: Pendencias
): Registro[] {
  const erro = (campo: string, valor: string): void => {
    pendencias.bloquear({
      codigo: 'FICHA_DO_ITEM_INVALIDA',
      mensagem: `Item ${ficha.codigo}: ${campo} "${valor}" fora do formato do registro 0200`,
      registro: '0200',
      referencia: ficha.codigo,
      fonte: 'NT 2026.001 v1.0 e Guia Pratico 3.2.4, registro 0200 (p. 36-39)'
    });
  };
  const codigo = formatarTexto(ficha.codigo);
  if (codigo.length > 60) erro('codigo', ficha.codigo);
  const ncm = so(ficha.ncm);
  if (ncm !== '' && ncm.length !== 8) erro('NCM', ficha.ncm ?? '');
  const genero = so(ficha.genero);
  if (genero !== '' && genero.length !== 2) erro('genero', ficha.genero ?? '');
  const cest = so(ficha.cest);
  if (cest !== '' && cest.length !== 7) erro('CEST', ficha.cest ?? '');
  const deEstoque = unidade(ficha.unidadeEstoque);
  if (deEstoque.length > 6) erro('unidade de estoque', ficha.unidadeEstoque);
  let aliquota = '';
  if (ficha.aliquotaInterna !== undefined) {
    const formatada = formatarDecimal(ficha.aliquotaInterna, 2);
    if (formatada === null) erro('aliquota interna', ficha.aliquotaInterna);
    else aliquota = formatada;
  }
  usadas.add(deEstoque);
  return [
    registro(
      '0200',
      codigo,
      formatarTexto(ficha.descricao),
      formatarTexto(ficha.codigoBarras),
      '',
      deEstoque,
      ficha.tipoItem,
      ncm,
      '',
      genero,
      '',
      aliquota,
      cest
    ),
    ...historico(ficha, dados, pendencias),
    ...conversoes(ficha, dados, usadas, pendencias)
  ];
}

/**
 * Bloco 0: 0000, 0001, 0005, 0100, 0150/0175, 0190, 0200/0205/0220.
 * So entram participantes, unidades e itens referenciados em outro registro.
 */
export function montarBloco0(
  dados: DadosDoBloco0,
  tabelas: TabelasFiscais,
  pendencias: Pendencias
): Registro[] {
  const usadas = new Set<string>();
  for (const unidades of dados.unidadesDosDocumentos.values()) {
    for (const u of unidades) usadas.add(u);
  }

  const itens: Registro[] = [];
  for (const codigo of [...dados.itensUsados].sort()) {
    const ficha = dados.fichas.get(codigo);
    // Item sem ficha ja foi apontado por quem o referenciou (C170 ou H010).
    if (ficha) itens.push(...item(ficha, dados, usadas, pendencias));
  }

  const descricoes = new Map(dados.unidades.map((u) => [unidade(u.codigo), u.descricao]));
  const unidades: Registro[] = [];
  for (const codigo of [...usadas].sort()) {
    const descricao =
      descricoes.get(codigo) ?? tabelas.unidadeDeMedida(codigo, dados.dataFinal)?.descricao;
    if (descricao === undefined) {
      pendencias.bloquear({
        codigo: 'UNIDADE_SEM_DESCRICAO',
        mensagem:
          `Unidade "${codigo}" usada no arquivo sem descricao: informe em "unidades" ` +
          '(registro 0190)',
        registro: '0190',
        referencia: codigo,
        unidade: codigo
      });
      continue;
    }
    unidades.push(registro('0190', codigo, formatarTexto(descricao)));
  }

  return [...abertura(dados, pendencias), ...dados.participantes, ...unidades, ...itens];
}
