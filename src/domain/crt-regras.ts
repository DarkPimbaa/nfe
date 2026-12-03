import type { NFeProps } from './entities/NFe';

/**
 * CRT x familia de codigos do ICMS + regra IBS/CBS do MEI.
 *
 * Fontes (nao herdar silenciosamente):
 * - MOC 7.00 Anexo I + Convenio SINIEF s/n 1970 Anexo III: CRT 1/2/3/4 e
 *   familia do item (CST = regime normal, CSOSN = Simples Nacional).
 * - NT 2024.001 v1.20 (CRT 4 - MEI): CRT 4 usa CSOSN, com subconjunto
 *   restrito — NF-e 55 aceita 102/300/400/900, NFC-e 65 aceita 102/300
 *   quando idDest <> 3 (Rej. 782).
 * - Rej. 590 (N12): CST informado para CRT 1/4 — deve ser CSOSN.
 * - Rej. 591 (N12a-10): CSOSN informado para CRT 2/3 — deve ser CST.
 * - Rej. 481 (MOC 7.0, facultativa): CRT da nota diverge do cadastro da
 *   SEFAZ (ex.: CRT 1 numa empresa NORMAL). So a SEFAZ sabe — aqui so
 *   traduzimos para linguagem leiga, nao validamos local.
 * - IBS/CBS no CRT 4: mesma tabela oficial do Simples — IT 2025.002 v1.71
 *   (173 codigos, 18 CSTs, Ato Tecnico Conjunto n. 10/2026), NT 2025.002 RTC
 *   e NT 2026.005 v1.01 (Simples Nacional) + Ato Conjunto RFB/CGIBS n. 4/2026:
 *   obrigatoriedade do grupo IBSCBS para CRT 1/2/4 a partir de 04/01/2027.
 *   Nao e heranca implicita: esta regra declara explicitamente que o MEI
 *   segue a mesma tabela e o mesmo calendario do Simples.
 */

/** CSOSN permitidos ao MEI (CRT 4) com idDest <> 3 — NT 2024.001 v1.20, Rej. 782. */
export const CSOSN_PERMITIDOS_MEI_NFE: ReadonlySet<string> = new Set([
  '102',
  '300',
  '400',
  '900'
]);

export const CSOSN_PERMITIDOS_MEI_NFCE: ReadonlySet<string> = new Set(['102', '300']);

/**
 * Regra IBS/CBS do CRT 4 declarada (nao herdar do Simples em silencio).
 */
export const REGRA_IBS_CBS_CRT4 = {
  fonte: [
    'IT 2025.002 v1.71 (tabela cClassTrib, Ato Tecnico Conjunto n. 10/2026)',
    'NT 2025.002 RTC (grupo IBSCBS)',
    'NT 2026.005 v1.01 (Simples Nacional RTC)',
    'Ato Conjunto RFB/CGIBS n. 4/2026 (obrigatoriedade CRT 1/2/4 desde 04/01/2027)'
  ],
  tabela: 'mesma do Simples Nacional (18 CSTs, 173 codigos)',
  obrigatoriedade: '04/01/2027 para CRT 1/2/4; CRT 3 desde 2026',
  observacao:
    'MEI segue a mesma tabela cClassTrib do Simples. A validacao de CST x cClassTrib x modelo continua em errosCClassTrib; aqui so declaramos a fonte.'
} as const;

/**
 * N12/N12a (Rej. 590/591) + NT 2024.001 (Rej. 782): CRT x CST/CSOSN por item.
 * Mensagens em linguagem leiga, com codigo de rejeicao para o suporte.
 */
export function errosCRT(nfe: NFeProps): string[] {
  const crt = nfe.emitente?.regimeTributario;
  if (crt === undefined) return [];
  const modelo = nfe.identificacao?.modelo ?? '55';
  const destino = nfe.identificacao?.destinoOperacao ?? 1;
  const erros: string[] = [];

  (nfe.produtos ?? []).forEach((prod, i) => {
    const rotulo = `Item ${prod.numero ?? i + 1}`;
    const temCST = prod.icms?.cst !== undefined;
    const temCSOSN = prod.icms?.csosn !== undefined;

    // CRT 1 (Simples) e 4 (MEI) usam CSOSN; CRT 2 (excesso) e 3 (Normal) usam CST.
    if ((crt === 1 || crt === 4) && temCST && !temCSOSN) {
      const nome = crt === 4 ? 'MEI (CRT 4)' : 'Simples Nacional (CRT 1)';
      erros.push(
        `${rotulo}: empresa ${nome} deve usar CSOSN no ICMS, nao CST ${prod.icms?.cst}. Troque por um CSOSN valido e confira com seu contador (N12, Rej. 590)`
      );
    }

    if ((crt === 2 || crt === 3) && temCSOSN && !temCST) {
      const nome = crt === 2 ? 'Simples excesso de sublimite (CRT 2)' : 'Regime Normal (CRT 3)';
      erros.push(
        `${rotulo}: empresa ${nome} deve usar CST no ICMS, nao CSOSN ${prod.icms?.csosn}. Troque por um CST valido (00 a 90) e confira com seu contador (N12a-10, Rej. 591)`
      );
    }

    // NT 2024.001 v1.20 (Rej. 782): subconjunto do MEI quando idDest <> 3.
    if (crt === 4 && temCSOSN && destino !== 3) {
      const csosn = prod.icms?.csosn as string;
      const permitidos = modelo === '65' ? CSOSN_PERMITIDOS_MEI_NFCE : CSOSN_PERMITIDOS_MEI_NFE;
      if (!permitidos.has(csosn)) {
        const lista = [...permitidos].join(', ');
        erros.push(
          `${rotulo}: MEI (CRT 4) no modelo ${modelo} so aceita CSOSN ${lista} (voce informou ${csosn}). Confira com seu contador (NT 2024.001, Rej. 782)`
        );
      }
    }
  });

  return erros;
}

/** Traducao leiga das rejeicoes de CRT para exibir no suporte/ERP. */
export const MENSAGENS_LEIGAS_REJEICAO: Readonly<Record<string, string>> = {
  '481':
    'O CRT da nota e diferente do cadastro da SEFAZ. Ex.: voce enviou CRT 1 (Simples) mas a SEFAZ tem a empresa como NORMAL, ou vice-versa. Confira o Regime de Apuracao no cadastro (NORMAL = Lucro Presumido/Real, SIMPLes = CRT 1/4) com seu contador e ajuste emitente.regimeTributario (Rej. 481)',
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
