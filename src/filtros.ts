/** Descreve, em uma linha, as restrições que a busca aplicou, para a pessoa conferir. */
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

export function descreverFiltros(a: ArgsFiltros): string {
  const f: string[] = [];
  if (a.instancia && a.instancia !== "todas") f.push(`${a.instancia}º grau`);
  if (a.data_inicio || a.data_fim) f.push(`julgamento ${a.data_inicio ? `de ${a.data_inicio}` : ""}${a.data_inicio && a.data_fim ? " " : ""}${a.data_fim ? `até ${a.data_fim}` : ""}`);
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

/** Lembrete que vai no fim de cada resultado de busca, onde o modelo lê com certeza. */
export const LEMBRETE_RESPOSTA =
  "Regras do conector para a resposta: " +
  "(1) Informe à pessoa o termo pesquisado e os filtros (linha do topo). " +
  "(2) SEM DEDUÇÕES: afirme só o que está escrito acima. Não deduza comarca, origem, vara, valores, resultado ou qualquer dado a partir do número do processo ou de outro dado; se a informação não estiver escrita, diga que o portal não a traz. " +
  "(3) Não apresente tendências, padrões, médias ou \"o tribunal entende\" que não estejam escritos numa ementa: relate o que cada julgado diz, com a sua citação oficial. " +
  "(4) Citação: só a oficial, transcrita literalmente; nunca corrija dados da citação, mesmo que pareçam incoerentes. " +
  "(5) Nada de fora do portal apresentado como se fosse dele: fatos sobre partes ou instituições (ex.: natureza jurídica, esfera, competência), leis, temas ou precedentes que não estejam escritos nas ementas. Se a pessoa pedir algo assim, ponha em seção separada com o título \"Fora do portal (conhecimento do Claude, conferir)\". " +
  "(6) Argumentos, raciocínios \"a contrario\", distinções e estratégias para o caso da pessoa não estão no portal: só se ela pedir, e sempre sob o título \"Análise do Claude (não consta do portal)\", separados da transcrição do que cada julgado diz.";
