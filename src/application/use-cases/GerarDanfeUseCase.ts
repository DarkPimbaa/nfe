import { NFeError } from '@nfe/shared/errors/NFeError';
import { formatDate, parseNFeXml } from '@nfe/infra/danfe/xml-parser';
import type { DanfeData } from '@nfe/infra/danfe/xml-parser';
import { DanfeGenerator } from '@nfe/infra/danfe/DanfeGenerator';
import type { DanfeEspelhoOpcoes } from '@nfe/infra/danfe/DanfeGenerator';

export type { DanfeData } from '@nfe/infra/danfe/xml-parser';

export interface GerarDanfeOpcoes {
  /**
   * Protocolo guardado por quem emitiu, para XML autorizado por consulta (sem
   * `protNFe`). So e usado quando o XML nao traz o protocolo.
   */
  readonly protocoloDoRegistro?: {
    readonly numero: string;
    /** ISO com o fuso da emissao ("2026-12-15T11:14:30-03:00"). */
    readonly dataHora?: string;
  };
}

export class GerarDanfeUseCase {
  private readonly generator: DanfeGenerator;

  constructor() {
    this.generator = new DanfeGenerator();
  }

  /**
   * Gera PDF do DANFE a partir do XML autorizado.
   * Requer pdfkit instalado como dependencia.
   */
  async execute(xml: string, opts?: DanfeEspelhoOpcoes & GerarDanfeOpcoes): Promise<Buffer> {
    if (!xml || !xml.includes('<infNFe')) {
      throw new NFeError('XML invalido: deve conter elemento <infNFe>');
    }

    const data = parseNFeXml(xml);
    const registro = opts?.protocoloDoRegistro;
    const comProtocolo: DanfeData =
      data.protocolo || !registro
        ? data
        : {
            ...data,
            protocolo: registro.numero,
            dataAutorizacao: formatDate(registro.dataHora ?? '')
          };
    return this.generator.generate(comProtocolo, opts);
  }

  /**
   * Gera PDF do ESPELHO a partir de dados display (sem XML, sem chave,
   * sem protocolo). Nunca recebe XML autorizado falso.
   */
  async executarEspelho(data: DanfeData, detalhe: string): Promise<Buffer> {
    return this.generator.generate(
      { ...data, chaveAcesso: '', protocolo: '', dataAutorizacao: '' },
      { espelho: true, detalhe }
    );
  }
}
