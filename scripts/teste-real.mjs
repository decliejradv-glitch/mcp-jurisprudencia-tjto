// DIAGNÓSTICO TEMPORÁRIO: formato das facetas (contagens) do portal.
import { montarFormulario, BASE } from "../dist/tjto.js";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";
const form = montarFormulario({ termo: "atraso E voo E dano", porPagina: 1 });
form.append("fq_competencia[TURMAS RECURSAIS]", "on");
const r = await fetch(`${BASE}/consulta.php`, { method: "POST", body: form.toString(), headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" } });
const html = (await r.text()).replace(/\s+/g, " ");
console.log("HTTP", r.status, html.length);
for (const k of ['name="fq_competencia[TURMAS RECURSAIS]"', 'name="fq_competencia[TURMAS DAS CAMARAS CIVEIS]"', 'fq_data_julgamento', 'fq_orgao_colegiado[SEC. 2ª TURMA RECURSAL]', 'fq_assuntos[Atraso de vôo]']) {
  const i = html.indexOf(k);
  console.log(`\n== ${k} @${i}\n${i < 0 ? "" : html.slice(Math.max(0, i - 500), i + 700)}`);
}
const m = html.match(/<li[^>]*type_minuta="1"[^>]*>.*?<\/li>/);
console.log("\n== ABA ACÓRDÃOS (com filtro TURMAS RECURSAIS):", m?.[0]);
const rel = [...html.matchAll(/<td class="align-top">\s*(Relator|Juiz)[^<]*<\/td>\s*<td>([^<]*)<\/td>/g)].map((x) => x[1] + ":" + x[2]);
console.log("relator/juiz no 1º resultado:", rel.slice(0, 3));
const comp = [...html.matchAll(/Competência<\/td>\s*<td>([^<]*)<\/td>/g)].map((x) => x[1]);
console.log("competência dos resultados:", comp);
