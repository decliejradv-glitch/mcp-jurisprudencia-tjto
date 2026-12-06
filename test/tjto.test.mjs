import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lerResultados, montarFormulario, normalizarData, htmlParaTexto, ClienteTJTO } from "../dist/tjto.js";

const fixture = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

test("lê os julgados da página de resultados", () => {
  const r = lerResultados(fixture("resultados.html"), "acordaos");
  assert.equal(r.total, 1234);
  assert.equal(r.julgados.length, 2);
  const j = r.julgados[0];
  assert.equal(j.id, "a1b2c3d4-0000-1111-2222-333344445555");
  assert.equal(j.processo, "0001234-56.2023.8.27.2729");
  assert.equal(j.classe, "APELAÇÃO CÍVEL");
  assert.equal(j.relator, "JOÃO DA SILVA");
  assert.equal(j.competencia, "1ª TURMA DA 2ª CÂMARA CÍVEL");
  assert.equal(j.dataJulgamento, "15/08/2023");
  assert.match(j.ementa, /^EMENTA: APELAÇÃO CÍVEL\. DANO MORAL\. Negativação/);
  assert.match(j.ementa, /provido\.\nI\. CASO EM EXAME$/);
  assert.doesNotMatch(j.ementa, /juntado aos autos/);
  assert.equal(j.citacaoOficial, "(TJTO , Apelação Cível, 0001234-56.2023.8.27.2729, Rel. JOÃO DA SILVA , julgado em 15/08/2023, juntado aos autos em 20/08/2023 10:00:00)");
  assert.equal(r.julgados[1].citacaoOficial, "");
  assert.equal(j.linkInteiroTeor, "https://jurisprudencia.tjto.jus.br/documento.php?uuid=a1b2c3d4-0000-1111-2222-333344445555");
  assert.match(j.linkProcesso, /eproc2\.tjto/);
  const k = r.julgados[1];
  assert.equal(k.id, "ffffeeee-0000-1111-2222-333344445555");
  assert.equal(k.relator, "MARIA SOUZA");
});

test("usa a contagem da aba do tipo pedido", () => {
  assert.equal(lerResultados(fixture("resultados.html"), "sentencas").total, 7);
});

test("busca vazia é reconhecida; página estranha não", () => {
  const r = lerResultados(fixture("vazio.html"));
  assert.equal(r.total, 0);
  assert.equal(r.julgados.length, 0);
  assert.equal(lerResultados("<html><body>Manutenção</body></html>"), null);
});

test("monta o formulário como o site", () => {
  const f = montarFormulario({ termo: "dano moral", tipo: "sentencas", instancia: "1", dataInicio: "2024-01-05", pagina: 3, porPagina: 20, somenteEmenta: true, ordenacao: "recentes" });
  assert.equal(f.get("q"), "dano moral");
  assert.equal(f.get("type_minuta_selected"), "3");
  assert.equal(f.get("tip_criterio_inst"), "1");
  assert.equal(f.get("tip_criterio_data"), "DESC");
  assert.equal(f.get("start"), "40");
  assert.equal(f.get("rows"), "20");
  assert.equal(f.get("tempo_julgados"), "pers");
  assert.equal(f.get("dat_jul_ini"), "05/01/2024");
  assert.equal(f.get("soementa"), "on");
  const g = montarFormulario({ termo: "x" });
  assert.equal(g.get("tempo_julgados"), "");
  assert.equal(g.get("tip_criterio_inst"), "");
  assert.equal(g.has("soementa"), false);
});

test("normaliza datas", () => {
  assert.equal(normalizarData("5/1/2024"), "05/01/2024");
  assert.equal(normalizarData("2024-12-31"), "31/12/2024");
  assert.throws(() => normalizarData("ontem"));
});

test("html para texto", () => {
  const t = htmlParaTexto("<html><head><style>x{}</style></head><body><p>Um</p><p>Dois<br>Três</p><script>1</script></body></html>");
  assert.equal(t, "Um\nDois\nTrês");
});

function fakeFetch(respostas) {
  const chamadas = [];
  const f = async (url, init) => {
    chamadas.push({ url, init });
    const r = respostas.shift();
    return new Response(r.body, { status: r.status ?? 200, headers: r.headers ?? { "content-type": "text/html; charset=utf-8" } });
  };
  f.chamadas = chamadas;
  return f;
}

test("cliente: busca envia POST com user agent de navegador e usa cache", async () => {
  const f = fakeFetch([{ body: fixture("resultados.html") }]);
  const c = new ClienteTJTO(f);
  const r1 = await c.buscar({ termo: "dano moral" });
  const r2 = await c.buscar({ termo: "dano moral" });
  assert.equal(r1.julgados.length, 2);
  assert.deepEqual(r1.julgados, r2.julgados);
  assert.ok(typeof r1.tempoMs === "number");
  assert.equal(r2.tempoMs, undefined);
  assert.equal(f.chamadas.length, 1);
  assert.equal(f.chamadas[0].init.method, "POST");
  assert.match(f.chamadas[0].url, /consulta\.php$/);
  assert.match(f.chamadas[0].init.headers["User-Agent"], /Mozilla/);
});

test("cliente: avisa sobre verificação anti-robô", async () => {
  const c = new ClienteTJTO(fakeFetch([{ body: "", status: 202 }]));
  await assert.rejects(c.buscar({ termo: "x" }), /anti-robô/);
});

test("cliente: ementa em JSON e decodificação ISO-8859-1", async () => {
  const json = JSON.stringify({ response: { docs: [{ ementa: "<p>EMENTA: Teste.</p>", rodape_ementa: "(TJTO, Apelação Cível, 0001, Rel. FULANO, julgado em 01/01/2024)" }] } });
  const latin1 = Buffer.from("<html><body><p>" + "Acórdão ".repeat(40) + "</p></body></html>", "latin1");
  const c = new ClienteTJTO(fakeFetch([
    { body: json, headers: { "content-type": "application/json" } },
    { body: latin1, headers: { "content-type": "text/html; charset=ISO-8859-1" } },
  ]));
  const e = await c.ementa("abc12345");
  assert.equal(e.ementa, "EMENTA: Teste.");
  assert.match(e.citacao, /Rel\. FULANO/);
  const t = await c.inteiroTeor("abc12345");
  assert.match(t, /^Acórdão Acórdão/);
});

test("cliente: depois do bloqueio não insiste no portal", async () => {
  const f = fakeFetch([{ body: "", status: 202 }]);
  const c = new ClienteTJTO(f);
  await assert.rejects(c.buscar({ termo: "x" }), /anti-robô/);
  await assert.rejects(c.buscar({ termo: "y" }), /não vai consultar o portal até as \d\d:\d\d/);
  assert.equal(f.chamadas.length, 1);
  assert.ok(c.bloqueioAte());
});

test("cliente: pedidos simultâneos saem um de cada vez, com pausa", async () => {
  const json = (t) => ({ body: JSON.stringify({ response: { docs: [{ ementa: t }] } }), headers: { "content-type": "application/json" } });
  const horas = [];
  const base = fakeFetch([json("A"), json("B")]);
  const f = async (...a) => { horas.push(Date.now()); return base(...a); };
  const c = new ClienteTJTO(f);
  const [a, b] = await Promise.all([c.ementa("id-aaaaaaaa"), c.ementa("id-bbbbbbbb")]);
  assert.equal(a.ementa, "A");
  assert.equal(b.ementa, "B");
  assert.ok(horas[1] - horas[0] >= 2900, `intervalo foi ${horas[1] - horas[0]} ms`);
});

test("datas: recusa impossíveis e invertidas; completa a ponta que falta", () => {
  assert.throws(() => normalizarData("31/02/2025"), /inexistente/);
  assert.throws(() => montarFormulario({ termo: "x", dataInicio: "10/05/2025", dataFim: "01/05/2025" }), /posterior/);
  const so_inicio = montarFormulario({ termo: "x", dataInicio: "01/01/2025" });
  assert.match(so_inicio.get("dat_jul_fim"), /^\d\d\/\d\d\/\d{4}$/);
  const so_fim = montarFormulario({ termo: "x", dataFim: "01/01/2025" });
  assert.equal(so_fim.get("dat_jul_ini"), "01/01/1900");
  assert.equal(montarFormulario({ termo: "x", porPagina: 50 }).get("rows"), "20");
});

test("cliente: acesso negado (403) também ativa a pausa", async () => {
  const f = fakeFetch([{ body: "Forbidden", status: 403 }]);
  const c = new ClienteTJTO(f);
  await assert.rejects(c.buscar({ termo: "x" }), /bloqueou as consultas temporariamente/);
  await assert.rejects(c.buscar({ termo: "y" }), /não vai consultar o portal/);
  assert.equal(f.chamadas.length, 1);
});

test("cliente: portal lento vira mensagem clara", async () => {
  const f = async () => { const e = new Error("t"); e.name = "TimeoutError"; throw e; };
  await assert.rejects(new ClienteTJTO(f).buscar({ termo: "x" }), /demorou mais de 20 segundos/);
});

test("cliente: orçamento de consultas avisa antes de estourar", async () => {
  const json = { body: JSON.stringify({ response: { docs: [{ ementa: "E" }] } }), headers: { "content-type": "application/json" } };
  const f = fakeFetch([json, json, json]);
  const c = new ClienteTJTO(f, 2);
  await c.ementa("id-1aaaaaaa");
  await c.ementa("id-2aaaaaaa");
  await assert.rejects(c.ementa("id-3aaaaaaa"), /limita as consultas a 2 a cada 2 minutos/);
  assert.equal(f.chamadas.length, 2);
});

test("resumir mantém começo e final da ementa e diz que o conector cortou", async () => {
  const { resumir } = await import("../dist/resumir.js");
  const t = "A".repeat(3000) + "MEIO".repeat(1000) + "DISPOSITIVO: R$ 4.000,00";
  const r = resumir(t, 1000);
  assert.ok(r.startsWith("AAA"));
  assert.ok(r.endsWith("DISPOSITIVO: R$ 4.000,00"));
  assert.match(r, /omitidos pelo conector/);
  assert.equal(resumir("curta", 1000), "curta");
});

test("resumoEmenta pega cabeçalho e dispositivo", async () => {
  const { resumoEmenta } = await import("../dist/resumir.js");
  const t = "EMENTA. DIREITO DO CONSUMIDOR. ATRASO DE VOO.\nI. CASO EM EXAME\n" + "x ".repeat(2000) + "\nIV. DISPOSITIVO E TESE\n6. Recurso parcialmente provido para reduzir a indenização a R$ 4.000,00.";
  const r = resumoEmenta(t);
  assert.ok(r.startsWith("EMENTA. DIREITO DO CONSUMIDOR. ATRASO DE VOO."));
  assert.match(r, /IV\. DISPOSITIVO E TESE\n6\. Recurso parcialmente provido para reduzir a indenização a R\$ 4\.000,00\.$/);
  assert.match(r, /omitido pelo conector/);
  assert.ok(r.length < 1000);
});

test("contagens do portal (facetas), sem duplicar e somando meses por ano", async () => {
  const { lerContagens } = await import("../dist/tjto.js");
  const c = lerContagens(fixture("resultados.html"));
  assert.deepEqual(c["Competência"], [{ nome: "TURMAS RECURSAIS", quantidade: 126 }, { nome: "TURMAS DAS CAMARAS CIVEIS", quantidade: 118 }]);
  assert.deepEqual(c["Assunto"], [{ nome: "Atraso de vôo", quantidade: 35 }]);
  assert.deepEqual(c["Ano do julgamento"], [{ nome: "2026", quantidade: 27 }, { nome: "2025", quantidade: 4 }]);
});

test("filtros do portal entram no formulário com o nome exato", () => {
  const f = montarFormulario({ termo: "x", assuntos: ["Atraso de vôo"], competencias: ["TURMAS RECURSAIS"], orgaosJulgadores: ["SEC. 2ª TURMA RECURSAL"], classes: ["Recurso Inominado Cível"], magistrados: ["CIRO ROSA DE OLIVEIRA"] });
  assert.equal(f.get("fq_assuntos[Atraso de vôo]"), "on");
  assert.equal(f.get("fq_competencia[TURMAS RECURSAIS]"), "on");
  assert.equal(f.get("fq_orgao_colegiado[SEC. 2ª TURMA RECURSAL]"), "on");
  assert.equal(f.get("fq_classe[Recurso Inominado Cível]"), "on");
  assert.equal(f.get("fq_magistrado[CIRO ROSA DE OLIVEIRA]"), "on");
});

test("descreverFiltros: busca genérica diz que não há filtros", async () => {
  const { descreverFiltros } = await import("../dist/filtros.js");
  assert.equal(descreverFiltros({ tipo: "acordaos", instancia: "todas", somente_ementa: false }), "Sem termo de pesquisa. Tipo: acórdãos. Sem filtros: busca em todo o portal.");
});

test("descreverFiltros: lista cada filtro aplicado", async () => {
  const { descreverFiltros } = await import("../dist/filtros.js");
  const t = descreverFiltros({ tipo: "sentencas", instancia: "1", data_inicio: "01/01/2024", competencias: ["TURMAS RECURSAIS"], somente_ementa: true });
  assert.match(t, /Tipo: sentenças/);
  assert.match(t, /1º grau/);
  assert.match(t, /de 01\/01\/2024/);
  assert.match(t, /competência: TURMAS RECURSAIS/);
  assert.match(t, /só na ementa/);
  assert.match(t, /refaça a busca sem ele/);
});

test("descreverFiltros mostra o termo exato e o lembrete proíbe deduções", async () => {
  const { descreverFiltros, LEMBRETE_RESPOSTA } = await import("../dist/filtros.js");
  assert.match(descreverFiltros({ termo: "atraso E voo" }), /^Termo pesquisado: atraso E voo\. Tipo: acórdãos\. Sem filtros/);
  assert.match(LEMBRETE_RESPOSTA, /SEM DEDUÇÕES/);
  assert.match(LEMBRETE_RESPOSTA, /número do processo/);
});

test("lembrete separa fatos de fora do portal e análise do Claude", async () => {
  const { LEMBRETE_RESPOSTA } = await import("../dist/filtros.js");
  assert.match(LEMBRETE_RESPOSTA, /Fora do portal \(conhecimento do Claude, conferir\)/);
  assert.match(LEMBRETE_RESPOSTA, /Análise do Claude \(não consta do portal\)/);
});
