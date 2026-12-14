/**
 * VL_RED_BC do registro C190: valor nao tributado em funcao da reducao da base
 * de calculo do ICMS proprio.
 *
 * Funcao PURA: recebe os componentes de UM item, como vieram no XML, e devolve
 * o valor em centavos. A soma por CST + CFOP + aliquota e feita por quem chama,
 * item a item (o arredondamento e do item, nunca da linha agregada).
 *
 * FONTES
 * - Texto e validacao do campo: Guia Pratico EFD-ICMS/IPI v3.1.8 (31/10/2024),
 *   registro C190, campo 10 (fonte informada pelo dono). O mesmo texto e a
 *   mesma validacao (maior que zero com CST x20/x70 e COD_SIT 00/01) foram
 *   conferidos no Guia 3.2.4, p. 107-108.
 * - Formula e conferencia cruzada: decisao do dono de 14/12/2026. O Guia NAO
 *   traz formula em nenhuma das duas versoes lidas; sujeita a conferencia do
 *   consultor fiscal.
 *
 * NAO CONFIRMADO EM FONTE
 * - pRedBCST no CST 70 (aqui so entra a reducao da base propria, pRedBC);
 * - desoneracao deduzida (indDeduzDeson): vICMSDeson e motDesICMS nao entram;
 * - VL_RED_BC em CST 51 e 90 (CST 90 com pRedBC usa a mesma formula; CST 51 com
 *   pRedBC nao tem regra e e recusado);
 * - entradas sem direito a credito (usam a mesma formula das demais).
 */
export const FONTE_DA_REDUCAO_DE_BASE =
  'Guia Pratico EFD-ICMS/IPI v3.1.8 (31/10/2024), C190 campo 10; texto e validacao ' +
  'conferidos no Guia 3.2.4, p. 107-108. Formula: decisao do dono de 14/12/2026, ' +
  'nao consta do Guia e depende de conferencia do consultor fiscal';

/** Tributacoes (2 digitos) em que a reducao da base propria e obrigatoria. */
const CST_COM_REDUCAO_OBRIGATORIA = ['20', '70'];
/** Tributacao em que a reducao so existe quando o XML traz pRedBC. */
const CST_COM_REDUCAO_OPCIONAL = '90';
/** Tributacao com pRedBC possivel no XML e sem regra decidida. */
const CST_SEM_REGRA = '51';

export type ComponentesDaBase = {
  /** Tributacao da linha do C190 (2 ultimos digitos do CST_ICMS). */
  readonly cst: string;
  readonly vProdCentavos: number;
  readonly vFreteCentavos: number;
  readonly vSegCentavos: number;
  readonly vOutroCentavos: number;
  readonly vDescCentavos: number;
  /** IPI do item; so entra na base cheia quando a conferencia fecha com ele. */
  readonly vIPICentavos: number;
  /** vBC do ICMS proprio (ICMS20, ICMS70 ou ICMS90). */
  readonly vBCCentavos: number;
  /** pRedBC como veio no XML (texto decimal), ou null. */
  readonly pRedBC: string | null;
};

export type ReducaoDeBase =
  | {
      /** CST sem reducao de base (ou CST 90 sem pRedBC): o campo vai zerado. */
      readonly resultado: 'nao_se_aplica';
      readonly valorCentavos: 0;
    }
  | {
      readonly resultado: 'calculada';
      /** VL_RED_BC do item = base cheia - vBC. */
      readonly valorCentavos: number;
      readonly baseCheiaCentavos: number;
      /** true quando a conferencia so fechou com o IPI dentro da base. */
      readonly ipiNaBase: boolean;
    }
  | {
      /** Base reduzida x % de reducao nao fecha: recusar citando a nota e o item. */
      readonly resultado: 'inconsistente';
      readonly motivo: string;
    }
  | {
      /** Combinacao sem regra decidida (CST 51 com pRedBC). */
      readonly resultado: 'sem_regra';
      readonly motivo: string;
    };

type Percentual = { readonly numerador: bigint; readonly denominador: bigint };

/** Le "33.3333" como fracao exata; null quando nao e decimal ou passa de 100. */
function lerPercentual(texto: string): Percentual | null {
  const limpo = texto.trim();
  if (!/^\d+(\.\d+)?$/.test(limpo)) return null;
  const [inteiro, fracao = ''] = limpo.split('.');
  const denominador = 10n ** BigInt(fracao.length);
  const numerador = BigInt(inteiro + fracao);
  if (numerador > 100n * denominador) return null;
  return { numerador, denominador };
}

/**
 * |base cheia x (1 - pRedBC/100) - vBC| <= R$ 0,01, em aritmetica inteira:
 * tudo multiplicado por 100 x denominador para nao arredondar nada.
 */
function fecha(baseCheiaCentavos: number, vBCCentavos: number, p: Percentual): boolean {
  const escala = 100n * p.denominador;
  const esperado = BigInt(baseCheiaCentavos) * (escala - p.numerador);
  const informado = BigInt(vBCCentavos) * escala;
  const diferenca = esperado > informado ? esperado - informado : informado - esperado;
  return diferenca <= escala;
}

function percentualZero(p: Percentual | null): boolean {
  return p !== null && p.numerador === 0n;
}

export function calcularReducaoDeBase(item: ComponentesDaBase): ReducaoDeBase {
  const semPercentual = item.pRedBC === null || item.pRedBC.trim() === '';
  const percentual = semPercentual ? null : lerPercentual(item.pRedBC ?? '');

  if (item.cst === CST_SEM_REGRA) {
    if (semPercentual || percentualZero(percentual)) {
      return { resultado: 'nao_se_aplica', valorCentavos: 0 };
    }
    return {
      resultado: 'sem_regra',
      motivo: `CST 51 com pRedBC ${item.pRedBC}: o VL_RED_BC do diferimento nao tem regra decidida`
    };
  }

  const obrigatoria = CST_COM_REDUCAO_OBRIGATORIA.includes(item.cst);
  if (!obrigatoria && item.cst !== CST_COM_REDUCAO_OPCIONAL) {
    return { resultado: 'nao_se_aplica', valorCentavos: 0 };
  }
  if (!obrigatoria && (semPercentual || percentualZero(percentual))) {
    return { resultado: 'nao_se_aplica', valorCentavos: 0 };
  }
  if (semPercentual) {
    return { resultado: 'inconsistente', motivo: `CST ${item.cst} sem pRedBC no XML` };
  }
  if (percentual === null) {
    return {
      resultado: 'inconsistente',
      motivo: `pRedBC "${item.pRedBC}" nao e um percentual entre 0 e 100`
    };
  }

  const semIpi =
    item.vProdCentavos +
    item.vFreteCentavos +
    item.vSegCentavos +
    item.vOutroCentavos -
    item.vDescCentavos;
  const comIpi = semIpi + item.vIPICentavos;

  let baseCheia: number | null = null;
  let ipiNaBase = false;
  if (fecha(semIpi, item.vBCCentavos, percentual)) {
    baseCheia = semIpi;
  } else if (item.vIPICentavos > 0 && fecha(comIpi, item.vBCCentavos, percentual)) {
    baseCheia = comIpi;
    ipiNaBase = true;
  }

  if (baseCheia === null) {
    return {
      resultado: 'inconsistente',
      motivo:
        `base cheia de ${semIpi} centavos` +
        (item.vIPICentavos > 0 ? ` (ou ${comIpi} com o IPI)` : '') +
        ` com pRedBC ${item.pRedBC} nao resulta no vBC de ${item.vBCCentavos} centavos`
    };
  }
  const valor = baseCheia - item.vBCCentavos;
  if (valor < 0) {
    return {
      resultado: 'inconsistente',
      motivo: `vBC de ${item.vBCCentavos} centavos maior que a base cheia de ${baseCheia} centavos`
    };
  }
  return { resultado: 'calculada', valorCentavos: valor, baseCheiaCentavos: baseCheia, ipiNaBase };
}
