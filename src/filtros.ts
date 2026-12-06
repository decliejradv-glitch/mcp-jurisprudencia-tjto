/** Textos fixos que acompanham toda busca: linha de filtros, sintaxe do portal e lembrete das regras. */
import { periodoEfetivo } from "./tjto.js";

export interface ArgsFiltros {
  termo?: string;
  tipo?: string;
  instancia?: string;
  data_inicio?: string;
  data_fim?: string;
  numero_processo?: string;
  somente_ementa?: boolean;
  assuntos?: string[];
  classes?: string[];
  competencias?: string[];
  orgaos_julgadores?: string[];
  magistrados?: string[];
}

const NOMES_TIPO: Record<string, string> = {
  acordaos: "acórdãos",
  decisoes_monocraticas: "decisões monocráticas",
  sentencas: "sentenças",
};

/** Linha de filtros: termo exato, tipo e cada restrição aplicada (inclusive a data completada pelo conector). */
export function descreverFiltros(a: ArgsFiltros): string {
  const f: string[] = [];
  if (a.instancia && a.instancia !== "todas") f.push(`${a.instancia}º grau`);
  if (a.data_inicio || a.data_fim) {
    const p = periodoEfetivo(a.data_inicio, a.data_fim);
    const marca = " (completada pelo conector, porque o portal exige as duas datas)";
    f.push(`julgamento de ${p.inicio}${p.completada === "inicio" ? marca : ""} até ${p.fim}${p.completada === "fim" ? marca : ""}`);
  }
  if (a.numero_processo) f.push(`processo ${a.numero_processo}`);
  if (a.somente_ementa) f.push("termo procurado só na ementa");
  const lista = (rotulo: string, v?: string[]) => v?.length && f.push(`${rotulo}: ${v.join(", ")}`);
  lista("assunto", a.assuntos);
  lista("classe", a.classes);
  lista("competência", a.competencias);
  lista("órgão julgador", a.orgaos_julgadores);
  lista("relator(a)", a.magistrados);
  const tipo = NOMES_TIPO[a.tipo ?? "acordaos"] ?? a.tipo;
  const termo = a.termo?.trim() ? `Termo pesquisado: ${a.termo.trim()}. ` : "Sem termo de pesquisa. ";
  return f.length
    ? `${termo}Tipo: ${tipo}. **Filtros aplicados:** ${f.join("; ")}. Se a pessoa não pediu algum deles, refaça a busca sem ele.`
    : `${termo}Tipo: ${tipo}. Sem filtros: busca em todo o portal.`;
}

/** Sintaxe do portal do TJTO, visível em toda resposta (no portal do CJF o espaço tem sentido oposto). */
export const SINTAXE_PORTAL =
  'Neste portal, espaço entre palavras = OU; use E para exigir todas, NÃO para excluir e aspas para frase exata.';

/** Lembrete que vai no fim de cada resultado de busca, onde o modelo lê com certeza (Padrão comum, item 6). */
export const LEMBRETE_RESPOSTA =
  "Regras do conector para a resposta: " +
  "(a) Use somente o que as ferramentas devolveram; não invente julgados, números, datas, relatores, valores ou teses. Citação: só a oficial, transcrita literalmente; nunca corrija dados da citação, mesmo que pareçam incoerentes. " +
  "(b) SEM DEDUÇÕES: não deduza comarca, vara, origem, valor ou resultado a partir do número do processo ou de qualquer outro dado; se a informação não estiver escrita, diga que o portal não a traz. Não afirme tendência, padrão, média ou \"o tribunal entende\" que não esteja escrito numa ementa: relate o que cada julgado diz, com a sua citação oficial. " +
  "(c) Filtros só a pedido; informe à pessoa a linha de termo e filtros do topo. " +
  "(d) Pesquise com as palavras da pessoa, sem acrescentar termos; para refinar, sugira. " +
  "(e) Zero resultados: diga que não houve resultado com esses critérios e sugira reformulações; não refaça buscas por conta própria. " +
  "(f) Nada de fora do portal apresentado como se fosse dele: fatos sobre partes ou instituições (ex.: natureza jurídica, esfera, competência), leis, temas ou precedentes que não estejam escritos nas ementas só em seção separada com o título \"Fora do portal (conhecimento do Claude, conferir)\". Argumentos, raciocínios \"a contrario\", distinções e estratégia para o caso da pessoa só se ela pedir, e sempre sob o título \"Análise do Claude (não consta do portal)\", separados do que cada julgado diz. " +
  "(g) Antes de pôr um trecho entre aspas numa peça, confira-o com verificar_citacao_tjto. " +
  "(h) Em erro, bloqueio ou limite: não insista nem invente; responda com o que já tem e informe o horário para tentar de novo.";
