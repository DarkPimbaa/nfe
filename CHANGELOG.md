# Changelog — @darkpimbaa/nfe

Todos os cambios notaveis deste projeto serao documentados neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adere ao [Versionamento Semantico](https://semver.org/lang/pt-BR/).

## [Unreleased]

### Added

- **(R14)** Espelho sem valor fiscal: `DanfeGenerator.generate(data, { espelho, detalhe })`
  + `CupomNFCeGenerator.generate(data, { espelho, detalhe })` (tarja
  `ESPELHO — SEM VALOR FISCAL` em todas as páginas + marca d'água diagonal +
  rodapé; suprimem canhoto, chave/barcode, protocolo, QR e título sem
  qualificante); `executarEspelho(data, detalhe)` nos dois use-cases (entrada é
display, nunca XML autorizado); `parseNFeXml(xml, { espelho: true })` aceita Id
  marcador e zera a chave.
- **(R11)** Retransmissao de XML assinado de contingencia sem reconstruir:
  novo `RetransmitirContingenciaUseCase` + `NFeCore.retransmitirContingencia(xmlAssinado)`.
  O XML segue para a SEFAZ byte-identico ao impresso no caixa (mesma chave,
  tpEmis, dhCont/xJust, dhEmi e DigestValue) — sem rebuild e sem re-assinatura.
  Quando o XML ja traz `<infNFeSupl>`, ele e preservado; quando nao traz
  (modelo 65), o bloco e inserido como no envio normal. Mesmo contrato de erro
  do `transmitir` (throw-only + `SefazRejectError` com `xmlEnviado` +
  `consultarProtocolo`). Fila de reenvio, prazo e tela ficam no ERP.
- **(R10)** Item aceita `unidadeTributavel` / `quantidadeTributavel` /
  `valorUnitarioTributavel` opcionais em `ProdutoProps` (e no `produtoSchema`).
  Quando informados, o grupo `prod` emite `uTrib` / `qTrib` com eles e
  `vUnTrib` coerente (`valorUnitarioTributavel` quando informado, senao
  `valorTotal / quantidadeTributavel`); quando ausentes, `uTrib` / `qTrib` /
  `vUnTrib` repetem `unidade` / `quantidade` / `valorUnitario` como antes
  (sem breaking change). XML validado contra o XSD oficial da SEFAZ.
- **(R12 — compra)** Parser fiscal de NF-e de compra: novo
  `parseNFeCompra(xml)` em `src/infra/fiscal/nfe-compra-parser.ts`.
  Le o XML autorizado (nfeProc) e devolve `NFeCompra` readonly: cabecalho
  (chave 44, cStat/protocolo, tpNF, emitente/dest completos,
  vNF/vProd/vDesc/vFrete/vSeg/vOutro, dhEmi/dhSaiEnt, transp/volumes),
  por item (cProd, GTIN, xProd, NCM, CEST, CFOP, uCom/qCom/vUnCom, vDesc,
  origem, CST/CSOSN + cClassTrib, ICMS vBC/pICMS/vICMS, ST
  vBCST/pICMSST/vICMSST/pMVAST/vBCSTRet, vICMSDeson, PIS/COFINS
  CST+vBC+p+v, IPI cEnq/CST+vBC+p+v, DI/adicao) mais fatura/duplicatas e
  pagamentos. GTIN ausente ou `SEM GTIN` vira null; CEST so quando vier no
  XML; numeros como string decimal exatamente como no XML; sem assinatura,
  sem protocolo ou com cStat != 100 lanca `NFeCompraError` tipado. So
  leitura — sem SEFAZ, sem calculo de imposto.

### Fixed

- **(R12)** QR Code offline (tpEmis 9) conforme MOC 3.2.2: 4o parametro passa a
  ser o dia da dhEmi (DD, 2 digitos) em vez da dhEmi inteira em hex, e o 7o
  passa a ser o `cIdToken` sem zeros nao significativos (mesma normalizacao do
  online); o hash SHA-1 e calculado sobre o payload corrigido + CSC.
  Antes, a SEFAZ homologacao rejeitava com 225 em `infNFeSupl/qrCode`.
  Teste com os vetores do exemplo 3.4.2 do MOC prova a URL byte-identica a do
  manual.

## [2.1.4] — 2026-06-01

### Fixed

- Consulta de protocolo de NFC-e (modelo 65) no servico da NFC-e.
- Autorizacao de NFC-e (modelo 65) no autorizador mod65.
- Evento/inutilizacao de NFC-e no webservice da NFC-e.

## [2.1.0] — 2026-05-01

### Added

- Leiaute 4.00 completo: 100% dos grupos de emissao do XSD oficial.
- IBS/CBS com todos os regimes e Imposto Seletivo (IS) no item e no total.
- ICMS monofasico (CST 02, 15, 53, 61) e ICMS efetivo.
