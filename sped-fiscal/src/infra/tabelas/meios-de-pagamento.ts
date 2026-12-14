import { MeioDePagamentoEletronico } from '@sped/contracts/TabelasFiscais';

const FONTE =
  'Decisao do dono (14/12/2026) para a conferencia do registro 1601 (Convenio ICMS ' +
  '134/2016); codigos `tPag` da NF-e, com Pix dinamico (17) e estatico (20) conforme ' +
  'NT 2023.004 lida em fonte secundaria.';

/** `tPag` tratados como instrumento eletronico de pagamento na conferencia do 1601. */
export const MEIOS_DE_PAGAMENTO_ELETRONICOS: readonly MeioDePagamentoEletronico[] = [
  {
    tPag: '03',
    descricao: 'Cartao de credito',
    vigenciaInicio: '2022-01-01',
    vigenciaFim: null,
    fonte: FONTE
  },
  {
    tPag: '04',
    descricao: 'Cartao de debito',
    vigenciaInicio: '2022-01-01',
    vigenciaFim: null,
    fonte: FONTE
  },
  {
    tPag: '17',
    descricao: 'Pix dinamico',
    vigenciaInicio: '2022-01-01',
    vigenciaFim: null,
    fonte: FONTE
  },
  {
    tPag: '20',
    descricao: 'Pix estatico',
    vigenciaInicio: '2024-07-01',
    vigenciaFim: null,
    fonte: FONTE
  }
];
