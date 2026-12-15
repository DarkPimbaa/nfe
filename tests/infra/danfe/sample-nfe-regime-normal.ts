/**
 * NF-e ficticia do regime normal (CRT 3) com ICMS e IBS/CBS por ente, para os
 * testes do leiaute da NT 2026.010. Dados inventados; nenhum emitente real.
 */
export type OpcoesNota = {
  readonly itens?: number;
  readonly tpAmb?: 1 | 2;
  readonly comProtocolo?: boolean;
  readonly comReducao?: boolean;
  readonly comIs?: boolean;
  readonly comIssqn?: boolean;
  readonly fcp?: string;
  readonly difal?: string;
  readonly descricao?: string;
  readonly infAdProd?: string;
  readonly infCpl?: string;
  readonly duplicatas?: number;
  /** MEI (CRT 4) pode vir sem a origem no grupo do ICMS. */
  readonly semOrigem?: boolean;
  readonly volumes?: number;
  readonly tPag?: string;
};

const CHAVE = '27261211222333000181550010000000041000000010';

function ente(
  grupo: string,
  aliq: string,
  valor: string,
  p: string,
  v: string,
  red: boolean
): string {
  const gRed = red ? '<gRed><pRedAliq>60.0000</pRedAliq><pAliqEfet>0.0400</pAliqEfet></gRed>' : '';
  return `<${grupo}><${aliq}>${p}</${aliq}>${gRed}<${valor}>${v}</${valor}></${grupo}>`;
}

function item(n: number, o: OpcoesNota): string {
  const red = o.comReducao === true;
  const is = o.comIs
    ? '<IS><CSTIS>000</CSTIS><cClassTribIS>000001</cClassTribIS><vBCIS>700.00</vBCIS><pIS>3.0000</pIS><vIS>21.00</vIS></IS>'
    : '';
  const issqn = o.comIssqn
    ? '<ISSQN><vBC>55.55</vBC><vAliq>5.0000</vAliq><vISSQN>2.78</vISSQN></ISSQN>'
    : '';
  return `<det nItem="${n}"><prod><cProd>${n}</cProd><cEAN>SEM GTIN</cEAN><xProd>${
    o.descricao ?? `Munição de teste ${n}`
  }</xProd><NCM>93063000</NCM><CFOP>5102</CFOP><uCom>CX</uCom><qCom>10.0000</qCom><vUnCom>70.3333</vUnCom><vProd>700.00</vProd></prod><imposto>${issqn}<ICMS><ICMS00>${o.semOrigem ? '' : '<orig>0</orig>'}<CST>00</CST><modBC>3</modBC><vBC>650.00</vBC><pICMS>12.0000</pICMS><vICMS>78.00</vICMS></ICMS00></ICMS><PIS><PISAliq><CST>01</CST><vBC>622.00</vBC><pPIS>0.6500</pPIS><vPIS>4.04</vPIS></PISAliq></PIS>${is}<IBSCBS><CST>000</CST><cClassTrib>000001</cClassTrib><gIBSCBS><vBC>611.11</vBC>${ente(
    'gIBSUF',
    'pIBSUF',
    'vIBSUF',
    '0.1000',
    '0.61',
    red
  )}${ente('gIBSMun', 'pIBSMun', 'vIBSMun', '0.0000', '0.00', red)}<vIBS>0.61</vIBS>${ente(
    'gCBS',
    'pCBS',
    'vCBS',
    '0.9000',
    '5.50',
    red
  )}</gIBSCBS></IBSCBS></imposto>${o.infAdProd ? `<infAdProd>${o.infAdProd}</infAdProd>` : ''}</det>`;
}

export function notaRegimeNormal(o: OpcoesNota = {}): string {
  const itens = Array.from({ length: o.itens ?? 1 }, (_, i) => item(i + 1, o)).join('');
  const dups = Array.from(
    { length: o.duplicatas ?? 0 },
    (_, i) =>
      `<dup><nDup>${String(i + 1).padStart(3, '0')}</nDup><dVenc>2027-01-15</dVenc><vDup>10.00</vDup></dup>`
  ).join('');
  const vols = Array.from(
    { length: o.volumes ?? 0 },
    (_, i) =>
      `<vol><qVol>${i + 1}</qVol><esp>ESPECIE${i + 1}</esp><pesoL>1.000</pesoL><pesoB>2.000</pesoB></vol>`
  ).join('');
  const prot =
    o.comProtocolo === false
      ? ''
      : `<protNFe versao="4.00"><infProt><tpAmb>${o.tpAmb ?? 1}</tpAmb><chNFe>${CHAVE}</chNFe><dhRecbto>2026-12-15T09:41:44-03:00</dhRecbto><nProt>127260000000001</nProt><cStat>100</cStat></infProt></protNFe>`;
  return `<nfeProc versao="4.00"><NFe><infNFe Id="NFe${CHAVE}" versao="4.00"><ide><natOp>Venda de munição</natOp><mod>55</mod><serie>1</serie><nNF>4</nNF><dhEmi>2026-12-15T09:41:20-03:00</dhEmi><tpNF>1</tpNF><tpEmis>1</tpEmis><tpAmb>${
    o.tpAmb ?? 1
  }</tpAmb></ide><emit><CNPJ>11222333000181</CNPJ><xNome>Loja &amp; Teste Ltda</xNome><enderEmit><xLgr>Rua Um</xLgr><nro>10</nro><xCpl>Loja B</xCpl><xBairro>Centro</xBairro><xMun>Maceió</xMun><UF>AL</UF><CEP>57020000</CEP></enderEmit><IE>240000000</IE><IEST>110000001</IEST><IM>998877</IM><CRT>3</CRT></emit><dest><CNPJ>99888777000161</CNPJ><xNome>Clube de Teste</xNome><enderDest><xLgr>Rua Dois</xLgr><nro>20</nro><xCpl>Galpão 3</xCpl><xBairro>Centro</xBairro><xMun>Maceió</xMun><UF>AL</UF><CEP>57020001</CEP></enderDest></dest>${itens}<total><ICMSTot><vBC>650.00</vBC><vICMS>78.00</vICMS><vFCPUFDest>0.00</vFCPUFDest>${
    o.difal ? `<vICMSUFDest>${o.difal}</vICMSUFDest>` : ''
  }${o.fcp ? `<vFCP>${o.fcp}</vFCP>` : ''}<vBCST>0.00</vBCST><vST>0.00</vST><vProd>700.00</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vIPI>0.00</vIPI><vOutro>0.00</vOutro><vNF>700.00</vNF></ICMSTot>${
    o.comIssqn ? '<ISSQNtot><vServ>55.55</vServ><vBC>55.55</vBC><vISS>2.78</vISS></ISSQNtot>' : ''
  }${o.comIs ? '<ISTot><vIS>21.00</vIS></ISTot>' : ''}<IBSCBSTot><vBCIBSCBS>611.11</vBCIBSCBS><gIBS><gIBSUF><vIBSUF>0.61</vIBSUF></gIBSUF><gIBSMun><vIBSMun>0.00</vIBSMun></gIBSMun><vIBS>0.61</vIBS></gIBS><gCBS><vCBS>5.50</vCBS></gCBS></IBSCBSTot></total><transp><modFrete>9</modFrete>${vols}</transp>${
    dups ? `<cobr>${dups}</cobr>` : ''
  }<pag><detPag><tPag>${o.tPag ?? '17'}</tPag><vPag>700.00</vPag></detPag></pag>${
    o.infCpl ? `<infAdic><infCpl>${o.infCpl}</infCpl></infAdic>` : ''
  }</infNFe></NFe>${prot}</nfeProc>`;
}
