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
for (const j of lido.julgados) console.log(`- ${j.processo} | ${j.classe} | ${j.relator} | ${j.dataJulgamento} | id ${j.id}\n  citação: ${j.citacaoOficial || "(sem citação)"}`);
const comCitacao = lido.julgados.filter((j) => j.citacaoOficial).length;
console.log(`Citações oficiais vindas na própria busca: ${comCitacao} de ${lido.julgados.length}`);
if (comCitacao === 0) {
  console.error("FALHOU: nenhuma citação oficial encontrada na página de resultados.");
  process.exit(1);
}
const primeiro = lido.julgados[0];
console.log("\nCampos do 1º resultado:", JSON.stringify({ ...primeiro, ementa: primeiro?.ementa.slice(0, 150) }, null, 1));
console.log("Tamanho das ementas na lista:", lido.julgados.map((j) => j.ementa.length).join(", "));
if (!primeiro?.id) {
  console.error("FALHOU: nenhum julgado com id.");
  process.exit(1);
}
const c = new ClienteTJTO(fetch, 100);
const pausa = (s) => new Promise((r) => setTimeout(r, s * 1000));
const e = await c.ementa(primeiro.id);
console.log(`\nEmenta (${e.ementa.length} caracteres): ${e.ementa.slice(0, 300)}...`);
console.log(`Citação (ementa.php): ${e.citacao}`);
const igual = e.citacao.replace(/\s+/g, " ") === primeiro.citacaoOficial.replace(/\s+/g, " ");
console.log(`Citação da busca = citação da ementa.php? ${igual ? "SIM" : "NÃO"}`);
if (!igual) {
  console.error("FALHOU: a citação da busca difere da citação da ementa.php.");
  process.exit(1);
}
const t = await c.inteiroTeor(primeiro.id);
console.log(`\nInteiro teor: ${t.length} caracteres. Início: ${t.slice(0, 200)}...`);

await pausa(30);
// Filtros (4ª e última consulta, para não acionar o bloqueio do portal): sentenças de
// 1º grau, busca pelo número do processo não é feita aqui (conferida em 05/12/2026: funciona).
const filtrada = await c.buscar({ termo, tipo: "sentencas", instancia: "1", dataInicio: "01/01/2025", dataFim: "30/06/2025", ordenacao: "recentes", porPagina: 3 });
console.log(`\nFiltro (sentenças, 1º grau, 1º sem. 2025): total ${filtrada.total}`);
for (const j of filtrada.julgados) console.log(`- ${j.processo} | ${j.classe} | ${j.dataJulgamento} | ${j.competencia}`);
const foraDoPeriodo = filtrada.julgados.filter((j) => !/\/2025$/.test(j.dataJulgamento));
if (foraDoPeriodo.length) console.warn("ATENÇÃO: há resultados fora do período pedido.");
console.log("\nOK: busca, ementa, inteiro teor e filtros funcionaram.");

