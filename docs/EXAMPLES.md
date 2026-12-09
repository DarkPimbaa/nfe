# Exemplos de Uso — @darkpimbaa/nfe

Exemplos completos de como usar a lib. Todos os exemplos usam SEFAZ MT em homologacao.

---

## Uso recomendado: NFeCore

A forma mais simples de usar a lib. Configure uma vez, use em tudo:

```typescript
import { NFeCore } from '@darkpimbaa/nfe';
import { readFileSync } from 'node:fs';

const nfe = NFeCore.create({
  pfx: readFileSync('./certificado.pfx'),
  senha: 'senha-do-certificado',
  ambiente: 'homologacao',
  uf: 'MT'
});

// Transmitir
const result = await nfe.transmitir(nfeData);

// Consultar
const status = await nfe.consultarProtocolo(result.chaveAcesso);

// Cancelar
await nfe.cancelar({
  chaveAcesso: result.chaveAcesso,
  cnpj: '12345678000195',
  protocolo: result.protocolo!,
  justificativa: 'Erro na emissao da nota fiscal eletronica'
});

// Carta de correcao
await nfe.cartaCorrecao({
  chaveAcesso: result.chaveAcesso,
  cnpj: '12345678000195',
  correcao: 'Correcao do endereco do destinatario para Rua ABC 123'
});

// Inutilizar numeracao
await nfe.inutilizar({
  cnpj: '12345678000195',
  ano: 2024,
  serie: 1,
  numeroInicial: 10,
  numeroFinal: 20,
  justificativa: 'Numeracao pulada por erro no sistema emissor'
});

// Distribuicao DFe
const docs = await nfe.distribuicaoPorNSU('12345678000195');
const doc = await nfe.distribuicaoPorChave('12345678000195', result.chaveAcesso);

// Manifestacao do destinatario
await nfe.manifestar.confirmar({ chaveAcesso: '...', cnpj: '12345678000195' });
await nfe.manifestar.ciencia({ chaveAcesso: '...', cnpj: '12345678000195' });
await nfe.manifestar.desconhecer({
  chaveAcesso: '...',
  cnpj: '12345678000195',
  justificativa: 'Nao reconheco esta operacao comercial'
});

// DANFE (requer pdfkit)
const pdf = await nfe.danfe(xmlAutorizado);
writeFileSync('danfe.pdf', pdf);
```

Providers customizados podem ser injetados na configuracao:

```typescript
const nfe = NFeCore.create({
  pfx: readFileSync('./certificado.pfx'),
  senha: 'senha',
  ambiente: 'producao',
  uf: 'MT',
  xmlBuilder: meuXmlBuilder, // opcional
  xmlSigner: meuXmlSigner, // opcional
  transport: meuTransport // opcional
});
```

---

## NFC-e (Nota Fiscal de Consumidor Eletronica)

A mesma `NFeCore` emite NFe (modelo 55) e NFC-e (modelo 65). O modelo eh definido por nota, nao por instancia.

### Configuracao

Para NFC-e, voce precisa do `cIdToken` e `csc` (Codigo de Seguranca do Contribuinte), fornecidos pela SEFAZ do seu estado:

```typescript
import { NFeCore } from '@darkpimbaa/nfe';
import { readFileSync } from 'node:fs';

const core = NFeCore.create({
  pfx: readFileSync('./certificado.pfx'),
  senha: 'senha-do-certificado',
  ambiente: 'homologacao',
  uf: 'MT',
  cIdToken: '000001', // obrigatorio para NFC-e
  csc: 'SEU-CSC-AQUI' // obrigatorio para NFC-e
});
```

### Emitir NFC-e (consumidor identificado)

```typescript
const result = await core.transmitir({
  identificacao: {
    naturezaOperacao: 'Venda de mercadoria',
    tipoOperacao: 1,
    destinoOperacao: 1,
    finalidade: 1,
    consumidorFinal: 1,
    presencaComprador: 1, // 1 = presencial
    uf: 'MT',
    municipio: '5103403',
    serie: 1,
    numero: 1,
    modelo: '65', // NFC-e
    tipoImpressao: 4 // 4 = DANFE NFC-e
  },
  emitente: {
    cnpj: '12345678000195',
    razaoSocial: 'Loja Teste Ltda',
    nomeFantasia: 'Loja Teste',
    inscricaoEstadual: '131234567',
    regimeTributario: 1,
    endereco: {
      logradouro: 'Rua das Flores',
      numero: '100',
      bairro: 'Centro',
      codigoMunicipio: '5103403',
      municipio: 'Cuiaba',
      uf: 'MT',
      cep: '78005000'
    }
  },
  destinatario: {
    cpf: '52998224725',
    nome: 'Maria da Silva',
    indicadorIE: 9
    // endereco eh opcional na NFC-e
  },
  produtos: [
    {
      numero: 1,
      codigo: '001',
      descricao: 'Camiseta Algodao P',
      ncm: '61091000',
      cfop: '5102',
      unidade: 'UN',
      quantidade: 2,
      valorUnitario: 49.9,
      valorTotal: 99.8,
      icms: { origem: 0, csosn: '102' },
      pis: { cst: '49' },
      cofins: { cst: '49' }
    }
  ],
  transporte: { modalidadeFrete: 9 },
  pagamento: {
    pagamentos: [{ formaPagamento: '01', valor: 99.8 }]
  }
});

console.log(result.autorizada); // true
console.log(result.chaveAcesso); // 44 digitos (modelo 65 na posicao 20-21)
console.log(result.xmlProtocolado); // XML com <infNFeSupl> contendo qrCode e urlChave
```

### Emitir NFC-e (consumidor NAO identificado)

Para vendas de baixo valor, o destinatario pode ser omitido:

```typescript
const result = await core.transmitir({
  identificacao: {
    naturezaOperacao: 'Venda de mercadoria',
    tipoOperacao: 1,
    destinoOperacao: 1,
    finalidade: 1,
    consumidorFinal: 1,
    presencaComprador: 1,
    uf: 'MT',
    municipio: '5103403',
    serie: 1,
    numero: 2,
    modelo: '65',
    tipoImpressao: 4
  },
  emitente: {
    cnpj: '12345678000195',
    razaoSocial: 'Loja Teste Ltda',
    nomeFantasia: 'Loja Teste',
    inscricaoEstadual: '131234567',
    regimeTributario: 1,
    endereco: {
      logradouro: 'Rua das Flores',
      numero: '100',
      bairro: 'Centro',
      codigoMunicipio: '5103403',
      municipio: 'Cuiaba',
      uf: 'MT',
      cep: '78005000'
    }
  },
  // sem destinatario — consumidor nao identificado
  produtos: [
    {
      numero: 1,
      codigo: '002',
      descricao: 'Refrigerante 350ml',
      ncm: '22021000',
      cfop: '5102',
      unidade: 'UN',
      quantidade: 1,
      valorUnitario: 5.5,
      valorTotal: 5.5,
      icms: { origem: 0, csosn: '102' },
      pis: { cst: '49' },
      cofins: { cst: '49' }
    }
  ],
  transporte: { modalidadeFrete: 9 },
  pagamento: {
    pagamentos: [{ formaPagamento: '01', valor: 5.5 }]
  }
});
```

### Diferenças NFe vs NFC-e

|                  | NFe (modelo 55)  | NFC-e (modelo 65)                 |
| ---------------- | ---------------- | --------------------------------- |
| `modelo`         | `'55'` (default) | `'65'`                            |
| `tipoImpressao`  | `1` (retrato A4) | `4` (DANFE NFC-e)                 |
| `destinatario`   | obrigatorio      | opcional                          |
| `cIdToken`/`csc` | nao precisa      | obrigatorio no config             |
| QR Code          | nao tem          | `<infNFeSupl>` com URL do QR Code |
| Impressao        | DANFE A4         | Cupom termico 80mm (Fase 9b)      |

### NFC-e em contingencia offline (tpEmis 9)

Quando a internet ou a SEFAZ cai no caixa, a venda nao para: gera-se a NFC-e
em contingencia offline (`tipoEmissao: 9` + `dhCont`/`xJust`) e transmite-se
depois. A lib gera, assina e monta o QR offline — **o reenvio fica com o app**,
porque o prazo muda por UF (ex: MT = ate o 1o dia util subsequente).

```typescript
// 1. Sem internet: gera offline (nao chama a SEFAZ)
const off = await core.gerarContingencia({
  identificacao: {
    naturezaOperacao: 'Venda de mercadoria',
    tipoOperacao: 1,
    destinoOperacao: 1,
    finalidade: 1,
    consumidorFinal: 1,
    presencaComprador: 1,
    uf: 'MT',
    municipio: '5103403',
    serie: 1,
    numero: 3,
    modelo: '65',
    tipoImpressao: 4,
    tipoEmissao: 9, // contingencia offline
    dataHoraContingencia: new Date(), // dhCont
    justificativaContingencia: 'SEFAZ indisponivel por mais de 30 minutos' // 15-256 chars
  },
  emitente: {
    /* igual a NFC-e normal */
  },
  produtos: [
    /* ... */
  ],
  transporte: { modalidadeFrete: 9 },
  pagamento: { pagamentos: [{ formaPagamento: '01', valor: 5.5 }] }
});

// Persista off.xmlAssinado no disco/banco — ele e o documento a transmitir depois
console.log(off.chaveAcesso); // 44 digitos
console.log(off.qrCodeUrl); // QR offline (dhEmi/vNF/digVal em hex)

// 2. Imprima o cupom em contingencia (faixa EMITIDA EM CONTINGENCIA)
import { GerarCupomUseCase } from '@darkpimbaa/nfe';
import { writeFileSync } from 'node:fs';
const pdf = await new GerarCupomUseCase().execute(off.xmlAssinado);
writeFileSync('cupom-contingencia.pdf', pdf);

// 3. Internet voltou: transmita a mesma nota (mesmo numero/serie)
const result = await core.transmitir({
  // ... mesmos dados, com tipoEmissao: 9, dhCont e xJust iguais
});
console.log(result.protocolo);
```

Regras validadas pela lib (falham rapido com `NFeError`):

- `modelo 65` so aceita `tpEmis 1 ou 9`; `9` e exclusivo da NFC-e.
- `tpEmis != 1` exige `dhCont + xJust` (`xJust` 15-256, `dhCont <= dhEmi`).
- `GerarCupomUseCase` aceita XML autorizado ou em contingencia.

> Prazo de envio, impressao da frase de contingencia e guarda do XML sao
> responsabilidade do app. Consulte a SEFAZ da sua UF.

### Usar QR Code manualmente

Se voce precisa gerar a URL do QR Code por conta propria:

```typescript
import { buildNFCeQRCodeUrl, getNFCeQRCodeUrl, getNFCeConsultaUrl } from '@darkpimbaa/nfe';

const qrCodeUrl = buildNFCeQRCodeUrl({
  urlQRCode: getNFCeQRCodeUrl('MT', 'homologacao'),
  chNFe: '51260412345678000195650010000000021234567890',
  tpAmb: '2',
  cDest: '52998224725', // CPF do consumidor (vazio se nao identificado)
  dhEmi: '2026-04-28T10:00:00-03:00',
  vNF: '99.80',
  vICMS: '0.00',
  digVal: 'base64DigestValue',
  cIdToken: '000001',
  csc: 'SEU-CSC-AQUI'
});

console.log(qrCodeUrl);
// https://homologacao.sefaz.mt.gov.br/nfce/consultanfce?p=5126041234...
```

---

## Uso avancado: providers e use cases individuais

Para controle total sobre cada etapa, use os providers e use cases diretamente.

### Setup comum

Todos os exemplos abaixo usam estes imports e configuracao:

```typescript
import { readFileSync } from 'node:fs';
import {
  A1CertificateProvider,
  DefaultXmlBuilder,
  DefaultXmlSigner,
  NodeHttpSefazTransport
} from '@darkpimbaa/nfe';

// Certificado A1
const certificate = new A1CertificateProvider(
  readFileSync('./certificado.pfx'),
  'senha-do-certificado'
);

// Providers
const xmlBuilder = new DefaultXmlBuilder();
const xmlSigner = new DefaultXmlSigner();
const transport = new NodeHttpSefazTransport();
```

---

## 1. Gerar XML da NFe

```typescript
const nfeData = {
  identificacao: {
    naturezaOperacao: 'Venda de producao do estabelecimento',
    tipoOperacao: 1, // 1 = saida
    destinoOperacao: 1, // 1 = interna (mesmo estado)
    finalidade: 1, // 1 = normal
    consumidorFinal: 1, // 1 = sim
    presencaComprador: 1, // 1 = presencial
    uf: 'MT',
    municipio: '5103403', // Cuiaba (codigo IBGE)
    serie: 1,
    numero: 1
  },
  emitente: {
    cnpj: '12345678000195',
    razaoSocial: 'Empresa Teste Ltda',
    nomeFantasia: 'Empresa Teste',
    inscricaoEstadual: '131234567',
    regimeTributario: 1, // 1 = Simples Nacional
    endereco: {
      logradouro: 'Rua das Flores',
      numero: '100',
      bairro: 'Centro',
      codigoMunicipio: '5103403',
      municipio: 'Cuiaba',
      uf: 'MT',
      cep: '78005000'
    }
  },
  destinatario: {
    cpf: '52998224725',
    nome: 'Joao da Silva',
    indicadorIE: 9, // 9 = nao contribuinte
    endereco: {
      logradouro: 'Av Brasil',
      numero: '500',
      bairro: 'Centro',
      codigoMunicipio: '5103403',
      municipio: 'Cuiaba',
      uf: 'MT',
      cep: '78010100'
    }
  },
  produtos: [
    {
      numero: 1,
      codigo: 'PROD001',
      descricao: 'Camiseta Algodao P',
      ncm: '61091000',
      cfop: '5102',
      unidade: 'UN',
      quantidade: 2,
      valorUnitario: 49.9,
      valorTotal: 99.8,
      icms: {
        origem: 0, // 0 = nacional
        csosn: '102' // Simples Nacional sem credito
      },
      pis: { cst: '49' },
      cofins: { cst: '49' }
    }
  ],
  transporte: {
    modalidadeFrete: 9 // 9 = sem frete
  },
  pagamento: {
    pagamentos: [
      { formaPagamento: '01', valor: 99.8 } // 01 = dinheiro
    ]
  }
};

const xml = xmlBuilder.build(nfeData);
```

---

## 2. Assinar XML

```typescript
const cert = await certificate.load();
const signedXml = xmlSigner.sign(xml, cert);
```

---

## 3. Transmitir para SEFAZ

```typescript
import { TransmitNFeUseCase } from '@darkpimbaa/nfe';

const transmitir = new TransmitNFeUseCase({
  xmlBuilder,
  xmlSigner,
  certificate,
  transport,
  environment: 'homologation',
  uf: 'MT'
});

const result = await transmitir.execute(nfeData);

if (result.autorizada) {
  console.log('NFe autorizada!');
  console.log('Protocolo:', result.protocolo);
  console.log('Chave:', result.chaveAcesso);
}
```

---

## 4. Consultar protocolo

```typescript
import { ConsultProtocolUseCase } from '@darkpimbaa/nfe';

const consultar = new ConsultProtocolUseCase({
  certificate,
  transport,
  environment: 'homologation'
});

// A UF eh extraida automaticamente da chave de acesso
const result = await consultar.execute('51240412345678000195550010000000011234567890');
console.log(result.codigoStatus); // '100' = autorizada
console.log(result.protocolo);
```

---

## 5. Cancelar NFe

```typescript
import { CancelaNFeUseCase } from '@darkpimbaa/nfe';

const cancelar = new CancelaNFeUseCase({
  certificate,
  transport,
  xmlSigner,
  environment: 'homologation'
});

const result = await cancelar.execute({
  chaveAcesso: '51240412345678000195550010000000011234567890',
  cnpj: '12345678000195',
  protocolo: '151240000012345',
  justificativa: 'Erro na emissao da nota fiscal eletronica' // minimo 15 caracteres
});

console.log(result.cStat); // '135' = evento registrado
```

---

## 5b. Cancelamento por substituição de NFC-e (110112)

Só NFC-e (modelo 65): a NFC-e errada é cancelada referenciando a NFC-e correta
que a substitui. Emita primeiro a NFC-e correta, depois cancele a errada.

```typescript
import { CancelaSubstituicaoUseCase } from '@darkpimbaa/nfe';

const substituir = new CancelaSubstituicaoUseCase({
  certificate,
  transport,
  xmlSigner,
  environment: 'homologation'
});

const result = await substituir.execute({
  chaveAcesso: '51240412345678000195650010000000011234567890', // NFC-e errada
  cnpj: '12345678000195',
  protocolo: '151240000012345',
  justificativa: 'Erro na emissao da nota fiscal eletronica', // minimo 15 caracteres
  chaveSubstituta: '51240412345678000195650010000000021234567890' // NFC-e correta
});

console.log(result.cStat); // '135' = evento registrado

// Via fachada:
await core.cancelarSubstituicao({
  chaveAcesso: '51240412345678000195650010000000011234567890',
  cnpj: '12345678000195',
  protocolo: '151240000012345',
  justificativa: 'Erro na emissao da nota fiscal eletronica',
  chaveSubstituta: '51240412345678000195650010000000021234567890'
});
```

---

## 6. Carta de Correcao (CC-e)

```typescript
import { CartaCorrecaoUseCase } from '@darkpimbaa/nfe';

const corrigir = new CartaCorrecaoUseCase({
  certificate,
  transport,
  xmlSigner,
  environment: 'homologation'
});

// Primeira correcao
const result = await corrigir.execute({
  chaveAcesso: '51240412345678000195550010000000011234567890',
  cnpj: '12345678000195',
  correcao: 'Correcao do endereco do destinatario para Rua ABC 123'
});

// Segunda correcao na mesma NFe
const result2 = await corrigir.execute({
  chaveAcesso: '51240412345678000195550010000000011234567890',
  cnpj: '12345678000195',
  correcao: 'Correcao do nome do destinatario para Maria Silva',
  sequencia: 2
});
```

---

## 7. Inutilizar numeracao

```typescript
import { InutilizaNFeUseCase } from '@darkpimbaa/nfe';

const inutilizar = new InutilizaNFeUseCase({
  certificate,
  transport,
  xmlSigner,
  environment: 'homologation'
});

const result = await inutilizar.execute({
  cnpj: '12345678000195',
  uf: 'MT',
  ano: 2024,
  serie: 1,
  numeroInicial: 10,
  numeroFinal: 20,
  justificativa: 'Numeracao pulada por erro no sistema emissor'
});

console.log(result.cStat); // '102' = inutilizacao homologada
```

---

## 8. Consultar NFes recebidas (Distribuicao DFe)

```typescript
import { DistribuicaoDFeUseCase } from '@darkpimbaa/nfe';

const distribuicao = new DistribuicaoDFeUseCase({
  certificate,
  transport,
  environment: 'homologation'
});

// Consultar a partir do NSU 0 (inicio)
let ultNSU = '0';

const result = await distribuicao.consultarPorNSU('12345678000195', 'MT', ultNSU);

for (const doc of result.documentos) {
  console.log(`NSU: ${doc.nsu} | Schema: ${doc.schema}`);
  console.log(doc.xml); // XML descompactado (resNFe ou procNFe)
}

// Proxima pagina
ultNSU = result.ultNSU;
// Chamar consultarPorNSU novamente com o novo ultNSU

// Consultar por chave de acesso
const result2 = await distribuicao.consultarPorChave(
  '12345678000195',
  'MT',
  '51240412345678000195550010000000011234567890'
);
```

---

## 9. Manifestacao do Destinatario

```typescript
import { ManifestacaoUseCase } from '@darkpimbaa/nfe';

const manifestacao = new ManifestacaoUseCase({
  certificate,
  transport,
  xmlSigner,
  environment: 'homologation'
});

const input = {
  chaveAcesso: '51240412345678000195550010000000011234567890',
  cnpj: '12345678000195'
};

// Ciencia da operacao (nao precisa de justificativa)
await manifestacao.ciencia(input);

// Confirmacao da operacao
await manifestacao.confirmar(input);

// Desconhecimento (precisa de justificativa, minimo 15 chars)
await manifestacao.desconhecer({
  ...input,
  justificativa: 'Nao reconheco esta operacao comercial'
});

// Operacao nao realizada (precisa de justificativa)
await manifestacao.naoRealizada({
  ...input,
  justificativa: 'Mercadoria devolvida ao remetente'
});
```

---

## 10. Gerar DANFE (PDF)

> Requer `pdfkit` instalado: `npm install pdfkit`

```typescript
import { GerarDanfeUseCase } from '@darkpimbaa/nfe';
import { writeFileSync } from 'node:fs';

const danfe = new GerarDanfeUseCase();

// Aceita XML autorizado (com <protNFe>)
const pdf = await danfe.execute(xmlAutorizado);
writeFileSync('danfe.pdf', pdf);
```

---

## 11. Tratamento de erros

Contrato do `transmitir`/`execute` (estável, throw-only): cStat 100 resolve com
`{ autorizada: true }`; rejeição SEFAZ com cStat final lança `SefazRejectError`
(108/109 com `servicoParalisado: true`); falha de comunicação depois de iniciado o
envio (rede, timeout, TLS, HTTP fora de 2xx, resposta ilegível, lote 103/105) lança
`SefazComunicacaoError` com `chaveAcesso`, `xmlEnviado`, `etapa`, `definitivo`,
`httpStatus?`, `cStat?` e `causa` (R16) — consulte a chave antes de reemitir. Se a
consulta responder 217 (não consta), `nfe.retransmitirAssinado(error.xmlEnviado)`
reenvia o mesmo XML assinado, byte-idêntico, com o mesmo contrato de erro.
Não existe retorno `{ autorizada: false }`.

```typescript
import {
  SchemaValidationError,
  CertificateError,
  SefazRejectError,
  SefazComunicacaoError,
  NFeError
} from '@darkpimbaa/nfe';

try {
  const result = await transmitir.execute(nfeData);
  console.log(result.autorizada); // sempre true aqui (cStat 100)
} catch (error) {
  if (error instanceof SefazComunicacaoError) {
    // Sem resultado final: persista error.chaveAcesso + error.xmlEnviado e
    // consulte a chave antes de qualquer reemissao. error.definitivo = true
    // (HTTP 4xx, certificado recusado) indica que repetir nao resolve.
    console.error(`[${error.etapa}] chave ${error.chaveAcesso}:`, error.message);
  } else if (error instanceof CertificateError) {
    // Certificado expirado, senha incorreta, arquivo invalido
    console.error('Erro no certificado:', error.message);
  } else if (error instanceof SefazRejectError) {
    // SEFAZ rejeitou (ex: 539 duplicidade, 204 duplicidade): consultar antes de reemitir
    console.error(`[${error.cStat}] ${error.xMotivo}`);
  } else if (error instanceof NFeError) {
    // Erro generico da lib (timeout, XML invalido, etc)
    console.error('Erro:', error.message);
  }
}
```

---

## Arquivos de exemplo

Veja a pasta [`examples/`](../examples/):

- `nfe-exemplo.xml` — XML de NFe gerado pelo DefaultXmlBuilder
- `danfe-exemplo.pdf` — DANFE em PDF

Para regenerar: `npx tsx scripts/generate-examples.ts`
