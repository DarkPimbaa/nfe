import {
  AjusteDaUf,
  LinhaComVigencia,
  MeioDePagamentoEletronico,
  ObrigacaoDaUf,
  TabelasFiscais,
  TipoDeObrigacao,
  UnidadeDeMedida,
  UsoDoAjuste,
  VencimentoDaObrigacao,
  VersaoDoLeiaute
} from '@sped/contracts/TabelasFiscais';
import { AJUSTES_DE_AL } from './ajustes-al';
import { MEIOS_DE_PAGAMENTO_ELETRONICOS } from './meios-de-pagamento';
import { OBRIGACOES_DE_AL, VENCIMENTOS_DE_AL } from './obrigacoes-al';
import { UNIDADES_DE_MEDIDA } from './unidades';
import { VERSOES_DO_LEIAUTE } from './versoes-leiaute';

export type DadosDasTabelas = {
  readonly versoes: readonly VersaoDoLeiaute[];
  readonly ajustes: readonly AjusteDaUf[];
  readonly obrigacoes: readonly ObrigacaoDaUf[];
  readonly vencimentos: readonly VencimentoDaObrigacao[];
  readonly unidades: readonly UnidadeDeMedida[];
  readonly meiosDePagamento: readonly MeioDePagamentoEletronico[];
};

export const DADOS_PADRAO_DAS_TABELAS: DadosDasTabelas = {
  versoes: VERSOES_DO_LEIAUTE,
  ajustes: AJUSTES_DE_AL,
  obrigacoes: OBRIGACOES_DE_AL,
  vencimentos: VENCIMENTOS_DE_AL,
  unidades: UNIDADES_DE_MEDIDA,
  meiosDePagamento: MEIOS_DE_PAGAMENTO_ELETRONICOS
};

function vigente(linha: LinhaComVigencia, data: string): boolean {
  if (data < linha.vigenciaInicio) return false;
  return linha.vigenciaFim === null || data <= linha.vigenciaFim;
}

/**
 * Tabelas em memoria. Sem argumento, usa as tabelas da lib; com argumento,
 * troca ou completa alguma delas (ex.: obrigacoes do E116 ja confirmadas pelo
 * contador), mantendo a exigencia de vigencia e fonte em cada linha.
 */
export class TabelasFiscaisPadrao implements TabelasFiscais {
  private readonly dados: DadosDasTabelas;

  constructor(dados: Partial<DadosDasTabelas> = {}) {
    this.dados = { ...DADOS_PADRAO_DAS_TABELAS, ...dados };
  }

  versaoDoLeiaute(dataFinal: string): VersaoDoLeiaute | null {
    return this.dados.versoes.find((v) => vigente(v, dataFinal)) ?? null;
  }

  ufSuportada(uf: string): boolean {
    return (
      this.dados.ajustes.some((a) => a.uf === uf) && this.dados.obrigacoes.some((o) => o.uf === uf)
    );
  }

  ajusteDaUf(uf: string, uso: UsoDoAjuste, data: string): AjusteDaUf | null {
    return this.dados.ajustes.find((a) => a.uf === uf && a.uso === uso && vigente(a, data)) ?? null;
  }

  obrigacaoDaUf(uf: string, obrigacao: TipoDeObrigacao, data: string): ObrigacaoDaUf | null {
    return (
      this.dados.obrigacoes.find(
        (o) => o.uf === uf && o.obrigacao === obrigacao && vigente(o, data)
      ) ?? null
    );
  }

  meioDePagamentoEletronico(tPag: string, data: string): MeioDePagamentoEletronico | null {
    return this.dados.meiosDePagamento.find((m) => m.tPag === tPag && vigente(m, data)) ?? null;
  }

  vencimentoDaObrigacao(
    uf: string,
    obrigacao: TipoDeObrigacao,
    mesDeReferencia: string
  ): VencimentoDaObrigacao | null {
    return (
      this.dados.vencimentos.find(
        (v) => v.uf === uf && v.obrigacao === obrigacao && v.mesDeReferencia === mesDeReferencia
      ) ?? null
    );
  }

  unidadeDeMedida(codigo: string, data: string): UnidadeDeMedida | null {
    return this.dados.unidades.find((u) => u.codigo === codigo && vigente(u, data)) ?? null;
  }
}
