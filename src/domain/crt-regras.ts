import type { NFeProps } from './entities/NFe';

/**
 * CRT x familia de codigos do ICMS + regra IBS/CBS do MEI.
 *
 * Fontes (nao herdar silenciosamente):
 * - MOC 7.00 Anexo I + Convenio SINIEF s/n 1970 Anexo III: CRT 1/2/3/4.
 * - NT 2024.001 v1.20 (CRT 4 - MEI), p. 12-13:
 *   . N12-20 (Facul., Rej. 590): "Informado CST para CRT igual a 1 ou 4",
 *     excecao monofasicos CST 02/15/53/61;
 *   . N12a-10 (Facul., Rej. 591): "Informado CSOSN para CRT diferente de
 *     1 ou 4" — logo CRT 2 (excesso de sublimite) usa CST como o Normal,
 *     nao CSOSN. A casa ("CSOSN so com 1/2/4") diverge da NT vigente;
 *     vale a NT: CSOSN so com 1 ou 4.
 *   . N12a-80 (55) / N12a-81 (65) (Obrig., Rej. 782, idDest <> 3):
 *     NF-e 55 aceita 102/300/400/900; NFC-e 65 aceita 102/300.
 *     500 fica de fora do MEI; 101/201/202/203/900 vedados na 65.
 * - Rej. 481 (MOC 7.0, facultativa): CRT da nota diverge do cadastro da
 *   SEFAZ. So a SEFAZ sabe — aqui so traduzimos para linguagem leiga.
 * - IBS/CBS no CRT 4: MEI NAO informa o grupo IBSCBS — NT 2026.005 v1.00/v1.01
 *   (DICAS, prod. 14/12/2026 pelo Ato Tecnico Conjunto n. 13/2026), nem
 *   tpRegimeIBSCBS/cAtivSN. Simples CRT 1/2 informa gTribSN (unificado) ou
 *   gIBSCBS (regime regular) + cAtivSN. Calendario confirmado pelo
 *   cronograma RFB 19/11/2026 (Ato 4/2026 alt. pelo 7/2026): NFS-e Simples
 *   01/01/2027, NF-e/NFC-e e demais DF-e do Simples 01/03/2027; CRT 3 desde
 *   2026. VIGENCIA CONFIRMADA para merge.
 */

/** CST monofasicos que excepcionam a Rej. 590 (N12-20, NT 2024.001 v1.20). */
export const CST_MONOFASICOS_EXCECAO_590: ReadonlySet<string> = new Set([
  '02',
  '15',
  '53',
  '61'
]);

/** CSOSN do MEI (CRT 4) com idDest <> 3 — N12a-80 (55), Rej. 782. */
export const CSOSN_PERMITIDOS_MEI_NFE: ReadonlySet<string> = new Set([
  '102',
  '300',
  '400',
  '900'
]);

/** CSOSN do MEI (CRT 4) com idDest <> 3 — N12a-81 (65), Rej. 782. */
export const CSOSN_PERMITIDOS_MEI_NFCE: ReadonlySet<string> = new Set(['102', '300']);

/**
 * Regra IBS/CBS do CRT 4 declarada (nao herdar do Simples em silencio).
 * VIGENCIA CONFIRMADA — NT 2026.005 v1.01 + Ato 4/7 + cronograma RFB 19/11/2026.
 */
export const REGRA_IBS_CBS_CRT4 = {
  fonte: [
    'IT 2025.002 v1.71 (tabela cClassTrib, Ato Tecnico Conjunto n. 10/2026)',
    'NT 2025.002 RTC (grupo IBSCBS)',
    'NT 2026.005 v1.00/v1.01 (Simples Nacional RTC, prod. 14/12/2026 pelo Ato Tecnico Conjunto n. 13/2026)',
    'Ato Conjunto RFB/CGIBS n. 4/2026 alterado pelo n. 7/2026 + cronograma RFB 19/11/2026 (NFS-e Simples 01/01/2027, NF-e/NFC-e Simples 01/03/2027)',
    'NT 2026.005 DICAS: MEI (CRT 4) nao informa IBSCBS nem tpRegimeIBSCBS/cAtivSN'
  ],
  tabela: 'Simples CRT 1/2: gTribSN (unificado) ou gIBSCBS (regime regular) + cAtivSN; MEI CRT 4: nao informa IBSCBS',
  obrigatoriedade: 'CONFIRMADA: Simples NF-e/NFC-e 01/03/2027, NFS-e 01/01/2027; CRT 3 desde 2026; MEI nunca informa IBSCBS',
  observacao:
    'MEI (CRT 4) nao informa IBSCBS/tpRegimeIBSCBS/cAtivSN (NT 2026.005 DICAS). Simples CRT 1/2 usa gTribSN ou gIBSCBS + cAtivSN; a validacao de CST x cClassTrib x modelo continua em errosCClassTrib.'
} as const;

/**
 * N12/N12a (Rej. 590/591) + NT 2024.001 (Rej. 782): CRT x CST/CSOSN por item.
 * Mensagens em linguagem leiga, com codigo de rejeicao para o suporte.
 * Trava tambem item com os dois codigos e item sem nenhum.
 */
export function errosCRT(nfe: NFeProps): string[] {
  const crt = nfe.emitente?.regimeTributario;
  if (crt === undefined) return [];
  const modelo = nfe.identificacao?.modelo ?? '55';
  const destino = nfe.identificacao?.destinoOperacao ?? 1;
  const erros: string[] = [];

  (nfe.produtos ?? []).forEach((prod, i) => {
    const rotulo = `Item ${prod.numero ?? i + 1}`;
    const cst = prod.icms?.cst;
    const csosn = prod.icms?.csosn;
    const temCST = cst !== undefined;
    const temCSOSN = csosn !== undefined;

    // Furo 1: os dois juntos nunca vale.
    if (temCST && temCSOSN) {
      erros.push(
        `${rotulo}: informe CST ou CSOSN no ICMS, nunca os dois (CST ${cst} + CSOSN ${csosn}). Confira com seu contador (N12/N12a-10, Rej. 590/591)`
      );
      return;
    }

    // Furo 2: nenhum dos dois nunca vale.
    if (!temCST && !temCSOSN) {
      if (crt === 1 || crt === 4) {
        erros.push(
          `${rotulo}: empresa ${crt === 4 ? 'MEI (CRT 4)' : 'Simples Nacional (CRT 1)'} exige CSOSN no ICMS e nao informou nenhum. Confira com seu contador (N12-20, Rej. 590)`
        );
      } else {
        erros.push(
          `${rotulo}: empresa ${crt === 2 ? 'Simples excesso de sublimite (CRT 2)' : 'Regime Normal (CRT 3)'} exige CST no ICMS e nao informou nenhum. Confira com seu contador (N12a-10, Rej. 591)`
        );
      }
      return;
    }

    // NT 2026.005 DICAS: MEI (CRT 4) nao informa o grupo IBSCBS.
    if (crt === 4 && prod.ibsCbs !== undefined) {
      erros.push(
        `${rotulo}: MEI (CRT 4) nao informa o grupo IBSCBS (nem tpRegimeIBSCBS/cAtivSN). Remova o ibsCbs do item e confira com seu contador (NT 2026.005)`
      );
    }

    // CRT 1 (Simples) e 4 (MEI) usam CSOSN; CRT 2 (excesso) e 3 (Normal) usam CST.
    // Base: N12-20 (590, "CRT igual a 1 ou 4") e N12a-10 (591, "CRT diferente de 1 ou 4").
    if ((crt === 1 || crt === 4) && temCST && !temCSOSN) {
      if (cst !== undefined && CST_MONOFASICOS_EXCECAO_590.has(cst)) return;
      const nome = crt === 4 ? 'MEI (CRT 4)' : 'Simples Nacional (CRT 1)';
      erros.push(
        `${rotulo}: empresa ${nome} deve usar CSOSN no ICMS, nao CST ${cst}. Troque por um CSOSN valido e confira com seu contador (N12-20, Rej. 590)`
      );
    }

    if ((crt === 2 || crt === 3) && temCSOSN && !temCST) {
      const nome = crt === 2 ? 'Simples excesso de sublimite (CRT 2)' : 'Regime Normal (CRT 3)';
      erros.push(
        `${rotulo}: empresa ${nome} deve usar CST no ICMS, nao CSOSN ${csosn}. Troque por um CST valido (00 a 90) e confira com seu contador (N12a-10, Rej. 591)`
      );
    }

    // NT 2024.001 v1.20 N12a-80/81 (Rej. 782): subconjunto do MEI quando idDest <> 3.
    if (crt === 4 && temCSOSN && destino !== 3) {
      const permitidos = modelo === '65' ? CSOSN_PERMITIDOS_MEI_NFCE : CSOSN_PERMITIDOS_MEI_NFE;
      if (!permitidos.has(csosn as string)) {
        const lista = [...permitidos].join(', ');
        erros.push(
          `${rotulo}: MEI (CRT 4) no modelo ${modelo} so aceita CSOSN ${lista} (voce informou ${csosn}). Confira com seu contador (NT 2024.001 N12a-80/81, Rej. 782)`
        );
      }
    }
  });

  return erros;
}

/** Traducao leiga das rejeicoes de CRT para exibir no suporte/ERP. */
export const MENSAGENS_LEIGAS_REJEICAO: Readonly<Record<string, string>> = {
  '481':
    'O CRT da nota e diferente do cadastro da SEFAZ. Ex.: voce enviou CRT 1 (Simples) mas a SEFAZ tem a empresa como NORMAL, ou vice-versa. Confira o Regime de Apuracao no cadastro (NORMAL = Lucro Presumido/Real, Simples = CRT 1/4) com seu contador e ajuste emitente.regimeTributario (Rej. 481)',
  '590':
    'Voce informou CST mas a empresa e do Simples/MEI e deveria usar CSOSN. Troque o codigo do ICMS por um CSOSN e confira com seu contador (Rej. 590)',
  '591':
    'Voce informou CSOSN mas a empresa e do Regime Normal (ou excesso de sublimite) e deveria usar CST. Troque por um CST de 00 a 90 e confira com seu contador (Rej. 591)',
  '782':
    'MEI (CRT 4) so pode usar CSOSN 102/300/400/900 na NF-e e 102/300 na NFC-e (operacao interna/interestadual). Ajuste o CSOSN do item e confira com seu contador (Rej. 782)'
};

/**
 * Enriquece o motivo da SEFAZ com explicacao leiga quando for rejeicao de CRT.
 * Uso: `mensagemLeigaRejeicao(err.cStat, err.xMotivo)` no catch de SefazRejectError.
 */
export function mensagemLeigaRejeicao(cStat: string, xMotivo: string): string {
  const leiga = MENSAGENS_LEIGAS_REJEICAO[cStat];
  return leiga ? `${xMotivo} — ${leiga}` : xMotivo;
}
