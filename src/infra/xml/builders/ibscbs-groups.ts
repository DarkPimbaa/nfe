import { ProdutoProps } from '@nfe/domain/entities/Produto';
import {
  IBSCBSProps,
  EnteTributanteProps,
  CreditoPresumidoEnteProps,
  MonofasiaAdRemProps,
  MonofasiaAdValoremTributacaoProps,
  MonofasiaCbsAdValoremProps,
  MonofasiaDiferencaBioProps,
  MonofasiaIbsAdValoremProps,
  MonofasiaRetidoProps
} from '@nfe/domain/entities/IbsCbs';
import { tag, tagGroup, formatNumber } from '../xml-helper';

/**
 * Grupo IBSCBS do item (NT 2025.002) com os regimes especiais.
 */

/**
 * Normaliza a forma antiga (`pIBSUF`/`pIBSMun`/`pCBS`) para os entes
 * tributantes, para nao quebrar quem ja usa a API anterior.
 */
function entes(ibs: IBSCBSProps): {
  ibsUf: EnteTributanteProps;
  ibsMun: EnteTributanteProps;
  cbs: EnteTributanteProps;
} {
  return {
    ibsUf: ibs.ibsUf ?? { aliquota: ibs.pIBSUF ?? 0 },
    ibsMun: ibs.ibsMun ?? { aliquota: ibs.pIBSMun ?? 0 },
    cbs: ibs.cbs ?? { aliquota: ibs.pCBS ?? 0 }
  };
}

/**
 * Subgrupos comuns a UF, municipio e CBS: diferimento, devolucao e reducao.
 * A ordem no XSD e gDif, gDevTrib, gRed — sempre entre a aliquota e o valor.
 */
function regimesDoEnte(ente: EnteTributanteProps): string {
  const dif = ente.diferimento
    ? tagGroup(
        'gDif',
        tag('pDif', formatNumber(ente.diferimento.percentual, 4)) +
          tag('vDif', formatNumber(ente.diferimento.valor, 2))
      )
    : '';

  const devTrib =
    ente.tributoDevolvido !== undefined
      ? tagGroup('gDevTrib', tag('vDevTrib', formatNumber(ente.tributoDevolvido, 2)))
      : '';

  const red = ente.reducao
    ? tagGroup(
        'gRed',
        tag('pRedAliq', formatNumber(ente.reducao.percentualReducao, 4)) +
          tag('pAliqEfet', formatNumber(ente.reducao.aliquotaEfetiva, 4))
      )
    : '';

  return dif + devTrib + red;
}

/**
 * Valor do tributo do ente: o informado, ou base x aliquota efetiva (quando ha
 * reducao) ou base x aliquota.
 */
function valorDoEnte(ente: EnteTributanteProps, base: number): number {
  if (ente.valor !== undefined) return ente.valor;

  const aliquota = ente.reducao?.aliquotaEfetiva ?? ente.aliquota;

  return (aliquota / 100) * base;
}

/** gIBSUF, gIBSMun ou gCBS. */
function grupoEnte(
  nome: 'gIBSUF' | 'gIBSMun' | 'gCBS',
  tagAliquota: 'pIBSUF' | 'pIBSMun' | 'pCBS',
  tagValor: 'vIBSUF' | 'vIBSMun' | 'vCBS',
  ente: EnteTributanteProps,
  base: number
): string {
  return tagGroup(
    nome,
    tag(tagAliquota, formatNumber(ente.aliquota, 4)) +
      regimesDoEnte(ente) +
      tag(tagValor, formatNumber(valorDoEnte(ente, base), 2))
  );
}

/** gIBSCredPres / gCBSCredPres. */
function creditoPresumidoEnte(
  nome: 'gIBSCredPres' | 'gCBSCredPres',
  credito?: CreditoPresumidoEnteProps
): string {
  if (!credito) return '';

  // vCredPres e vCredPresCondSus sao exclusivos no XSD.
  const valor =
    credito.valorCondicaoSuspensiva !== undefined
      ? tag('vCredPresCondSus', formatNumber(credito.valorCondicaoSuspensiva, 2))
      : tag('vCredPres', formatNumber(credito.valor ?? 0, 2));

  return tagGroup(nome, tag('pCredPres', formatNumber(credito.percentual, 4)) + valor);
}

/** Tributo do grupo monofasico: define o sufixo das tags (IBS ou CBS). */
type TributoMono = 'IBS' | 'CBS';

/** gMonoRet e gpBioDiferenca: iguais em ad rem e ad valorem. */
function monoRetidoEBio(
  grupo: {
    readonly retidoAnteriormente?: MonofasiaRetidoProps;
    readonly diferencaBiocombustivel?: MonofasiaDiferencaBioProps;
  },
  t: TributoMono
): string {
  const ret = grupo.retidoAnteriormente
    ? tagGroup('gMonoRet', tag(`v${t}MonoRet`, formatNumber(grupo.retidoAnteriormente.valor, 2)))
    : '';

  const bio = grupo.diferencaBiocombustivel
    ? tagGroup(
        'gpBioDiferenca',
        tag('qBCBioComb', formatNumber(grupo.diferencaBiocombustivel.quantidade, 4)) +
          tag(`v${t}Diferenca`, formatNumber(grupo.diferencaBiocombustivel.valor, 2))
      )
    : '';

  return ret + bio;
}

/** gIBSMonoAdRem / gCBSMonoAdRem. */
function monoAdRem(grupo: MonofasiaAdRemProps, t: TributoMono): string {
  const padrao = grupo.padrao
    ? tagGroup(
        'gMonoPadrao',
        tag('qBCMono', formatNumber(grupo.padrao.quantidade, 4)) +
          tag(`adRem${t}`, formatNumber(grupo.padrao.aliquota, 4)) +
          tag(`v${t}Mono`, formatNumber(grupo.padrao.valor, 2))
      )
    : '';

  const reten = grupo.retencao
    ? tagGroup(
        'gMonoReten',
        tag('qBCMonoReten', formatNumber(grupo.retencao.quantidade, 4)) +
          tag(`adRem${t}Reten`, formatNumber(grupo.retencao.aliquota, 4)) +
          tag(`v${t}MonoReten`, formatNumber(grupo.retencao.valor, 2))
      )
    : '';

  return tagGroup(`g${t}MonoAdRem`, padrao + reten + monoRetidoEBio(grupo, t));
}

/** gMonoReten da monofasia ad valorem (mesmo formato para IBS e CBS). */
function monoRetencaoAdValorem(
  retencao: MonofasiaAdValoremTributacaoProps | undefined,
  t: TributoMono
): string {
  if (!retencao) return '';

  return tagGroup(
    'gMonoReten',
    tag('vBCMonoReten', formatNumber(retencao.baseCalculo, 2)) +
      tag('pAliqMonoReten', formatNumber(retencao.aliquota, 4)) +
      tag(`v${t}MonoReten`, formatNumber(retencao.valor, 2))
  );
}

/** gIBSMonoAdValorem: o padrao separa o IBS em UF e municipio. */
function monoIbsAdValorem(grupo: MonofasiaIbsAdValoremProps): string {
  const padrao = grupo.padrao
    ? tagGroup(
        'gMonoPadrao',
        tag('vBCMono', formatNumber(grupo.padrao.baseCalculo, 2)) +
          tag('pAliqMonoUF', formatNumber(grupo.padrao.aliquotaUf, 4)) +
          tag('vIBSMonoUF', formatNumber(grupo.padrao.valorUf, 2)) +
          tag('pAliqMonoMun', formatNumber(grupo.padrao.aliquotaMun, 4)) +
          tag('vIBSMonoMun', formatNumber(grupo.padrao.valorMun, 2)) +
          tag('vIBSMono', formatNumber(grupo.padrao.valor, 2))
      )
    : '';

  return tagGroup(
    'gIBSMonoAdValorem',
    padrao + monoRetencaoAdValorem(grupo.retencao, 'IBS') + monoRetidoEBio(grupo, 'IBS')
  );
}

/** gCBSMonoAdValorem. */
function monoCbsAdValorem(grupo: MonofasiaCbsAdValoremProps): string {
  const padrao = grupo.padrao
    ? tagGroup(
        'gMonoPadrao',
        tag('vBCMono', formatNumber(grupo.padrao.baseCalculo, 2)) +
          tag('pAliqMonoCBS', formatNumber(grupo.padrao.aliquota, 4)) +
          tag('vCBSMono', formatNumber(grupo.padrao.valor, 2))
      )
    : '';

  return tagGroup(
    'gCBSMonoAdValorem',
    padrao + monoRetencaoAdValorem(grupo.retencao, 'CBS') + monoRetidoEBio(grupo, 'CBS')
  );
}

/**
 * gIBSCBSMono — tributacao monofasica (TMonofasia do PL 010h v1.03).
 * Ordem do schema: grupo do IBS (ad rem OU ad valorem), grupo da CBS (ad rem
 * OU ad valorem) e os dois totais do item. A exclusividade entre ad rem e ad
 * valorem do mesmo tributo e validada na fronteira (Zod); aqui, se vierem os
 * dois, vale o ad rem.
 */
function monofasia(ibs: IBSCBSProps): string {
  const mono = ibs.monofasia;
  if (!mono) return '';

  let grupoIbs = '';
  if (mono.ibsAdRem) grupoIbs = monoAdRem(mono.ibsAdRem, 'IBS');
  else if (mono.ibsAdValorem) grupoIbs = monoIbsAdValorem(mono.ibsAdValorem);

  let grupoCbs = '';
  if (mono.cbsAdRem) grupoCbs = monoAdRem(mono.cbsAdRem, 'CBS');
  else if (mono.cbsAdValorem) grupoCbs = monoCbsAdValorem(mono.cbsAdValorem);

  return tagGroup(
    'gIBSCBSMono',
    grupoIbs +
      grupoCbs +
      tag('vTotIBSMonoItem', formatNumber(mono.totalIbs, 2)) +
      tag('vTotCBSMonoItem', formatNumber(mono.totalCbs, 2))
  );
}

/**
 * Grupo `IBSCBS` do item.
 */
export function buildIBSCBS(prod: ProdutoProps): string {
  const ibs = prod.ibsCbs;
  if (!ibs) return '';

  const base = ibs.baseCalculo ?? prod.valorTotal;
  const { ibsUf, ibsMun, cbs } = entes(ibs);

  // gIBSCBS, gIBSCBSMono, gTransfCred e gAjusteCompet sao alternativos.
  let principal: string;

  if (ibs.monofasia) {
    principal = monofasia(ibs);
  } else if (ibs.transferenciaCredito) {
    principal = tagGroup(
      'gTransfCred',
      tag('vIBS', formatNumber(ibs.transferenciaCredito.valorIbs, 2)) +
        tag('vCBS', formatNumber(ibs.transferenciaCredito.valorCbs, 2))
    );
  } else if (ibs.ajusteCompetencia) {
    principal = tagGroup(
      'gAjusteCompet',
      tag('competApur', ibs.ajusteCompetencia.competencia) +
        tag('vIBS', formatNumber(ibs.ajusteCompetencia.valorIbs, 2)) +
        tag('vCBS', formatNumber(ibs.ajusteCompetencia.valorCbs, 2))
    );
  } else {
    const vIbsUf = valorDoEnte(ibsUf, base);
    const vIbsMun = valorDoEnte(ibsMun, base);

    const tribRegular = ibs.tributacaoRegular
      ? tagGroup(
          'gTribRegular',
          tag('CSTReg', ibs.tributacaoRegular.cst) +
            tag('cClassTribReg', ibs.tributacaoRegular.cClassTrib) +
            tag('pAliqEfetRegIBSUF', formatNumber(ibs.tributacaoRegular.aliquotaEfetivaIbsUf, 4)) +
            tag('vTribRegIBSUF', formatNumber(ibs.tributacaoRegular.valorIbsUf, 2)) +
            tag(
              'pAliqEfetRegIBSMun',
              formatNumber(ibs.tributacaoRegular.aliquotaEfetivaIbsMun, 4)
            ) +
            tag('vTribRegIBSMun', formatNumber(ibs.tributacaoRegular.valorIbsMun, 2)) +
            tag('pAliqEfetRegCBS', formatNumber(ibs.tributacaoRegular.aliquotaEfetivaCbs, 4)) +
            tag('vTribRegCBS', formatNumber(ibs.tributacaoRegular.valorCbs, 2))
        )
      : '';

    const tribCompraGov = ibs.tributacaoCompraGov
      ? tagGroup(
          'gTribCompraGov',
          tag('pAliqIBSUF', formatNumber(ibs.tributacaoCompraGov.aliquotaIbsUf, 4)) +
            tag('vTribIBSUF', formatNumber(ibs.tributacaoCompraGov.valorIbsUf, 2)) +
            tag('pAliqIBSMun', formatNumber(ibs.tributacaoCompraGov.aliquotaIbsMun, 4)) +
            tag('vTribIBSMun', formatNumber(ibs.tributacaoCompraGov.valorIbsMun, 2)) +
            tag('pAliqCBS', formatNumber(ibs.tributacaoCompraGov.aliquotaCbs, 4)) +
            tag('vTribCBS', formatNumber(ibs.tributacaoCompraGov.valorCbs, 2))
        )
      : '';

    principal = tagGroup(
      'gIBSCBS',
      tag('vBC', formatNumber(base, 2)) +
        grupoEnte('gIBSUF', 'pIBSUF', 'vIBSUF', ibsUf, base) +
        grupoEnte('gIBSMun', 'pIBSMun', 'vIBSMun', ibsMun, base) +
        // vIBS = vIBSUF + vIBSMun como impressos (soma dos arredondados, nao da soma crua).
        tag(
          'vIBS',
          formatNumber(Number(formatNumber(vIbsUf, 2)) + Number(formatNumber(vIbsMun, 2)), 2)
        ) +
        grupoEnte('gCBS', 'pCBS', 'vCBS', cbs, base) +
        tribRegular +
        tribCompraGov
    );
  }

  const estorno = ibs.estornoCredito
    ? tagGroup(
        'gEstornoCred',
        tag('vIBSEstCred', formatNumber(ibs.estornoCredito.valorIbs, 2)) +
          tag('vCBSEstCred', formatNumber(ibs.estornoCredito.valorCbs, 2))
      )
    : '';

  // gCredPresOper e gCredPresIBSZFM sao alternativos.
  const credito = ibs.creditoPresumido
    ? tagGroup(
        'gCredPresOper',
        tag('vBCCredPres', formatNumber(ibs.creditoPresumido.baseCalculo, 2)) +
          tag('cCredPres', ibs.creditoPresumido.codigo) +
          creditoPresumidoEnte('gIBSCredPres', ibs.creditoPresumido.ibs) +
          creditoPresumidoEnte('gCBSCredPres', ibs.creditoPresumido.cbs)
      )
    : ibs.creditoPresumidoZfm
      ? tagGroup(
          'gCredPresIBSZFM',
          tag('competApur', ibs.creditoPresumidoZfm.competencia) +
            tag('tpCredPresIBSZFM', ibs.creditoPresumidoZfm.tipo) +
            tag('vCredPresIBSZFM', formatNumber(ibs.creditoPresumidoZfm.valor, 2))
        )
      : '';

  return tagGroup(
    'IBSCBS',
    tag('CST', ibs.cst) +
      tag('cClassTrib', ibs.cClassTrib) +
      tag('indDoacao', ibs.doacao ? '1' : undefined) +
      principal +
      estorno +
      credito
  );
}

/**
 * Numeros de IBS/CBS de um item, para compor o `IBSCBSTot` da nota.
 */
export type TotaisIbsCbsItem = {
  base: number;
  ibsUf: number;
  ibsMun: number;
  cbs: number;
  difUf: number;
  difMun: number;
  difCbs: number;
  devUf: number;
  devMun: number;
  devCbs: number;
  credPresIbs: number;
  credPresCondSusIbs: number;
  credPresCbs: number;
  credPresCondSusCbs: number;
  estornoIbs: number;
  estornoCbs: number;
  monoIbs: number;
  monoCbs: number;
  monoIbsReten: number;
  monoCbsReten: number;
  monoIbsRet: number;
  monoCbsRet: number;
  temMono: boolean;
  /** O grupo gIBS/gCBS do total so existe quando o item usa o gIBSCBS. */
  temTributacao: boolean;
};

export function totaisIbsCbsDoItem(prod: ProdutoProps): TotaisIbsCbsItem | null {
  const ibs = prod.ibsCbs;
  if (!ibs) return null;

  const base = ibs.baseCalculo ?? prod.valorTotal;
  const { ibsUf, ibsMun, cbs } = entes(ibs);
  const mono = ibs.monofasia;
  // Mesma precedencia do grupo do item: ad rem, senao ad valorem.
  const monoIbs = mono?.ibsAdRem ?? mono?.ibsAdValorem;
  const monoCbs = mono?.cbsAdRem ?? mono?.cbsAdValorem;
  const cred = ibs.creditoPresumido;

  // gTransfCred e gAjusteCompet nao entram nos totais de tributacao.
  const temTributacao = !mono && !ibs.transferenciaCredito && !ibs.ajusteCompetencia;

  return {
    base: temTributacao ? base : 0,
    ibsUf: temTributacao ? valorDoEnte(ibsUf, base) : 0,
    ibsMun: temTributacao ? valorDoEnte(ibsMun, base) : 0,
    cbs: temTributacao ? valorDoEnte(cbs, base) : 0,
    difUf: temTributacao ? (ibsUf.diferimento?.valor ?? 0) : 0,
    difMun: temTributacao ? (ibsMun.diferimento?.valor ?? 0) : 0,
    difCbs: temTributacao ? (cbs.diferimento?.valor ?? 0) : 0,
    devUf: temTributacao ? (ibsUf.tributoDevolvido ?? 0) : 0,
    devMun: temTributacao ? (ibsMun.tributoDevolvido ?? 0) : 0,
    devCbs: temTributacao ? (cbs.tributoDevolvido ?? 0) : 0,
    credPresIbs: cred?.ibs?.valor ?? 0,
    credPresCondSusIbs: cred?.ibs?.valorCondicaoSuspensiva ?? 0,
    credPresCbs: cred?.cbs?.valor ?? 0,
    credPresCondSusCbs: cred?.cbs?.valorCondicaoSuspensiva ?? 0,
    estornoIbs: ibs.estornoCredito?.valorIbs ?? 0,
    estornoCbs: ibs.estornoCredito?.valorCbs ?? 0,
    monoIbs: monoIbs?.padrao?.valor ?? 0,
    monoCbs: monoCbs?.padrao?.valor ?? 0,
    monoIbsReten: monoIbs?.retencao?.valor ?? 0,
    monoCbsReten: monoCbs?.retencao?.valor ?? 0,
    monoIbsRet: monoIbs?.retidoAnteriormente?.valor ?? 0,
    monoCbsRet: monoCbs?.retidoAnteriormente?.valor ?? 0,
    temMono: Boolean(mono),
    temTributacao
  };
}
