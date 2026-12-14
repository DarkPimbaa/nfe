import { Pendencias } from '@sped/application/Pendencias';
import { NotaFiscalLida, ParticipanteDaNota } from '@sped/domain/nota-fiscal';
import { DadosDoParticipante } from '@sped/application/participantes';
import { formatarTexto, semMascara } from '@sped/shared/formato';

/** cStat do protocolo que significa autorizacao de uso (mesma lista do @brasil-fiscal/core). */
const CSTAT_AUTORIZADA = ['100', '120', '150'];

export const FRETES_VALIDOS = ['0', '1', '2', '3', '4', '9'];

/** O campo END (10) do 0150 e obrigatorio: coluna "Obrig" = O. */
export const FONTE_DO_END_DO_0150 = 'Guia Pratico 3.2.4, registro 0150, campo 10 (p. 34)';

export function identificacao(nota: NotaFiscalLida): string {
  return `modelo ${nota.modelo}, serie ${nota.serie}, numero ${nota.numero}`;
}

export function notaAutorizada(nota: NotaFiscalLida): boolean {
  return nota.statusProtocolo !== null && CSTAT_AUTORIZADA.includes(nota.statusProtocolo);
}

/**
 * IND_PGTO (Guia, C100 campo 13): 0 a vista, 1 a prazo, 2 outros.
 * Usa o `indPag` do XML; sem `indPag`, "0" (como no arquivo que o contador
 * recebe hoje), salvo nota so com `tPag` 90 (sem pagamento), que vai como "2".
 */
export function indicadorDePagamento(nota: NotaFiscalLida): string {
  if (nota.pagamentos.some((p) => p.indPag === '1')) return '1';
  if (nota.pagamentos.some((p) => p.indPag === '0')) return '0';
  if (nota.pagamentos.length > 0 && nota.pagamentos.every((p) => p.tPag === '90')) return '2';
  return '0';
}

/** Dados do 0150 a partir do emitente/destinatario do XML; null com a pendencia registrada. */
export function participanteDaNota(
  parte: ParticipanteDaNota,
  papel: string,
  nota: NotaFiscalLida,
  pendencias: Pendencias
): DadosDoParticipante | null {
  const estrangeiro =
    parte.idEstrangeiro !== null || (parte.codigoPais !== null && parte.codigoPais !== '1058');
  if (estrangeiro) {
    pendencias.bloquear({
      codigo: 'PARTICIPANTE_DO_EXTERIOR',
      mensagem: `${papel} do exterior (${identificacao(nota)}): importacao e exportacao estao fora do escopo`,
      registro: '0150',
      referencia: nota.chave
    });
    return null;
  }
  const documento = semMascara(parte.cnpj ?? parte.cpf ?? '');
  if (documento.length !== 14 && documento.length !== 11) {
    pendencias.bloquear({
      codigo: 'PARTICIPANTE_SEM_DOCUMENTO',
      mensagem: `${papel} sem CNPJ ou CPF no XML (${identificacao(nota)})`,
      registro: '0150',
      referencia: nota.chave
    });
    return null;
  }
  if (parte.codigoMunicipio === null || !/^\d{7}$/.test(parte.codigoMunicipio)) {
    pendencias.bloquear({
      codigo: 'PARTICIPANTE_SEM_MUNICIPIO',
      mensagem: `${papel} sem codigo de municipio no XML (${identificacao(nota)}): o 0150 exige COD_MUN`,
      registro: '0150',
      referencia: nota.chave
    });
    return null;
  }
  if (formatarTexto(parte.logradouro, 60) === '') {
    pendencias.bloquear({
      codigo: 'PARTICIPANTE_SEM_ENDERECO',
      mensagem:
        `${papel} sem logradouro no XML (${identificacao(nota)}): o campo END do 0150 e ` +
        'obrigatorio',
      registro: '0150',
      referencia: nota.chave,
      fonte: FONTE_DO_END_DO_0150
    });
    return null;
  }
  const ie = semMascara(parte.inscricaoEstadual ?? '');
  return {
    documento,
    inscricaoEstadual: ie === 'ISENTO' ? '' : ie,
    nome: parte.nome,
    codigoMunicipio: parte.codigoMunicipio,
    logradouro: parte.logradouro ?? '',
    numero: parte.numero ?? '',
    complemento: parte.complemento ?? '',
    bairro: parte.bairro ?? ''
  };
}

/** Bloqueios que valem para qualquer nota escriturada (saida ou entrada). */
export function validarNotaEmProducao(
  nota: NotaFiscalLida,
  pendencias: Pendencias,
  exigirAutorizacao: boolean
): boolean {
  let ok = true;
  if (nota.ambiente !== '1') {
    pendencias.bloquear({
      codigo: 'NOTA_DE_HOMOLOGACAO',
      mensagem: `Nota emitida em homologacao (tpAmb ${nota.ambiente}): ${identificacao(nota)}`,
      registro: 'C100',
      referencia: nota.chave
    });
    ok = false;
  }
  if (exigirAutorizacao && !notaAutorizada(nota)) {
    pendencias.bloquear({
      codigo: 'NOTA_SEM_AUTORIZACAO',
      mensagem:
        `XML sem protocolo de autorizacao de uso (cStat ${nota.statusProtocolo ?? 'ausente'}): ` +
        identificacao(nota),
      registro: 'C100',
      referencia: nota.chave
    });
    ok = false;
  }
  return ok;
}
