import { DanfeData, DanfeProduto } from './xml-parser';
import { encodeCode128C, getBarcodeWidth } from './barcode128';
import { NFeError } from '@nfe/shared/errors/NFeError';

interface PdfDoc {
  on(event: string, handler: (...args: unknown[]) => void): PdfDoc;
  end(): void;
  addPage(): PdfDoc;
  fontSize(size: number): PdfDoc;
  font(name: string): PdfDoc;
  fillColor(color: string): PdfDoc;
  lineWidth(width: number): PdfDoc;
  text(text: string, x: number, y: number, options?: Record<string, unknown>): PdfDoc;
  widthOfString(text: string): number;
  heightOfString(text: string, options?: Record<string, unknown>): number;
  rect(x: number, y: number, w: number, h: number): PdfDoc;
  stroke(color: string): PdfDoc;
  fill(color: string): PdfDoc;
  moveTo(x: number, y: number): PdfDoc;
  lineTo(x: number, y: number): PdfDoc;
  dash(length: number, options?: Record<string, unknown>): PdfDoc;
  undash(): PdfDoc;
  save(): PdfDoc;
  restore(): PdfDoc;
  rotate(angle: number, options?: Record<string, unknown>): PdfDoc;
  switchToPage(n: number): PdfDoc;
  bufferedPageRange(): { start: number; count: number };
}

const M = 28;
const W = 595.28 - M * 2;
const PH = 841.89;
const FUNDO = PH - M;
const F = 7;
const FS = 6;
const FR = 5;
const FL = 14;
const P = 3;
const RH = 20;
const LC = '#666666';
const PRETO = '#000000';
const N = 'Helvetica';
const B = 'Helvetica-Bold';

/** NT 2026.010, 4.2: o campo leva o codigo e o nome do regime. */
const REGIME: Record<string, string> = {
  '1': '1 - SIMPLES NACIONAL',
  '2': '2 - SIMPLES NACIONAL, EXCESSO DE SUBLIMITE',
  '3': '3 - REGIME NORMAL',
  '4': '4 - MEI'
};

const FRETE: Record<string, string> = {
  '0': '0 - Remetente (CIF)',
  '1': '1 - Destinatário (FOB)',
  '2': '2 - Terceiros',
  '3': '3 - Próprio, remetente',
  '4': '4 - Próprio, destinatário',
  '9': '9 - Sem frete'
};

async function loadPdfKit(): Promise<new (options: Record<string, unknown>) => PdfDoc> {
  try {
    const mod = await import('pdfkit');
    return mod.default ?? mod;
  } catch {
    throw new NFeError('pdfkit nao esta instalado. Instale com: npm install pdfkit');
  }
}

export interface DanfeEspelhoOpcoes {
  /** Pré-visualização sem valor fiscal: tarja + sem chave/protocolo/QR/canhoto. */
  espelho?: boolean;
  /** Linha do rodapé do espelho (ex.: "pendência 12 · gerado em …"). */
  detalhe?: string;
}

/** Campo de um quadro: `largura` em fração da folha. */
type Campo = {
  readonly rotulo: string;
  readonly valor?: string;
  readonly largura: number;
  readonly direita?: boolean;
  readonly negrito?: boolean;
};

/** Linha "rótulo … valor" das colunas de tributos do item. */
type LinhaTributo = readonly [rotulo: string, valor: string];

const COLUNAS = [
  { titulo: 'DESCRIÇÃO DO PRODUTO / SERVIÇO', w: 160 },
  { titulo: 'CST / CFOP', w: 48 },
  { titulo: 'QTD / UN', w: 40 },
  { titulo: 'VLR UNIT', w: 44 },
  { titulo: 'VLR TOTAL', w: 48 },
  { titulo: 'BASES DE CÁLCULO', w: 70 },
  { titulo: 'ALÍQUOTAS', w: 60 },
  { titulo: 'VALOR DOS TRIBUTOS', w: 69.28 }
] as const;

/**
 * DANFE da NF-e modelo 55, retrato, no leiaute da NT 2026.010.
 *
 * Só imprime o que está no XML: campo condicional ausente (ou zerado) não
 * aparece. O "tipo de regime de apuração do IBS e da CBS" é área reservada, sem
 * conteúdo, até a NT que definir a tag. QR Code no 55 (NT, 4.5) não é impresso.
 */
export class DanfeGenerator {
  private espelho = false;
  private detalheEspelho = '';

  async generate(data: DanfeData, opts?: DanfeEspelhoOpcoes): Promise<Buffer> {
    const PDFDocument = await loadPdfKit();
    this.espelho = opts?.espelho === true;
    this.detalheEspelho = opts?.detalhe ?? '';
    return new Promise((resolve, reject) => {
      // Margem de baixo zero: a quebra de página é só a nossa (o pdfkit criaria
      // folha em branco ao escrever no rodapé).
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: M, left: M, right: M, bottom: 0 },
        bufferPages: true
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: unknown) => chunks.push(chunk as Buffer));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      try {
        this.renderizar(doc, data);
        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  private renderizar(doc: PdfDoc, d: DanfeData): void {
    const topoFolha1 = this.espelho ? this.faixaEspelho(doc, M) : this.canhoto(doc, d, M);
    let y = this.identificacao(doc, d, topoFolha1);
    y = this.destinatario(doc, d, y);
    y = this.cobranca(doc, d, y);
    y = this.pagamento(doc, d, y);
    y = this.totais(doc, d, y);
    y = this.transportador(doc, d, y);
    y = this.produtos(doc, d, y);
    this.dadosAdicionais(doc, d, y);
    this.acabamento(doc, topoFolha1);
  }

  /** Folha nova: repete a identificação da nota (chave, número, protocolo). */
  private novaFolha(doc: PdfDoc, d: DanfeData): number {
    doc.addPage();
    return this.identificacao(doc, d, M) + 2;
  }

  /** O quadro de altura `h` cabe na folha? Se não, vai inteiro para a próxima. */
  private comEspaco(doc: PdfDoc, d: DanfeData, y: number, h: number): number {
    return y + h > FUNDO ? this.novaFolha(doc, d) : y;
  }

  /** Número da folha e marcas de "sem valor fiscal", com o total já conhecido. */
  private acabamento(doc: PdfDoc, topoFolha1: number): void {
    const { start, count } = doc.bufferedPageRange();
    const c1 = W * 0.35;
    const c2 = W * 0.25;
    for (let i = 0; i < count; i++) {
      doc.switchToPage(start + i);
      doc.fontSize(F).font(B).fillColor(PRETO);
      doc.text(`FOLHA ${i + 1}/${count}`, M + c1, (i === 0 ? topoFolha1 : M) + 78, {
        width: c2,
        align: 'center'
      });
      if (this.espelho) {
        doc.fontSize(FS).font(N).fillColor(PRETO);
        doc.text(`ESPELHO — SEM VALOR FISCAL · ${this.detalheEspelho}`, M, FUNDO + 6, {
          width: W,
          align: 'center'
        });
      }
    }
  }

  /**
   * Marca d'água da folha corrente. Sai antes do conteúdo para ficar por baixo
   * e não atrapalhar a leitura.
   */
  private marca(doc: PdfDoc, d: DanfeData): void {
    const homologacao = d.ambiente === '2';
    if (!this.espelho && !homologacao) return;
    const texto = this.espelho ? 'ESPELHO — SEM VALOR FISCAL' : 'HOMOLOGAÇÃO — SEM VALOR FISCAL';
    doc.save();
    doc.rotate(-45, { origin: [297.64, 420.94] });
    doc.fontSize(40).font(B).fillColor('#DDDDDD');
    doc.text(texto, -100, 400, { width: 800, align: 'center', lineBreak: false });
    doc.restore();
    doc.fillColor(PRETO);
  }

  // === FAIXA DO ESPELHO (substitui o canhoto, vedado) ===
  private faixaEspelho(doc: PdfDoc, y: number): number {
    const h = 44;
    this.box(doc, M, y, W, h);
    doc.fontSize(FL).font(B);
    doc.text('ESPELHO — SEM VALOR FISCAL', M, y + 4, { width: W, align: 'center' });
    doc.fontSize(FS).font(N);
    doc.text(
      'Pré-visualização do rascunho — não autoriza circulação de mercadoria, não comprova operação, não substitui DANFE/cupom.',
      M + P,
      y + 24,
      { width: W - P * 2, align: 'center' }
    );
    return y + h + 4;
  }

  // === CANHOTO ===
  private canhoto(doc: PdfDoc, d: DanfeData, y: number): number {
    const wt = W * 0.82;
    const h = 28;
    this.box(doc, M, y, wt, h);
    doc.fontSize(FS).font(N).fillColor(PRETO);
    doc.text(
      `RECEBEMOS DE ${d.emitente.nome} OS PRODUTOS/SERVIÇOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA AO LADO. ` +
        `EMISSÃO: ${d.dataEmissao.split(' ')[0]}  VALOR TOTAL: R$ ${this.num(d.totais.valorNfe)}  DESTINATÁRIO: ${d.destinatario.nome}`,
      M + P,
      y + P,
      { width: wt - P * 2, height: h - P * 2, ellipsis: true }
    );
    const rh = 20;
    this.campos(doc, y + h, rh, [
      { rotulo: 'DATA DE RECEBIMENTO', largura: 0.25 },
      { rotulo: 'IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR', largura: 0.57 }
    ]);

    const x2 = M + wt;
    this.box(doc, x2, y, W * 0.18, h + rh);
    doc.fontSize(10).font(B);
    doc.text('NF-e', x2, y + 6, { width: W * 0.18, align: 'center' });
    doc.fontSize(F);
    doc.text(`Nº ${this.numero(d)}`, x2, y + 22, { width: W * 0.18, align: 'center' });
    doc.text(`SÉRIE ${d.serie.padStart(3, '0')}`, x2, y + 33, { width: W * 0.18, align: 'center' });

    y += h + rh;
    doc.dash(4, { space: 2 }).lineWidth(0.5);
    doc
      .moveTo(M, y + 4)
      .lineTo(M + W, y + 4)
      .stroke(PRETO);
    doc.undash();
    return y + 8;
  }

  // === IDENTIFICACAO DA NOTA (repetida em todas as folhas) ===
  private identificacao(doc: PdfDoc, d: DanfeData, y: number): number {
    this.marca(doc, d);
    const h = 90;
    const c1 = W * 0.35;
    const c2 = W * 0.25;
    const c3 = W * 0.4;

    // Emitente
    this.box(doc, M, y, c1, h);
    const e = d.emitente;
    const larg = { width: c1 - P * 2, align: 'center' };
    doc.fontSize(9).font(B).fillColor(PRETO);
    const alturaNome = Math.min(doc.heightOfString(e.nome, larg), 33);
    doc.text(e.nome, M + P, y + 8, { ...larg, height: alturaNome, ellipsis: true });
    doc.fontSize(F).font(N);
    doc.text(
      [
        e.fantasia && e.fantasia !== e.nome ? e.fantasia : '',
        this.endereco(e),
        e.bairro,
        `${e.cidade}/${e.uf} - CEP ${this.cep(e.cep)}`,
        e.fone ? `Fone: ${this.fone(e.fone)}` : ''
      ]
        .filter(Boolean)
        .join('\n'),
      M + P,
      y + 11 + alturaNome,
      { ...larg, height: h - 14 - alturaNome, ellipsis: true }
    );

    // DANFE (espelho: título e qualificante trocados)
    const x2 = M + c1;
    const meio = { width: c2, align: 'center' };
    this.box(doc, x2, y, c2, h);
    doc.fontSize(FL).font(B);
    doc.text(this.espelho ? 'ESPELHO' : 'DANFE', x2, y + 5, meio);
    doc.fontSize(FS).font(N);
    doc.text(
      this.espelho
        ? 'Sem valor fiscal\nPré-visualização'
        : 'DOCUMENTO AUXILIAR DA\nNOTA FISCAL ELETRÔNICA',
      x2,
      y + 21,
      meio
    );
    doc.fontSize(F);
    doc.text('0 - ENTRADA', x2 + 22, y + 38, { lineBreak: false });
    doc.text('1 - SAÍDA', x2 + 22, y + 47, { lineBreak: false });
    doc.rect(x2 + c2 - 40, y + 38, 16, 15).stroke(PRETO);
    doc.fontSize(10).font(B);
    doc.text(d.tipoOperacao === 'ENTRADA' ? '0' : '1', x2 + c2 - 40, y + 42, {
      width: 16,
      align: 'center'
    });
    doc.fontSize(F);
    doc.text(this.espelho ? 'Nº — (não reservado)' : `Nº ${this.numero(d)}`, x2, y + 60, meio);
    doc.text(`SÉRIE ${d.serie.padStart(3, '0')}`, x2, y + 69, meio);
    // "FOLHA X/Y" entra no acabamento, quando o total é conhecido.

    // Chave (espelho: suprimida, nunca chave falsa)
    const x3 = x2 + c2;
    this.box(doc, x3, y, c3, h);
    if (!this.espelho) this.codigoDeBarras(doc, d.chaveAcesso, x3 + 8, y + 6, c3 - 16, 30);
    this.rotulo(doc, 'CHAVE DE ACESSO', x3 + P, y + 42);
    doc.fontSize(F).font(B).fillColor(PRETO);
    doc.text(
      this.espelho ? '— (não reservada)' : d.chaveAcesso.replace(/(\d{4})/g, '$1 ').trim(),
      x3 + P,
      y + 51,
      { width: c3 - P * 2, align: 'center' }
    );
    doc.fontSize(FS).font(N);
    doc.text(
      'Consulte a autenticidade no portal nacional da NF-e\nwww.nfe.fazenda.gov.br/portal ou no site da SEFAZ autorizadora',
      x3 + P,
      y + 66,
      { width: c3 - P * 2, align: 'center' }
    );
    y += h;

    const protocolo = [d.protocolo, d.dataAutorizacao].filter(Boolean).join(' - ');
    this.campos(doc, y, RH, [
      { rotulo: 'NATUREZA DA OPERAÇÃO', valor: d.naturezaOperacao, largura: 0.6, negrito: true },
      {
        rotulo: 'PROTOCOLO DE AUTORIZAÇÃO DE USO',
        valor: this.espelho ? '— (sem protocolo)' : protocolo,
        largura: 0.4,
        negrito: true
      }
    ]);
    y += RH;
    this.campos(doc, y, RH, [
      { rotulo: 'INSCRIÇÃO ESTADUAL', valor: e.ie, largura: 0.34 },
      { rotulo: 'INSCRIÇÃO ESTADUAL DO SUBSTITUTO TRIBUTÁRIO', valor: e.ieSt, largura: 0.33 },
      { rotulo: 'CNPJ / CPF', valor: this.doc(e.cnpj), largura: 0.33 }
    ]);
    y += RH;
    this.campos(doc, y, RH, [
      {
        rotulo: 'CÓDIGO DO REGIME TRIBUTÁRIO',
        valor: e.crt ? (REGIME[e.crt] ?? e.crt) : undefined,
        largura: 0.5
      },
      { rotulo: 'TIPO DE REGIME DE APURAÇÃO DO IBS E DA CBS', largura: 0.5 }
    ]);
    return y + RH;
  }

  // === DESTINATARIO ===
  private destinatario(doc: PdfDoc, d: DanfeData, y: number): number {
    const r = d.destinatario;
    const [diaSaida, horaSaida] = (d.dataSaida ?? '').split(' ');
    y = this.titulo(doc, 'DESTINATÁRIO / REMETENTE', y + 2);
    this.campos(doc, y, RH, [
      { rotulo: 'NOME / RAZÃO SOCIAL', valor: r.nome, largura: 0.55 },
      { rotulo: 'CNPJ / CPF', valor: this.doc(r.cnpjCpf), largura: 0.25 },
      {
        rotulo: 'DATA DE EMISSÃO',
        valor: this.espelho ? '— (previsão)' : d.dataEmissao.split(' ')[0],
        largura: 0.2
      }
    ]);
    y += RH;
    this.campos(doc, y, RH, [
      { rotulo: 'ENDEREÇO', valor: this.endereco(r), largura: 0.45 },
      { rotulo: 'BAIRRO / DISTRITO', valor: r.bairro, largura: 0.22 },
      { rotulo: 'CEP', valor: this.cep(r.cep), largura: 0.13 },
      { rotulo: 'DATA DE ENTRADA / SAÍDA', valor: diaSaida, largura: 0.2 }
    ]);
    y += RH;
    this.campos(doc, y, RH, [
      { rotulo: 'MUNICÍPIO', valor: r.cidade, largura: 0.35 },
      { rotulo: 'UF', valor: r.uf, largura: 0.06 },
      { rotulo: 'FONE / FAX', valor: r.fone ? this.fone(r.fone) : undefined, largura: 0.19 },
      { rotulo: 'INSCRIÇÃO ESTADUAL', valor: r.ie, largura: 0.2 },
      { rotulo: 'HORA DE SAÍDA', valor: horaSaida, largura: 0.2 }
    ]);
    return y + RH;
  }

  // === FATURA / DUPLICATAS ===
  private cobranca(doc: PdfDoc, d: DanfeData, y: number): number {
    const dups = d.duplicatas ?? [];
    if (!d.fatura && dups.length === 0) return y;
    y = this.titulo(doc, 'FATURA / DUPLICATAS', y + 2);
    if (d.fatura) {
      this.campos(doc, y, RH, [
        { rotulo: 'FATURA', valor: d.fatura.numero, largura: 0.25 },
        { rotulo: 'VALOR ORIGINAL', valor: this.num(d.fatura.valorOriginal), largura: 0.25 },
        { rotulo: 'DESCONTO', valor: this.num(d.fatura.valorDesconto), largura: 0.25 },
        { rotulo: 'VALOR LÍQUIDO', valor: this.num(d.fatura.valorLiquido), largura: 0.25 }
      ]);
      y += RH;
    }
    return this.grade(
      doc,
      d,
      y,
      dups.map((x) => `${x.numero}   venc. ${x.vencimento}   R$ ${this.num(x.valor)}`),
      3
    );
  }

  // === PAGAMENTO (fora do modelo da NT; mantido porque está no XML) ===
  private pagamento(doc: PdfDoc, d: DanfeData, y: number): number {
    if (d.pagamentos.length === 0) return y;
    y = this.titulo(doc, 'PAGAMENTO', this.comEspaco(doc, d, y, 22) + 2);
    return this.grade(
      doc,
      d,
      y,
      d.pagamentos.map((x) => `${x.forma}   R$ ${this.num(x.valor)}`),
      4
    );
  }

  // === TOTAIS (tres quadros da NT 2026.010) ===
  private totais(doc: PdfDoc, d: DanfeData, y: number): number {
    const t = d.totais;
    y = this.comEspaco(doc, d, y, 11 + RH);
    y = this.titulo(doc, 'TOTAL DOS PRODUTOS E TOTAL DA NOTA', y + 2);
    y = this.valores(doc, y, [
      ['VALOR TOTAL DOS PRODUTOS', t.valorProdutos],
      ['VALOR DO FRETE', t.valorFrete],
      ['VALOR DO SEGURO', t.valorSeguro],
      ['DESCONTO', t.desconto],
      ['OUTRAS DESPESAS', t.outrasDespesas],
      ['VALOR TOTAL DA NOTA', t.valorNfe]
    ]);

    y = this.comEspaco(doc, d, y, 11 + RH * 3);
    y = this.titulo(doc, 'TOTAL DO ICMS / IPI', y + 2);
    y = this.valores(doc, y, [
      ['BASE DE CÁLCULO DO ICMS', t.bcIcms],
      ['VALOR DO ICMS', t.valorIcms],
      ['BASE DE CÁLCULO DO ICMS ST', t.bcIcmsSt],
      ['VALOR DO ICMS ST', t.valorIcmsSt],
      ['VALOR DO IPI', t.valorIpi]
    ]);
    y = this.valores(
      doc,
      y,
      this.aplicaveis([
        ['VALOR DO FCP', t.valorFcp],
        ['VALOR DO FCP RETIDO POR ST', t.valorFcpSt],
        ['VALOR DO DIFAL NA UF DE DESTINO', t.valorDifalDestino],
        ['VALOR DO FCP NA UF DE DESTINO', t.valorFcpDestino],
        ['VALOR DO IMPOSTO DE IMPORTAÇÃO', t.valorImportacao]
      ])
    );
    y = this.valores(
      doc,
      y,
      this.aplicaveis([
        ['BC DO ICMS MONOFÁSICO', t.bcIcmsMono],
        ['VALOR DO ICMS MONOFÁSICO', t.valorIcmsMono],
        ['BC DO ICMS MONOFÁSICO POR RETENÇÃO', t.bcIcmsMonoReten],
        ['VALOR DO ICMS MONOFÁSICO POR RETENÇÃO', t.valorIcmsMonoReten]
      ])
    );

    y = this.comEspaco(doc, d, y, 11 + RH * 2);
    y = this.titulo(doc, 'TOTAL DO IBS / CBS / IS', y + 2);
    y = this.valores(doc, y, [
      ['VALOR DA CBS', t.ibsCbs?.valorCbs],
      ['VALOR DO IBS UF', t.ibsCbs?.valorIbsUf],
      ['VALOR DO IBS MUNICÍPIO', t.ibsCbs?.valorIbsMun],
      ['VALOR DO IMPOSTO SELETIVO', t.valorIs]
    ]);
    y = this.valores(
      doc,
      y,
      this.aplicaveis([
        ['VALOR DO IBS MONOFÁSICO', t.ibsCbs?.valorIbsMono],
        ['VALOR DA CBS MONOFÁSICA', t.ibsCbs?.valorCbsMono],
        ['VALOR DO IBS MONOFÁSICO POR RETENÇÃO', t.ibsCbs?.valorIbsMonoReten],
        ['VALOR DA CBS MONOFÁSICA POR RETENÇÃO', t.ibsCbs?.valorCbsMonoReten]
      ])
    );

    if (!t.issqn) return y;
    y = this.comEspaco(doc, d, y, 11 + RH);
    y = this.titulo(doc, 'CÁLCULO DO ISSQN', y + 2);
    this.campos(doc, y, RH, [
      { rotulo: 'INSCRIÇÃO MUNICIPAL', valor: d.emitente.im, largura: 0.25 },
      this.valor('VALOR TOTAL DOS SERVIÇOS', t.issqn.valorServicos, 0.25),
      this.valor('BASE DE CÁLCULO DO ISSQN', t.issqn.baseCalculo, 0.25),
      this.valor('VALOR DO ISSQN', t.issqn.valor, 0.25)
    ]);
    return y + RH;
  }

  // === TRANSPORTADOR ===
  private transportador(doc: PdfDoc, d: DanfeData, y: number): number {
    const t = d.transporte;
    const frete = FRETE[t.modalidade] ?? t.freteTexto;
    y = this.comEspaco(doc, d, y, 11 + RH * 3);
    y = this.titulo(doc, 'TRANSPORTADOR / VOLUMES TRANSPORTADOS', y + 2);

    const temDados = [
      t.nome,
      t.cnpjCpf,
      t.placa,
      t.codigoAntt,
      t.quantidade,
      t.especie,
      t.pesoBruto
    ]
      .concat(t.pesoLiquido, t.marca, t.numeracao)
      .some(Boolean);
    // NT, 4.4: sem dados de transporte, só a modalidade do frete.
    if (!temDados) {
      this.campos(doc, y, RH, [{ rotulo: 'FRETE POR CONTA', valor: frete, largura: 1 }]);
      return y + RH;
    }

    this.campos(doc, y, RH, [
      { rotulo: 'RAZÃO SOCIAL', valor: t.nome, largura: 0.34 },
      { rotulo: 'FRETE POR CONTA', valor: frete, largura: 0.18 },
      { rotulo: 'CÓDIGO ANTT', valor: t.codigoAntt, largura: 0.12 },
      { rotulo: 'PLACA DO VEÍCULO', valor: t.placa, largura: 0.12 },
      { rotulo: 'UF', valor: t.ufVeiculo, largura: 0.05 },
      { rotulo: 'CNPJ / CPF', valor: t.cnpjCpf ? this.doc(t.cnpjCpf) : undefined, largura: 0.19 }
    ]);
    y += RH;
    this.campos(doc, y, RH, [
      { rotulo: 'ENDEREÇO', valor: t.endereco, largura: 0.46 },
      { rotulo: 'MUNICÍPIO', valor: t.cidade, largura: 0.3 },
      { rotulo: 'UF', valor: t.uf, largura: 0.05 },
      { rotulo: 'INSCRIÇÃO ESTADUAL', valor: t.ie, largura: 0.19 }
    ]);
    y += RH;
    // Uma linha por volume; dado sem a lista (espelho) usa os campos soltos.
    for (const v of t.volumes?.length ? t.volumes : [t]) {
      y = this.comEspaco(doc, d, y, RH);
      this.campos(doc, y, RH, [
        { rotulo: 'QUANTIDADE', valor: v.quantidade, largura: 0.12 },
        { rotulo: 'ESPÉCIE', valor: v.especie, largura: 0.18 },
        { rotulo: 'MARCA', valor: v.marca, largura: 0.18 },
        { rotulo: 'NUMERAÇÃO', valor: v.numeracao, largura: 0.16 },
        { rotulo: 'PESO BRUTO', valor: v.pesoBruto, largura: 0.18 },
        { rotulo: 'PESO LÍQUIDO', valor: v.pesoLiquido, largura: 0.18 }
      ]);
      y += RH;
    }
    return y;
  }

  // === PRODUTOS ===
  private produtos(doc: PdfDoc, d: DanfeData, y: number): number {
    const cabecalho = (topo: number): number => {
      const yt = this.titulo(doc, 'DADOS DOS PRODUTOS / SERVIÇOS', topo);
      const h = 11;
      this.box(doc, M, yt, W, h);
      doc.fontSize(FR).font(B).fillColor(PRETO);
      let x = M;
      for (const c of COLUNAS) {
        doc.text(c.titulo, x + 1, yt + 3, { width: c.w - 2, align: 'center', lineBreak: false });
        x += c.w;
      }
      this.divisorias(doc, yt, h);
      return yt + h;
    };

    const linhas = d.produtos.map((prod) => this.medirItem(doc, prod));
    y += 2;
    if (linhas.length > 0 && y + 21 + linhas[0].altura > FUNDO) y = this.novaFolha(doc, d);
    y = cabecalho(y);
    for (const linha of linhas) {
      if (y + linha.altura > FUNDO) y = cabecalho(this.novaFolha(doc, d));
      this.desenharItem(doc, linha, y);
      y += linha.altura;
    }
    return y;
  }

  private medirItem(doc: PdfDoc, prod: DanfeProduto): ItemMedido {
    const ident = [
      `[Cód. ${prod.codigo}]`,
      prod.ncm ? `[NCM ${prod.ncm}]` : '',
      prod.ibsCbs?.classificacao ? `[cClassTrib ${prod.ibsCbs.classificacao}]` : ''
    ]
      .filter(Boolean)
      .join(' ');

    const bases: LinhaTributo[] = [];
    const aliquotas: LinhaTributo[] = [];
    const valores: LinhaTributo[] = [];
    const somar = (alvo: LinhaTributo[], rotulo: string, v?: string, pct = false): void => {
      if (v !== undefined) alvo.push([rotulo, pct ? `${this.num(v, 2, 4)}%` : this.num(v)]);
    };
    // Grupo sem valor no item (isento, CSOSN sem destaque, sem IPI) não imprime.
    if (this.positivo(prod.bcIcms) || this.positivo(prod.valorIcms)) {
      somar(bases, 'ICMS', prod.bcIcms);
      somar(aliquotas, 'ICMS', prod.aliqIcms, true);
      somar(valores, 'ICMS', prod.valorIcms);
    }
    const r = prod.ibsCbs;
    somar(bases, 'IBS/CBS', r?.baseCalculo);
    somar(aliquotas, 'IBS UF', r?.aliqIbsUf, true);
    somar(aliquotas, 'IBS MUN', r?.aliqIbsMun, true);
    somar(aliquotas, 'CBS', r?.aliqCbs, true);
    somar(valores, 'IBS UF', r?.valorIbsUf);
    somar(valores, 'IBS MUN', r?.valorIbsMun);
    somar(valores, 'CBS', r?.valorCbs);
    const is = prod.impostoSeletivo;
    somar(bases, 'IS', is?.baseCalculo);
    somar(aliquotas, 'IS', is?.aliquota, true);
    somar(valores, 'IS', is?.valor);
    if (this.positivo(prod.valorIpi)) {
      somar(bases, 'IPI', prod.bcIpi);
      if (this.positivo(prod.aliqIpi)) somar(aliquotas, 'IPI', prod.aliqIpi, true);
      somar(valores, 'IPI', prod.valorIpi);
    }

    const largura = { width: COLUNAS[0].w - P * 2 };
    doc.fontSize(F).font(B);
    const hDescricao = doc.heightOfString(prod.descricao, largura);
    doc.fontSize(FS).font(N);
    const hAdicional = prod.informacoesAdicionais
      ? doc.heightOfString(prod.informacoesAdicionais, largura) + 1
      : 0;
    const hIdent = doc.heightOfString(ident, largura);
    const maisLinhas = Math.max(bases.length, aliquotas.length, valores.length, 2);
    return {
      prod,
      ident,
      bases,
      aliquotas,
      valores,
      hDescricao,
      hAdicional,
      altura: Math.max(hDescricao + hAdicional + hIdent + 1, maisLinhas * 7) + P * 2
    };
  }

  private desenharItem(doc: PdfDoc, item: ItemMedido, y: number): void {
    const { prod } = item;
    this.box(doc, M, y, W, item.altura);
    this.divisorias(doc, y, item.altura);
    const topo = y + P;
    const xs = COLUNAS.map((_, i) => M + COLUNAS.slice(0, i).reduce((s, c) => s + c.w, 0));
    const largura = { width: COLUNAS[0].w - P * 2 };

    doc.fontSize(F).font(B).fillColor(PRETO);
    doc.text(prod.descricao, xs[0] + P, topo, largura);
    doc.fontSize(FS).font(N);
    if (prod.informacoesAdicionais) {
      doc.text(prod.informacoesAdicionais, xs[0] + P, topo + item.hDescricao + 1, largura);
    }
    doc.text(item.ident, xs[0] + P, topo + item.hDescricao + item.hAdicional + 1, largura);

    const st = prod.situacaoTributaria;
    if (st) this.celula(doc, `${st.rotulo} ${st.codigo}`, 1, xs, topo, 'left');
    this.celula(doc, `CFOP ${prod.cfop}`, 1, xs, topo + 8, 'left');
    this.celula(doc, this.num(prod.quantidade, 0, 4), 2, xs, topo, 'right');
    this.celula(doc, prod.unidade, 2, xs, topo + 8, 'right');
    this.celula(doc, this.num(prod.valorUnitario, 2, 10), 3, xs, topo, 'right');
    this.celula(doc, this.num(prod.valorTotal), 4, xs, topo, 'right');
    if (this.positivo(prod.valorDesconto)) {
      this.celula(doc, `desc. ${this.num(prod.valorDesconto)}`, 4, xs, topo + 8, 'right');
    }
    this.tributos(doc, item.bases, 5, xs, topo);
    this.tributos(doc, item.aliquotas, 6, xs, topo);
    this.tributos(doc, item.valores, 7, xs, topo);
  }

  private celula(
    doc: PdfDoc,
    texto: string,
    col: number,
    xs: readonly number[],
    y: number,
    align: 'left' | 'right'
  ): void {
    const w = COLUNAS[col].w - 4;
    const cabe = this.caber(doc, texto, w, FS, N);
    doc.text(cabe, xs[col] + 2, y, { width: w, align, lineBreak: false });
  }

  private tributos(
    doc: PdfDoc,
    linhas: readonly LinhaTributo[],
    col: number,
    xs: readonly number[],
    y: number
  ): void {
    const w = COLUNAS[col].w - 4;
    linhas.forEach(([rotulo, valor], i) => {
      doc.fontSize(FS).font(N).fillColor(LC);
      doc.text(rotulo, xs[col] + 2, y + i * 7, { lineBreak: false });
      const sobra = w - doc.widthOfString(rotulo) - 2;
      doc.fillColor(PRETO);
      const cabe = this.caber(doc, valor, sobra, FS, N);
      doc.text(cabe, xs[col] + 2 + w - sobra, y + i * 7, {
        width: sobra,
        align: 'right',
        lineBreak: false
      });
    });
  }

  private divisorias(doc: PdfDoc, y: number, h: number): void {
    let x = M;
    for (const c of COLUNAS.slice(0, -1)) {
      x += c.w;
      doc
        .moveTo(x, y)
        .lineTo(x, y + h)
        .stroke(PRETO);
    }
  }

  // === DADOS ADICIONAIS (a altura acompanha o texto: nada é cortado) ===
  private dadosAdicionais(doc: PdfDoc, d: DanfeData, y: number): void {
    const c1 = W * 0.65;
    const c2 = W - c1;
    const compl = d.informacoesComplementares ?? '';
    const fisco = d.informacoesFisco ?? '';
    doc.fontSize(FS).font(N);
    const h = Math.max(
      55,
      doc.heightOfString(compl, { width: c1 - P * 2 }) + 16,
      doc.heightOfString(fisco, { width: c2 - P * 2 }) + 16
    );
    y += 2;
    if (y + 10 + h > FUNDO) y = this.novaFolha(doc, d);
    y = this.titulo(doc, 'DADOS ADICIONAIS', y);
    this.box(doc, M, y, c1, h);
    this.rotulo(doc, 'INFORMAÇÕES COMPLEMENTARES', M + P, y + P);
    this.box(doc, M + c1, y, c2, h);
    this.rotulo(doc, 'RESERVADO AO FISCO', M + c1 + P, y + P);
    doc.fontSize(FS).font(N).fillColor(PRETO);
    doc.text(compl, M + P, y + 12, { width: c1 - P * 2 });
    doc.text(fisco, M + c1 + P, y + 12, { width: c2 - P * 2 });
  }

  // === CODIGO DE BARRAS ===
  private codigoDeBarras(
    doc: PdfDoc,
    chave: string,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    try {
      const barras = encodeCode128C(chave);
      const escala = w / getBarcodeWidth(barras);
      for (const b of barras) {
        if (b.isBar) doc.rect(x + b.x * escala, y, b.width * escala, h).fill('black');
      }
    } catch {
      doc.fontSize(FS).font(N).fillColor(PRETO);
      doc.text('CÓDIGO DE BARRAS INDISPONÍVEL', x, y + h / 2, { width: w, align: 'center' });
    }
  }

  // === AUXILIARES DE DESENHO ===
  private box(doc: PdfDoc, x: number, y: number, w: number, h: number): void {
    doc.lineWidth(0.5).rect(x, y, w, h).stroke(PRETO);
  }

  private titulo(doc: PdfDoc, texto: string, y: number): number {
    doc.rect(M, y, W, 9).fill('#E0E0E0');
    doc.fontSize(FS).font(B).fillColor(PRETO);
    doc.text(texto, M + P, y + 2, { lineBreak: false });
    return y + 9;
  }

  private rotulo(doc: PdfDoc, texto: string, x: number, y: number, w?: number): void {
    doc.fillColor(LC);
    const cabe = w ? this.caber(doc, texto, w, FR, N) : texto;
    if (!w) doc.fontSize(FR).font(N);
    doc.text(cabe, x, y, { lineBreak: false });
    doc.fillColor(PRETO);
  }

  /** Uma fileira de campos rotulados. Valor ausente deixa o campo em branco. */
  private campos(doc: PdfDoc, y: number, h: number, campos: readonly Campo[]): void {
    let x = M;
    for (const c of campos) {
      const w = W * c.largura;
      this.box(doc, x, y, w, h);
      this.rotulo(doc, c.rotulo, x + P, y + P, w - P * 2);
      if (c.valor) {
        const cabe = this.caber(doc, c.valor, w - P * 2, F, c.negrito ? B : N);
        doc.text(cabe, x + P, y + 11, {
          width: w - P * 2,
          align: c.direita ? 'right' : 'left',
          lineBreak: false
        });
      }
      x += w;
    }
  }

  private valor(rotulo: string, v: string | undefined, largura: number): Campo {
    return {
      rotulo,
      valor: v === undefined ? undefined : this.num(v),
      largura,
      direita: true,
      negrito: true
    };
  }

  private valores(
    doc: PdfDoc,
    y: number,
    campos: readonly (readonly [rotulo: string, valor: string | undefined])[]
  ): number {
    if (campos.length === 0) return y;
    this.campos(
      doc,
      y,
      RH,
      campos.map(([rotulo, v]) => this.valor(rotulo, v, 1 / campos.length))
    );
    return y + RH;
  }

  /** NT, 4.4: só os campos condicionais que existem e se aplicam à nota. */
  private aplicaveis(
    campos: readonly (readonly [string, string | undefined])[]
  ): readonly (readonly [string, string | undefined])[] {
    return campos.filter(([, v]) => this.positivo(v));
  }

  /** Lista em colunas, em quantas fileiras precisar (nada fica de fora). */
  private grade(
    doc: PdfDoc,
    d: DanfeData,
    y: number,
    textos: readonly string[],
    cols: number
  ): number {
    const h = 11;
    const w = W / cols;
    for (let i = 0; i < textos.length; i += cols) {
      if (y + h > FUNDO) y = this.novaFolha(doc, d);
      this.box(doc, M, y, W, h);
      textos.slice(i, i + cols).forEach((texto, j) => {
        const cabe = this.caber(doc, texto, w - P * 2, FS, N);
        doc.text(cabe, M + w * j + P, y + 3, { lineBreak: false });
      });
      y += h;
    }
    return y;
  }

  /**
   * Deixa fonte e tamanho prontos para o texto caber na largura: diminui até o
   * mínimo legível e só então abrevia com reticências.
   */
  private caber(doc: PdfDoc, texto: string, w: number, tamanho: number, fonte: string): string {
    doc.font(fonte);
    for (let t = tamanho; t >= 4.5; t -= 0.5) {
      doc.fontSize(t);
      if (doc.widthOfString(texto) <= w) return texto;
    }
    let corte = texto;
    while (corte.length > 1 && doc.widthOfString(`${corte}…`) > w) corte = corte.slice(0, -1);
    return `${corte.trimEnd()}…`;
  }

  // === FORMATOS ===
  private positivo(v: string | undefined): boolean {
    return v !== undefined && parseFloat(v) > 0;
  }

  private endereco(e: { readonly endereco: string; readonly complemento?: string }): string {
    return e.complemento ? `${e.endereco} - ${e.complemento}` : e.endereco;
  }

  private numero(d: DanfeData): string {
    return d.numero.padStart(9, '0').replace(/(\d{3})(\d{3})(\d{3})/, '$1.$2.$3');
  }

  private doc(doc: string): string {
    if (doc.length === 14) return doc.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');
    if (doc.length === 11) return doc.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    return doc;
  }

  private cep(cep: string): string {
    return cep.replace(/^(\d{5})(\d{3})$/, '$1-$2');
  }

  private fone(fone: string): string {
    return fone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
  }

  private num(value: string, min = 2, max = min): string {
    const num = parseFloat(value);
    if (isNaN(num)) return value;
    return num.toLocaleString('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: max });
  }
}

type ItemMedido = {
  readonly prod: DanfeProduto;
  readonly ident: string;
  readonly bases: readonly LinhaTributo[];
  readonly aliquotas: readonly LinhaTributo[];
  readonly valores: readonly LinhaTributo[];
  readonly hDescricao: number;
  readonly hAdicional: number;
  readonly altura: number;
};
