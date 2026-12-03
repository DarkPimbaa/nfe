import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TransmitNFeUseCase } from '@nfe/application/use-cases/TransmitNFeUseCase';
import { NFeError } from '@nfe/shared/errors/NFeError';
import type { NFeProps } from '@nfe/domain/entities/NFe';

function nfeCRT4comCST(): NFeProps {
  return {
    identificacao: {
      naturezaOperacao: 'Venda',
      tipoOperacao: 1,
      destinoOperacao: 1,
      finalidade: 1,
      consumidorFinal: 1,
      presencaComprador: 1,
      uf: 'MT',
      municipio: '5103403',
      serie: 1,
      numero: 1,
      modelo: '55'
    },
    emitente: {
      cnpj: '11222333000181',
      razaoSocial: 'MEI Teste Ltda',
      inscricaoEstadual: '111111111111',
      regimeTributario: 4,
      endereco: {
        logradouro: 'Rua Teste',
        numero: '100',
        bairro: 'Centro',
        codigoMunicipio: '5103403',
        municipio: 'Cuiaba',
        uf: 'MT',
        cep: '78005000'
      }
    },
    produtos: [
      {
        numero: 1,
        codigo: 'P1',
        descricao: 'Item',
        ncm: '61091000',
        cfop: '5102',
        unidade: 'UN',
        quantidade: 1,
        valorUnitario: 10,
        valorTotal: 10,
        icms: { origem: 0, cst: '00' },
        pis: { cst: '04' },
        cofins: { cst: '04' }
      }
    ],
    transporte: { modalidadeFrete: 9 },
    pagamento: { pagamentos: [{ formaPagamento: '01', valor: 10 }] }
  } as unknown as NFeProps;
}

describe('TransmitNFeUseCase — trava CRT antes de assinar', () => {
  it('CRT 4 + CST reprova no execute sem montar XML nem assinar (590)', async () => {
    let buildChamado = false;
    let signChamado = false;
    const useCase = new TransmitNFeUseCase({
      xmlBuilder: {
        build: () => {
          buildChamado = true;
          return '<NFe/>';
        }
      },
      xmlSigner: {
        sign: () => {
          signChamado = true;
          return '<signed/>';
        }
      },
      certificate: { load: async () => ({}) } as never,
      transport: {
        send: async () => {
          throw new Error('transporte nao deveria ser chamado');
        }
      },
      environment: 'homologation',
      uf: 'MT'
    });

    await assert.rejects(() => useCase.execute(nfeCRT4comCST()), (err: unknown) => {
      assert.ok(err instanceof NFeError);
      assert.ok(String((err as Error).message).includes('590'));
      return true;
    });
    assert.equal(buildChamado, false);
    assert.equal(signChamado, false);
  });
});
