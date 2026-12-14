import { EntradaDeTerceirosProps, SaidaProps, TipoItem } from '@sped/index';
import {
  FORNECEDOR_AL,
  ItemDeTeste,
  LOJA,
  NotaDeTeste,
  ParteDeTeste,
  chaveDe,
  montarNota
} from './xml';

/** Venda tributada a 19% + 1% de FCP: R$ 100,00, ICMS 19,00, FCP 1,00. */
export const TRIBUTADO: ItemDeTeste = {
  cfop: '5102',
  vProd: 10000,
  cst: '00',
  vBC: 10000,
  pICMS: '19.00',
  vICMS: 1900,
  pFCP: '1.00',
  vFCP: 100
};

/** Venda de mercadoria com ST retida anteriormente: R$ 50,00, FCP retido 0,50. */
export const RETIDO: ItemDeTeste = { cfop: '5405', vProd: 5000, cst: '60', vFCPSTRet: 50 };

/** Venda isenta: R$ 30,00. */
export const ISENTO: ItemDeTeste = { cfop: '5102', vProd: 3000, cst: '40' };

/** Compra interna para revenda: R$ 1.000,00, ICMS 190,00, FCP 10,00, em caixas. */
export const COMPRA_TRIBUTADA: ItemDeTeste = {
  cfop: '5102',
  uCom: 'CX',
  qCom: '10.0000',
  vProd: 100000,
  cst: '00',
  vBC: 100000,
  pICMS: '19.00',
  vICMS: 19000,
  pFCP: '1.00',
  vFCP: 1000
};

/** Compra interestadual com ST e IPI: 200,00 + ST 30,00 + FCP-ST 2,00 + IPI 5,00. */
export const COMPRA_COM_ST: ItemDeTeste = {
  cfop: '6403',
  vProd: 20000,
  cst: '10',
  vBC: 20000,
  pICMS: '12.00',
  vICMS: 2400,
  vBCST: 30000,
  vICMSST: 3000,
  vFCPST: 200,
  vIPI: 500
};

export function notaDoCupom(
  numero: number,
  itens: ItemDeTeste[],
  extra: Partial<NotaDeTeste> = {}
): NotaDeTeste {
  return { modelo: '65', numero, data: '2027-01-10', emit: LOJA, itens, ...extra };
}

export function cupom(
  numero: number,
  itens: ItemDeTeste[],
  extra: Partial<NotaDeTeste> = {},
  situacao: SaidaProps['situacao'] = 'autorizada'
): SaidaProps {
  return { xml: montarNota(notaDoCupom(numero, itens, extra)), situacao };
}

export function chaveDoCupom(numero: number, extra: Partial<NotaDeTeste> = {}): string {
  return chaveDe(notaDoCupom(numero, [], extra));
}

export function notaDeVenda(
  numero: number,
  itens: ItemDeTeste[],
  extra: Partial<NotaDeTeste> = {}
): NotaDeTeste {
  return { modelo: '55', numero, data: '2027-01-12', emit: LOJA, itens, ...extra };
}

export function venda(
  numero: number,
  itens: ItemDeTeste[],
  extra: Partial<NotaDeTeste> = {}
): SaidaProps {
  return { xml: montarNota(notaDeVenda(numero, itens, extra)), situacao: 'autorizada' };
}

export type ItemDeCompra = ItemDeTeste & {
  codigoItem: string;
  cfopEntrada: string;
  tipoItem?: TipoItem;
};

export function notaDeCompra(
  numero: number,
  itens: ItemDeTeste[],
  fornecedor: ParteDeTeste = FORNECEDOR_AL,
  extra: Partial<NotaDeTeste> = {}
): NotaDeTeste {
  return {
    modelo: '55',
    numero,
    data: '2027-01-04',
    emit: fornecedor,
    dest: LOJA,
    idDest: fornecedor.uf === 'AL' ? '1' : '2',
    itens,
    ...extra
  };
}

export function compra(
  numero: number,
  itens: ItemDeCompra[],
  fornecedor: ParteDeTeste = FORNECEDOR_AL,
  extra: Partial<NotaDeTeste> = {},
  dataEntrada = '2027-01-05'
): EntradaDeTerceirosProps {
  return {
    xml: montarNota(notaDeCompra(numero, itens, fornecedor, extra)),
    dataEntrada,
    itens: itens.map((item, i) => ({
      numeroItem: i + 1,
      codigoItem: item.codigoItem,
      cfopEntrada: item.cfopEntrada,
      tipoItem: item.tipoItem ?? '00'
    }))
  };
}
