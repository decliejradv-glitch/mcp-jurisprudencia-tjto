/** Formatação das respostas no layout do Padrão comum (cabeçalho, ficha de cada julgado, contagens). */
import { SINTAXE_PORTAL } from "./filtros.js";
import { resumir, resumoEmenta } from "./resumir.js";
import type { Contagens, Julgado, ResultadoBusca } from "./tjto.js";

export function formatarJulgado(j: Julgado, n: number, maxEmenta: number, modo: "completo" | "resumo" = "completo"): string {
  const linhas = [`### ${n}. Processo ${j.processo || "(sem número)"}`];
  const add = (rotulo: string, valor: string) => valor && linhas.push(`- **${rotulo}:** ${valor}`);
  // Ordem do Padrão comum (item 3); rótulos vazios são omitidos.
  add("Tribunal", "TJTO");
  add("Classe", j.classe);
  add("Tipo de julgamento", j.tipoJulgamento);
  add("Relator(a)", j.relator);
  add("Órgão julgador", j.orgaoJulgador);
  add("Competência", j.competencia);
  add("Assunto", j.assunto);
  add("Data do julgamento", j.dataJulgamento);
  add("Data de autuação", j.dataAutuacao);
  for (const [k, v] of Object.entries(j.outrosCampos)) add(k, v);
  linhas.push(
    j.citacaoOficial
      ? `- **Citação oficial (publicada pelo portal, transcrever literalmente):** ${j.citacaoOficial}`
      : "- **Citação oficial:** o portal não publicou citação para este documento (comum em sentenças e decisões monocráticas). Não monte uma.",
  );
  if (j.ementa) {
    const texto = modo === "resumo" ? resumoEmenta(j.ementa) : resumir(j.ementa, maxEmenta);
    linhas.push("", modo === "resumo" ? "Ementa (cabeçalho e parte final, como publicadas no portal):" : "Ementa, como publicada no portal:", `> ${texto.replace(/\n/g, "\n> ")}`, "");
  }
  add("Inteiro teor", j.linkInteiroTeor);
  add("Processo no e-Proc", j.linkProcesso);
  add("id (para as demais ferramentas)", j.id);
  return linhas.join("\n");
}

export function formatarBusca(r: ResultadoBusca, maxEmenta: number, modo: "completo" | "resumo" = "completo", filtros = "", temFiltros = false): string {
  const tempo =
    r.tempoMs != null ? `Consulta ao portal: ${(r.tempoMs / 1000).toFixed(1)} s.` : "Resultado reaproveitado de uma consulta recente (sem nova consulta ao portal).";
  const fecho = `Fonte: portal de jurisprudência do TJTO. Ver a busca no site: ${r.linkConsulta}${temFiltros ? " (o link abre só o termo; os filtros não vão no link)" : ""}`;
  if (!r.julgados.length) {
    return [
      `**Nenhum julgado encontrado** no portal do TJTO com esses critérios${r.total ? ` nesta página (total: ${r.total})` : ""}.`,
      tempo,
      filtros,
      SINTAXE_PORTAL,
      "Sugira à pessoa reformular (sinônimos ligados por espaço, que aqui é OU; menos filtros; outro tipo de documento). Não refaça a busca por conta própria.",
      fecho,
    ].filter(Boolean).join("\n");
  }
  const inicio = (r.pagina - 1) * r.porPagina + 1;
  const fim = inicio + r.julgados.length - 1;
  const totalPaginas = r.total ? Math.ceil(r.total / r.porPagina) : null;
  const cabecalho = [
    `**${r.total ?? "?"} julgado(s) encontrado(s)** no portal do TJTO. Mostrando ${inicio} a ${fim}` + (totalPaginas ? ` (página ${r.pagina} de ${totalPaginas}).` : "."),
    tempo,
    filtros,
    SINTAXE_PORTAL,
  ].filter(Boolean).join("\n");
  return [cabecalho, ...r.julgados.map((j, i) => formatarJulgado(j, inicio + i, maxEmenta, modo)), fecho].join("\n\n");
}

export function formatarContagens(c: Contagens): string {
  const grupos = Object.entries(c);
  if (!grupos.length) return "## Contagens\nO portal não trouxe contagens para esta busca.";
  const partes = ["## Contagens do portal para toda a busca (não só esta página)", "Os nomes abaixo são os exatos que o portal aceita nos filtros."];
  for (const [grupo, lista] of grupos) {
    const max = grupo === "Ano do julgamento" ? 30 : 15;
    const itens = lista.slice(0, max).map((x) => `${x.nome} (${x.quantidade})`).join("; ");
    partes.push(`- **${grupo}:** ${itens}${lista.length > max ? `; e mais ${lista.length - max}` : ""}`);
  }
  return partes.join("\n");
}
