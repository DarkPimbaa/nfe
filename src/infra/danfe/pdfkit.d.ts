declare module 'pdfkit' {
  class PDFDocument {
    constructor(options?: Record<string, unknown>);
    pipe(stream: NodeJS.WritableStream): this;
    on(event: string, handler: (...args: unknown[]) => void): this;
    end(): void;
    addPage(): this;
    fontSize(size: number): this;
    font(name: string): this;
    fillColor(color: string): this;
    strokeColor(color: string): this;
    lineWidth(width: number): this;
    text(text: string, x: number, y: number, options?: Record<string, unknown>): this;
    widthOfString(text: string): number;
    heightOfString(text: string, options?: Record<string, unknown>): number;
    rect(x: number, y: number, w: number, h: number): this;
    stroke(color?: string): this;
    fill(color?: string): this;
    moveTo(x: number, y: number): this;
    lineTo(x: number, y: number): this;
    dash(length: number, options?: Record<string, unknown>): this;
    undash(): this;
    save(): this;
    restore(): this;
    rotate(angle: number, options?: Record<string, unknown>): this;
    switchToPage(n: number): this;
    bufferedPageRange(): { start: number; count: number };
    image(src: string | Buffer, x: number, y: number, options?: Record<string, unknown>): this;
  }
  export default PDFDocument;
}
