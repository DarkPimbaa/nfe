import { GerarEfdIcmsIpiUseCase } from '@sped/application/GerarEfdIcmsIpiUseCase';
import { LeitorNotaFiscal } from '@sped/contracts/LeitorNotaFiscal';
import { TabelasFiscais } from '@sped/contracts/TabelasFiscais';
import { EntradaEfdProps } from '@sped/domain/entrada';
import { ResultadoEfd } from '@sped/domain/resultado';
import { TabelasFiscaisPadrao } from '@sped/infra/tabelas/TabelasFiscaisPadrao';
import { LeitorNFeXml } from '@sped/infra/xml/LeitorNFeXml';

export type OpcoesDoGerador = {
  /** Troca o leitor de XML (padrao: leitor proprio da lib). */
  readonly leitor?: LeitorNotaFiscal;
  /** Troca ou completa as tabelas fiscais (padrao: tabelas da lib). */
  readonly tabelas?: TabelasFiscais;
};

/**
 * Fachada: liga o leitor de XML e as tabelas da lib ao use case.
 *
 * Devolve `arquivo: null` e a lista de `bloqueantes` quando nao da para gerar;
 * nunca devolve arquivo "marcado" com pendencia.
 */
export function gerarEfdIcmsIpi(
  entrada: EntradaEfdProps,
  opcoes: OpcoesDoGerador = {}
): ResultadoEfd {
  const useCase = new GerarEfdIcmsIpiUseCase(
    opcoes.leitor ?? new LeitorNFeXml(),
    opcoes.tabelas ?? new TabelasFiscaisPadrao()
  );
  return useCase.execute(entrada);
}
