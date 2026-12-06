import { NFeError } from '@nfe/shared/errors/NFeError';
import { parseNFeXml } from '@nfe/infra/danfe/xml-parser';
import { CupomNFCeGenerator, extractInfNFeSupl } from '@nfe/infra/danfe/CupomNFCeGenerator';
import type { CupomData, CupomEspelhoOpcoes } from '@nfe/infra/danfe/CupomNFCeGenerator';

export type { CupomData };

export class GerarCupomUseCase {
  private readonly generator: CupomNFCeGenerator;

  constructor() {
    this.generator = new CupomNFCeGenerator();
  }

  /**
   * Gera PDF do cupom termico NFC-e a partir do XML autorizado ou em contingencia.
   * Requer pdfkit e qrcode instalados.
   */
  async execute(xml: string, opts?: CupomEspelhoOpcoes): Promise<Buffer> {
    if (!xml || !xml.includes('<infNFe')) {
      throw new NFeError(
        'XML invalido: esperado XML de NFC-e autorizada ou em contingencia com <infNFe>'
      );
    }

    const danfeData = parseNFeXml(xml);
    const { qrCodeUrl, urlChave } = extractInfNFeSupl(xml);

    const cupomData: CupomData = {
      ...danfeData,
      qrCodeUrl,
      urlChave
    };

    return this.generator.generate(cupomData, opts);
  }

  /**
   * Gera PDF do ESPELHO do cupom a partir de dados display (sem XML,
   * sem chave, sem QR, sem protocolo). Nunca recebe XML autorizado falso.
   */
  async executarEspelho(data: CupomData, detalhe: string): Promise<Buffer> {
    return this.generator.generate(
      { ...data, chaveAcesso: '', protocolo: '', dataAutorizacao: '', qrCodeUrl: undefined, urlChave: undefined },
      { espelho: true, detalhe },
    );
  }
}
