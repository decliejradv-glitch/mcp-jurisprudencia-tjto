# Engenharia reversa do portal de jurisprudência do TJTO

Como o conector conversa com <https://jurisprudencia.tjto.jus.br/>, o que foi medido no portal real e por que o conector é como é. O portal não tem API pública nem documentação; tudo aqui foi levantado a partir de projetos abertos e conferido no portal pelo teste real (GitHub Actions).

## Origem dos dados

O mapeamento inicial dos endpoints e campos veio de projetos abertos, sobretudo o [juscraper](https://github.com/jtrecenti/juscraper) (raspador do TJTO). Cada campo usado pelo conector foi depois conferido no portal real em 05 e 06/12/2026.

## Endpoints

### Busca: `POST /consulta.php`

Formulário (`application/x-www-form-urlencoded`), resposta HTML em UTF-8.

| Campo | Valores | Uso |
|---|---|---|
| `q` | texto | termo de busca (pode ser vazio se houver `numero_processo`) |
| `start` | número | deslocamento: `(página − 1) × rows` |
| `rows` | número | resultados por página (o conector usa até 20) |
| `type_minuta_selected` | `1` acórdãos, `2` decisões monocráticas, `3` sentenças | tipo de documento |
| `tip_criterio_inst` | vazio (todas), `1`, `2` | instância |
| `tip_criterio_data` | `RELEV`, `DESC`, `ASC` | ordenação |
| `numero_processo` | número CNJ | busca por processo |
| `tempo_julgados` | `pers` | ativa o período personalizado |
| `dat_jul_ini`, `dat_jul_fim` | `DD/MM/AAAA` | período de julgamento; **o portal só aplica com as duas datas** (o conector completa a ponta que faltar e mostra isso na linha de filtros) |
| `soementa` | `on` | procura o termo só na ementa |
| `fq_assuntos[NOME]`, `fq_classe[NOME]`, `fq_competencia[NOME]`, `fq_orgao_colegiado[NOME]`, `fq_magistrado[NOME]` | `on` | filtros do portal (facetas), pelo nome exato |
| `fq_data_julgamento` | `d(AAAA/MM)` | faceta por mês (o conector usa só para contar por ano) |

Leitura do HTML:

- Resultados: `.panel-document .container.align-self-center`; id em `data-id`; número do processo em `.label-processo`; tabela de pares rótulo/valor (`Classe`, `Tipo Julgamento`, `Assunto(s)`, `Competência`, `Relator` — ou `Juiz`/`Juíza` nas Turmas Recursais —, `Data Autuação`, `Data Julgamento`). A lista **não** traz órgão julgador por julgado, só a competência.
- Total: `li[type_minuta] .num_minuta` da aba do tipo pedido (número exato).
- Ementa: `div.content_ementa#content_<id>`.
- **Citação oficial:** no fim de cada ementa, em negrito: `<b>(TJTO , Classe, número, Rel. NOME , julgado em DD/MM/AAAA, juntado aos autos em DD/MM/AAAA HH:MM:SS)</b>`. Quando há relator para o acórdão, ela traz também `Relatora do Acórdão - NOME`. O conector separa esse `<b>` da ementa e o repassa sem alterar nada além de espaços. Conferido em 06/12/2026: 5 de 5 citações idênticas ao `rodape_ementa` da `ementa.php`. Sentenças e decisões monocráticas costumam vir sem citação.
- Facetas (contagens): `input.opt_add_filter` com `name="fq_<grupo>[NOME]"` e `label[for=id]` no formato `NOME (N)`. Cada valor aparece duas vezes (duas ordenações); o conector remove a duplicata.

### Ementa: `GET /ementa.php?id=<id>`

JSON no formato Solr: `response.docs[0]` com só três campos (conferido em 06/12/2026): `numero_processo` (só dígitos), `ementa` (HTML) e `rodape_ementa` (a citação oficial). Não aceita vários ids numa consulta. Não traz nenhum campo que a página de resultados não tenha; por isso a busca já basta para a ficha e para a citação.

### Inteiro teor: `GET /documento.php?uuid=<id>`

HTML em **ISO-8859-1** (a página de resultados é UTF-8). O conector decodifica pelo `charset` do cabeçalho e converte em texto corrido.

## Sintaxe de busca (testada)

- Espaço entre palavras = **OU**. `E` exige todas, `NÃO` (com acento) exclui, aspas = frase exata.
- Exemplos medidos: `dano moral E negativação` → 6.541 acórdãos (06/12/2026); `internato E medicina E vaga` → 29; `"internato médico" E edital` → 11; `internato E edital E aprovado` → 7.
- A busca é por texto: não entende sentido nem negação (`"in re ipsa"` também traz quem diz que o dano **não** é in re ipsa).
- Não há busca semântica nem "julgados similares" (diferente do portal do CJF). O conector não imita esses recursos.

## Proteção do portal (AWS WAF) e como reage

- Sem `User-Agent` de navegador, o portal responde **403**. Por isso o conector se apresenta com um User-Agent de navegador comum; não usa cookies, login nem outra forma de disfarce.
- Depois de **4 a 7 consultas em poucos minutos** do mesmo endereço, mesmo espaçadas, o AWS WAF passa a responder **202** (desafio JavaScript), **405** (CAPTCHA) ou **403**, às vezes com o cabeçalho `x-amzn-waf-action`. O bloqueio dura cerca de **10 minutos** e cada nova tentativa nesse período tende a prolongá-lo. Medições de 05 e 06/12/2026 no GitHub Actions e no computador do usuário; detalhes na [issue #1](https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/issues/1).
- O bloqueio é por endereço de internet e soma consultas de conversas diferentes feitas em sequência.
- Ambientes na nuvem com proxy (como o do Claude na web) não alcançam o portal; o GitHub Actions alcança.

## Decisões de projeto

| Decisão | Motivo |
|---|---|
| Uma consulta por vez, com 3 s + sorteio de até 1 s entre consultas | evitar rajadas, que acionam o WAF |
| Orçamento de 4 consultas a cada 2 minutos; ao estourar, responde na hora com o tempo de espera | o bloqueio veio a partir da 4ª–7ª consulta |
| Disjuntor: 10 min sem consultar após 202/405/403/`x-amzn-waf-action`; 2 min após 429 | insistir prolonga o bloqueio; nunca tentar contornar |
| Cache de 10 min (busca, ementa, documento; ~200 itens) | repetir uma consulta não gasta o orçamento |
| Tempo-limite de 20 s por consulta e prazo total de 45 s por chamada | o Claude desiste da ferramenta por volta de 60 s |
| Citação oficial tirada da própria busca | uma consulta traz as citações da página inteira, em vez de uma `ementa.php` por julgado |
| `verificar_citacao_tjto` usa primeiro a ementa da busca recente | 0 consulta extra quando o trecho está na ementa; só lê o inteiro teor se precisar |
| Nenhuma citação montada pelo conector | regra do projeto: só informação oficial e validada |
| Todos os parâmetros acima ajustáveis por variável de ambiente | permitir recalibrar sem nova versão, se o WAF mudar |

## Riscos

- **Mudança de layout** do portal (classes CSS, posição da citação, nomes dos campos): a busca pode parar. O teste real semanal (segunda, 9h de Brasília) falha e o GitHub avisa por e-mail; as respostas brutas ficam salvas como artefato para comparação.
- **Endurecimento do WAF** (bloqueio com menos consultas ou mais longo): recalibrar `TJTO_ORCAMENTO`, `TJTO_JANELA_S` e `TJTO_PAUSA_BLOQUEIO_MIN`.
- **Exigência de desafio JavaScript em toda consulta**: o conector deixaria de funcionar; ele não resolve desafios nem CAPTCHAs.
- **Dados do próprio portal**: a citação oficial pode trazer incoerências (ex.: juntada anterior ao julgamento). O conector repassa como publicado e não corrige.
