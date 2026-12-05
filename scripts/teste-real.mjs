// Teste com o portal de verdade: faz 1 busca, lê 1 ementa e 1 inteiro teor.
// Uso: npm run teste-real            (ou: npm run teste-real -- "termo da busca")
// Salva a página de resultados em test/fixtures/real-resultados.html para conferência.
import { writeFileSync } from "node:fs";
import { ClienteTJTO, montarFormulario, lerResultados, BASE } from "../dist/tjto.js";

const termo = process.argv[2] ?? "dano moral E negativação";
console.log(`Buscando "${termo}" no portal do TJTO...`);

const form = montarFormulario({ termo, porPagina: 5 });
const resp = await fetch(`${BASE}/consulta.php`, {
  method: "POST",
  body: form.toString(),
  headers: {
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
    "Accept-Language": "pt-BR,pt;q=0.9",
  },
});
console.log(`HTTP ${resp.status} ${resp.headers.get("content-type")}`);
const buf = Buffer.from(await resp.arrayBuffer());
writeFileSync(new URL("../test/fixtures/real-resultados.html", import.meta.url), buf);
const lido = lerResultados(buf.toString(/iso-8859-1/i.test(resp.headers.get("content-type") ?? "") ? "latin1" : "utf8"));
if (!lido) {
  console.error("FALHOU: a página não foi reconhecida como lista de resultados. Veja test/fixtures/real-resultados.html");
  process.exit(1);
}
console.log(`Total: ${lido.total}; nesta página: ${lido.julgados.length}`);
for (const j of lido.julgados) console.log(`- ${j.processo} | ${j.classe} | ${j.relator} | ${j.dataJulgamento} | id ${j.id}`);
const primeiro = lido.julgados[0];
console.log("\nCampos do 1º resultado:", JSON.stringify({ ...primeiro, ementa: primeiro?.ementa.slice(0, 150) }, null, 1));
console.log("Tamanho das ementas na lista:", lido.julgados.map((j) => j.ementa.length).join(", "));
if (!primeiro?.id) {
  console.error("FALHOU: nenhum julgado com id.");
  process.exit(1);
}
// Diagnóstico: busca só pelo número do processo, com o pedido cru (mostra o código HTTP).
{
  await new Promise((r) => setTimeout(r, 5000));
  const numero = primeiro.processo;
  for (const [rotulo, extra] of [["termo vazio", { q: "" }], ["número também no termo", { q: numero }]]) {
    const f = montarFormulario({ numeroProcesso: numero, porPagina: 3 });
    for (const [k, v] of Object.entries(extra)) f.set(k, v);
    const r = await fetch(`${BASE}/consulta.php`, {
      method: "POST",
      body: f.toString(),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
        "Accept-Language": "pt-BR,pt;q=0.9",
      },
    });
    const corpo = await r.text();
    const l = lerResultados(corpo);
    console.log(`DIAG número (${rotulo}): HTTP ${r.status}, waf=${r.headers.get("x-amzn-waf-action")}, total=${l?.total}, achou=${l?.julgados.some((j) => j.processo === numero)}, início="${corpo.slice(0, 120).replace(/\s+/g, " ")}"`);
    await new Promise((r) => setTimeout(r, 5000));
  }
}
const c = new ClienteTJTO(fetch, 100);
const pausa = (s) => new Promise((r) => setTimeout(r, s * 1000));
const e = await c.ementa(primeiro.id);
console.log(`\nEmenta (${e.ementa.length} caracteres): ${e.ementa.slice(0, 300)}...`);
console.log(`Citação: ${e.citacao}`);
const t = await c.inteiroTeor(primeiro.id);
console.log(`\nInteiro teor: ${t.length} caracteres. Início: ${t.slice(0, 200)}...`);

await pausa(45);
// Filtros: sentenças de 1º grau num período, ordenadas pelas mais recentes.
const filtrada = await c.buscar({ termo, tipo: "sentencas", instancia: "1", dataInicio: "01/01/2025", dataFim: "30/06/2025", ordenacao: "recentes", porPagina: 3 });
console.log(`\nFiltro (sentenças, 1º grau, 1º sem. 2025): total ${filtrada.total}`);
for (const j of filtrada.julgados) console.log(`- ${j.processo} | ${j.classe} | ${j.dataJulgamento} | ${j.competencia}`);
const foraDoPeriodo = filtrada.julgados.filter((j) => !/\/2025$/.test(j.dataJulgamento));
if (foraDoPeriodo.length) console.warn("ATENÇÃO: há resultados fora do período pedido.");
const monocraticas = await c.buscar({ termo, tipo: "decisoes_monocraticas", porPagina: 2 });
console.log(`Decisões monocráticas: total ${monocraticas.total}; ${monocraticas.julgados.map((j) => j.processo).join(", ")}`);

await pausa(45);
// Só a data inicial (o conector completa a final com hoje).
const soInicio = await c.buscar({ termo, dataInicio: "01/09/2026", porPagina: 3 });
console.log(`\nSó data inicial (desde 01/09/2026): total ${soInicio.total}; datas: ${soInicio.julgados.map((j) => j.dataJulgamento).join(", ")}`);

await pausa(45);
// Busca só pelo número do processo, com e sem pontuação.
const numero = primeiro.processo;
const comMascara = await c.buscar({ numeroProcesso: numero, porPagina: 3 });
console.log(`Número com pontuação (${numero}): total ${comMascara.total}; ${comMascara.julgados.map((j) => j.processo).join(", ")}`);
const soDigitos = await c.buscar({ numeroProcesso: numero.replace(/\D/g, ""), porPagina: 3 });
console.log(`Número só com dígitos: total ${soDigitos.total}; ${soDigitos.julgados.map((j) => j.processo).join(", ")}`);
if (!comMascara.julgados.some((j) => j.processo === numero)) console.warn("ATENÇÃO: a busca pelo número com pontuação não achou o processo.");
if (!soDigitos.julgados.some((j) => j.processo === numero)) console.warn("ATENÇÃO: a busca pelo número só com dígitos não achou o processo.");
console.log("\nOK: busca, ementa, inteiro teor e filtros funcionaram.");
