import { LinhaAnalitica } from './tipos';

/** Agrupa valores por CST + CFOP + aliquota (chave unica do C190). */
export class Analitico {
  private readonly linhas = new Map<string, LinhaAnalitica>();

  linha(cst: string, cfop: string, aliquota: string): LinhaAnalitica {
    const chave = `${cst}|${cfop}|${aliquota}`;
    let linha = this.linhas.get(chave);
    if (!linha) {
      linha = {
        cst,
        cfop,
        aliquota,
        valorOperacaoCentavos: 0,
        baseCentavos: 0,
        icmsCentavos: 0,
        baseSTCentavos: 0,
        icmsSTCentavos: 0,
        reducaoCentavos: 0,
        ipiCentavos: 0,
        fcpCentavos: 0,
        fcpSTCentavos: 0,
        fcpRetidoCentavos: 0
      };
      this.linhas.set(chave, linha);
    }
    return linha;
  }

  /** Linhas ordenadas por CST, CFOP e aliquota (ordem estavel no arquivo). */
  ordenadas(): LinhaAnalitica[] {
    return [...this.linhas.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, linha]) => linha);
  }
}
