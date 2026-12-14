import { Pendencias } from '@sped/application/Pendencias';
import { FichaDoItemProps, InventarioProps } from '@sped/domain/entrada';
import { Registro, registro } from '@sped/domain/registro';
import { formatarCentavos, formatarDecimal } from '@sped/shared/decimal';
import { formatarData, formatarTexto } from '@sped/shared/formato';

/** MOT_INV "01": inventario no final do periodo (Guia 3.2.4, H005 campo 04, p. 266). */
const MOTIVO_FINAL_DO_PERIODO = '01';
/** IND_PROP "0": item de propriedade do informante e em seu poder (H010 campo 07). */
const PROPRIEDADE_DO_INFORMANTE = '0';

export type BlocoH = {
  readonly registros: Registro[];
  /** Codigos de item e unidades usados, para o 0200 e o 0190. */
  readonly itensUsados: string[];
};

/**
 * Bloco H: H005 + H010 quando o inventario vem na entrada; senao, sem dados.
 * No perfil A a conta contabil (COD_CTA) e obrigatoria (Guia 3.2.4, H010
 * campo 10, p. 267): ausente bloqueia. O leiaute nao exige o registro 0500
 * para essa conta (o 0500 so e obrigatorio "se existir 0300" - NT 2026.001,
 * tabela de obrigatoriedade, p. 9), por isso o 0500 nao e gerado.
 */
export function montarBlocoH(
  inventario: InventarioProps | undefined,
  fichas: ReadonlyMap<string, FichaDoItemProps>,
  dataFinal: string,
  pendencias: Pendencias
): BlocoH {
  if (inventario === undefined) return { registros: [registro('H001', '1')], itensUsados: [] };

  if (inventario.data > dataFinal) {
    pendencias.bloquear({
      codigo: 'INVENTARIO_COM_DATA_FUTURA',
      mensagem: `Data do inventario ${inventario.data} posterior ao fim do periodo`,
      registro: 'H005'
    });
  }

  // Inventario de final de periodo nao pode ser apresentado apos o 2o mes
  // subsequente a data do inventario (Guia 3.2.4, H005 campo 02, p. 266).
  const meses = (iso: string): number => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));
  if (meses(dataFinal) - meses(inventario.data) > 2) {
    pendencias.bloquear({
      codigo: 'INVENTARIO_FORA_DO_PRAZO',
      mensagem:
        `Inventario de ${inventario.data} apresentado apos o segundo mes subsequente ` +
        `(periodo ate ${dataFinal})`,
      registro: 'H005',
      fonte: 'Guia Pratico 3.2.4, H005 campo 02 (p. 266)'
    });
  }

  const linhas: Registro[] = [];
  const itensUsados: string[] = [];
  const vistos = new Set<string>();
  let total = 0;
  for (const item of inventario.itens) {
    const ficha = fichas.get(item.codigoItem);
    if (!ficha) {
      pendencias.bloquear({
        codigo: 'ITEM_SEM_FICHA',
        mensagem: `Inventario: item ${item.codigoItem} sem ficha em "itens" (0200)`,
        registro: 'H010',
        referencia: item.codigoItem
      });
      continue;
    }
    if (vistos.has(item.codigoItem)) {
      pendencias.bloquear({
        codigo: 'INVENTARIO_COM_ITEM_REPETIDO',
        mensagem: `Inventario: item ${item.codigoItem} informado mais de uma vez`,
        registro: 'H010',
        referencia: item.codigoItem
      });
      continue;
    }
    vistos.add(item.codigoItem);
    const unidade = formatarTexto(item.unidade).toUpperCase();
    const unidadeDeEstoque = formatarTexto(ficha.unidadeEstoque).toUpperCase();
    if (unidade !== unidadeDeEstoque) {
      pendencias.bloquear({
        codigo: 'UNIDADE_DO_INVENTARIO_DIFERENTE',
        mensagem:
          `Inventario: item ${item.codigoItem} em "${unidade}", mas a unidade de estoque da ` +
          `ficha e "${unidadeDeEstoque}"`,
        registro: 'H010',
        referencia: item.codigoItem,
        fonte: 'Guia Pratico 3.2.4, H010 campo 03 (p. 267)'
      });
      continue;
    }
    const quantidade = formatarDecimal(item.quantidade, 3);
    const valorUnitario = formatarDecimal(item.valorUnitario, 6);
    if (quantidade === null || valorUnitario === null) {
      pendencias.bloquear({
        codigo: 'VALOR_NAO_CABE_NO_CAMPO',
        mensagem:
          `Inventario: item ${item.codigoItem} com quantidade ${item.quantidade} ou valor ` +
          `unitario ${item.valorUnitario} alem das casas do leiaute (3 e 6)`,
        registro: 'H010',
        referencia: item.codigoItem,
        fonte: 'NT 2026.001 v1.0, H010 campos 04 e 05 (p. 122)'
      });
      continue;
    }
    const conta = formatarTexto(item.contaContabil);
    if (conta === '') {
      pendencias.bloquear({
        codigo: 'CONTA_CONTABIL_AUSENTE',
        mensagem: `Inventario: item ${item.codigoItem} sem conta contabil (obrigatoria no perfil A)`,
        registro: 'H010',
        referencia: item.codigoItem,
        fonte: 'Guia Pratico 3.2.4, H010 campo 10 (p. 267)'
      });
      continue;
    }
    total += item.valorItemCentavos;
    itensUsados.push(item.codigoItem);
    linhas.push(
      registro(
        'H010',
        item.codigoItem,
        unidade,
        quantidade,
        valorUnitario,
        formatarCentavos(item.valorItemCentavos),
        PROPRIEDADE_DO_INFORMANTE,
        '',
        '',
        conta,
        ''
      )
    );
  }

  // H010 nao e informado quando o valor do inventario e zero (Guia 3.2.4, H005, p. 265).
  const filhos = total > 0 ? linhas : [];
  return {
    registros: [
      registro('H001', '0'),
      registro(
        'H005',
        formatarData(inventario.data),
        formatarCentavos(total),
        MOTIVO_FINAL_DO_PERIODO
      ),
      ...filhos
    ],
    itensUsados: total > 0 ? itensUsados : []
  };
}
