/** Descreve, em uma linha, as restrições que a busca aplicou, para a pessoa conferir. */
export interface ArgsFiltros {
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
  return f.length
    ? `Tipo: ${tipo}. **Filtros aplicados:** ${f.join("; ")}. Se a pessoa não pediu algum deles, refaça a busca sem ele.`
    : `Tipo: ${tipo}. Sem filtros: busca em todo o portal.`;
}
