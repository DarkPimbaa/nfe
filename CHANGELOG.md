# Changelog — @darkpimbaa/nfe

Todos os cambios notaveis deste projeto serao documentados neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adere ao [Versionamento Semantico](https://semver.org/lang/pt-BR/).

## [Unreleased]

### Added

- `transmitir(nfe, { aoAssinar })`: entrega `chaveAcesso` e `xmlEnviado` depois
  de assinar e antes de enviar, para o chamador nao perder a chave se o
  processo cair no meio do envio. Erro no `aoAssinar` impede o envio.

- **(R16)** Falha de comunicacao do `transmitir` expoe a tentativa: novo
  `SefazComunicacaoError` (`@brasil-fiscal/core`, re-exportado por
  `@darkpimbaa/nfe`) com `chaveAcesso` (44 digitos, do `Id` do `infNFe`
  assinado), `xmlEnviado` (o XML assinado — com `infNFeSupl` na NFC-e — que
  foi ao transporte), `etapa` (`conexao` | `envio` | `resposta`), `definitivo`
  (HTTP 4xx ou certificado do cliente recusado/expirado/ilegivel no TLS),
  `httpStatus?`, `cStat?` e `causa` (erro original, tambem em `cause`).
  Lancado por `TransmitNFeUseCase`/`NFeCore.transmitir` e
  `RetransmitirContingenciaUseCase`/`NFeCore.retransmitirContingencia` em
  tudo que acontece do inicio do `transport.send` ate o fim do parse:
  timeout, ECONNRESET/ECONNREFUSED/DNS, TLS, HTTP fora de 2xx, SOAP sem Body,
  resposta sem cStat/protNFe e **lote 103/105** (recebido/em processamento,
  que deixam de ser `SefazRejectError`). Sem a chave nao havia consulta de
  conciliacao possivel antes de reemitir/contingenciar (duplicidade).
- **(R16)** `SefazTransportError` (estende `DFeError`): o
  `NodeHttpSefazTransport` passa a lancar falhas com `etapa` observada
  (handshake TLS concluido? resposta iniciada?), `httpStatus`, `codigo` de
  rede (`ETIMEDOUT`, `ECONNRESET`...) e `definitivo`. Mensagens mantidas.
- **(R16)** `classificarFalhaTransporte(erro)` classifica falha de qualquer
  `SefazTransport` (inclusive customizado: `code`, `statusCode`/`status`/
  `response.status`, `cause`).
- **(R16)** Reenvio de XML ja assinado de emissao normal: novo
  `RetransmitirAssinadoUseCase` + `NFeCore.retransmitirAssinado(xmlAssinado)`.
  Aceita tpEmis 1 (modelos 55 e 65) e contingencia (tpEmis != 1 com
  dhCont/xJust; tpEmis 9 so na 65) e reenvia o `<NFe>` byte-identico, sem
  rebuild nem reassinatura (infNFeSupl so e inserido na NFC-e que nao o
  traga). Desfecho tipico: `SefazComunicacaoError` → consulta da
  `chaveAcesso` responde 217 → reenviar UMA vez o `xmlEnviado`; se a SEFAZ ja
  tinha processado, responde duplicidade. Mesmo contrato de erro do
  `transmitir`. `RetransmitirContingenciaUseCase` passa a delegar a ele
  (continua recusando tpEmis 1, mensagens mantidas).
- **(R16)** `SefazRejectError.servicoParalisado` (true para cStat 108/109) e
  os helpers `ehServicoParalisado(cStat)` / `ehLoteSemResultado(cStat)` +
  `CSTAT_SERVICO_PARALISADO` / `CSTAT_LOTE_SEM_RESULTADO`. 108/109 continuam
  `SefazRejectError` (contrato R3 inalterado).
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

### Changed

- **BREAKING — monofasia do IBS/CBS (`ibsCbs.monofasia`, CST 620)**: o
  contrato passa a seguir o `TMonofasia` do pacote de schemas PL 010h v1.03.
  IBS e CBS vao em grupos separados, cada um ad rem OU ad valorem:
  `ibsAdRem`/`ibsAdValorem` e `cbsAdRem`/`cbsAdValorem`, com `padrao`,
  `retencao`, `retidoAnteriormente` (so `valor`) e `diferencaBiocombustivel`
  (gpBioDiferenca, novo). `totalIbs`/`totalCbs` nao mudam. Saem os tipos
  `MonofasiaPadraoProps`, `MonofasiaRetencaoProps` e
  `MonofasiaDiferimentoProps`; entram `MonofasiaAdRemProps`,
  `MonofasiaAdRemTributacaoProps`, `MonofasiaIbsAdValoremProps`,
  `MonofasiaIbsAdValoremPadraoProps`, `MonofasiaCbsAdValoremProps`,
  `MonofasiaAdValoremTributacaoProps`, `MonofasiaRetidoProps` e
  `MonofasiaDiferencaBioProps`. O diferimento da monofasia (`gMonoDif`) nao
  existe mais no schema e saiu do contrato. Migracao do ad rem:
  `padrao: { quantidade, aliquotaIbs, valorIbs, aliquotaCbs, valorCbs }` vira
  `ibsAdRem: { padrao: { quantidade, aliquota, valor } }` +
  `cbsAdRem: { padrao: { quantidade, aliquota, valor } }` (idem `retencao`);
  `retidoAnteriormente` leva so `{ valor }` em cada tributo. O formato
  anterior e recusado na validacao (chave nao reconhecida em
  `ibsCbs.monofasia`) em vez de descartado.
- **(R16)** Contrato de erro do `transmitir`/`retransmitirContingencia`: falha
  de rede/timeout deixa de propagar o erro original cru e passa a lancar
  `SefazComunicacaoError` (o original fica em `causa`/`cause`). Quem trata
  `instanceof SefazRejectError` primeiro e o resto como "sem resposta" nao
  muda nada; quem comparava a identidade do erro original deve ler `causa`.
- **(R16)** A chave de acesso e extraida do `infNFe[@Id]` do XML assinado
  ANTES do envio; XML assinado sem `Id="NFe"+44 digitos` (so possivel com
  `XmlBuilder`/`XmlSigner` customizado) falha com `NFeError` sem transmitir.
- **(R16)** Falhas antes do `transport.send` (validacao, build, certificado,
  assinatura) mantem os tipos atuais, sem chave.

### Fixed

- **Monofasia do IBS/CBS recusada pelo schema**: desde a atualizacao do
  pacote para o PL 010h v1.03 o gerador ainda emitia `gMonoPadrao`,
  `gMonoReten`, `gMonoRet` e `gMonoDif` direto no `gIBSCBSMono`, com IBS e CBS
  juntos; o XSD exige `gIBSMonoAdRem`/`gIBSMonoAdValorem` e
  `gCBSMonoAdRem`/`gCBSMonoAdValorem`. Toda NF-e com `monofasia` falhava na
  validacao de schema. Os totais (`gMono` do `IBSCBSTot`) passam a ler o grupo
  informado, ad rem ou ad valorem. Lido: so o XSD
  (`schemas/DFeTiposBasicos_v1.00.xsd`); o texto da NT (regras de validacao
  e quando usar cada grupo) nao foi conferido.
- **(R19)** Autorizacao de uso eh `cStat` 100, 120 e 150 (NT 2026.002 v1.00,
  lida; o texto da v1.11 nao foi conferido).
  Antes so o 100 autorizava: 150 ("autorizado o uso, fora de prazo" — NF-e 55
  transmitida mais de 7 dias depois da emissao, B09-20; NFC-e de contingencia
  transmitida depois de 24 h, B09-40) e 120 ("autorizado o uso, com alerta")
  viravam `SefazRejectError`, e o consumidor tratava nota valida como
  rejeitada. Agora `transmitir`, `retransmitirAssinado` e
  `retransmitirContingencia` devolvem `autorizada: true` com o `codigoStatus`
  real e `alertas` (`cMsg`/`xMsg` do protocolo); `consultarProtocolo` devolve
  150/120 como autorizada; o parser de compra aceita protocolo 100/120/150.
  Novos exports: `CSTAT_AUTORIZACAO_USO`, `ehAutorizacaoDeUso`, tipo
  `AlertaSefaz`. **Consumidor:** nao compare `codigoStatus === '100'`.
- **(R19)** `consultarProtocolo` le a situacao ATUAL no `cStat` do topo do
  `retConsSitNFe`, nao no do `protNFe`: nota cancelada (101) nao volta mais
  como autorizada so porque o protocolo de autorizacao vem dentro da
  resposta. Com o topo em autorizacao, vale o codigo do protocolo (150/120).

- **(R16)** Lote 103/105 na autorizacao sincrona nao vira mais rejeicao
  (`SefazRejectError`): a SEFAZ ainda pode autorizar — agora e
  `SefazComunicacaoError` com `cStat`, para consultar antes de reemitir.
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
