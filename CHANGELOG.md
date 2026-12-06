# Changelog

Todas as mudanças relevantes deste projeto. Formato: [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Versionamento: [SemVer](https://semver.org/lang/pt-BR/).

## [0.5.0] - 2026-12-06

Padronização com o conector irmão [Jurisprudência Unificada CJF](https://github.com/decliejradv-glitch/mcp-jurisprudencia-unificada-cjf) (Padrão comum v1).

### Adicionado
- Ferramenta `verificar_citacao_tjto`: confere se um trecho aparece literalmente no julgado (ementa da busca recente ou `ementa.php`, depois inteiro teor). Ignora só acentos, maiúsculas, espaços, aspas e travessões. Informa onde achou e quais textos foram de fato conferidos; sem consulta disponível para o inteiro teor, responde "não confirmado".
- Prazo total de 45 s por chamada de ferramenta: o conector não começa uma consulta que não caiba no prazo (nem gasta o orçamento com ela) e corta a espera do portal no fim do prazo, com aviso.
- Cabeçalho no padrão: total e página; tempo da consulta; linha de termo e filtros; linha com a sintaxe do portal (espaço = OU).
- A linha de filtros mostra a data completada pelo conector quando só uma ponta do período é informada.
- Rótulo "Tribunal: TJTO" na ficha de cada julgado.
- Regras (e) zero resultados sem refazer a busca por conta própria, (g) verificar antes de pôr entre aspas e (h) erro, bloqueio ou limite, nas instruções e no lembrete de cada busca.
- Configuração por ambiente e pelas configurações da extensão: `TJTO_INTERVALO_MS`, `TJTO_ORCAMENTO`, `TJTO_JANELA_S`, `TJTO_PAUSA_BLOQUEIO_MIN`, `TJTO_TIMEOUT_S`, `TJTO_PRAZO_S` (padrões medidos no portal).
- `docs/ENGENHARIA_REVERSA.md` e este `CHANGELOG.md`.
- Testes offline com respostas reais do portal (busca, `ementa.php`, `documento.php`) e testes de verificação, cabeçalho, prazo, configuração e versão (39 testes).

### Alterado
- Ficha de cada julgado na ordem do padrão: dados, citação oficial, ementa, depois links e id.
- Fecho de toda busca: "Fonte: portal de jurisprudência do TJTO. Ver a busca no site: …".
- `obter_ementa_tjto` corta ementas muito longas mantendo começo e final (antes cortava só o final).
- Versão definida só no `package.json`; um teste falha se o `manifest.json` ou o `package-lock.json` divergirem.
- Teste real: 1 busca, 1 leitura e 1 verificação de citação (3 consultas), guardando as respostas brutas como artefato.
- README reorganizado nas seções do padrão, com Roteiro.

## [0.4.2] - 2026-12-06
### Alterado
- Fatos de fora do portal só em seção "Fora do portal (conhecimento do Claude, conferir)"; argumentos e estratégia só a pedido, em "Análise do Claude (não consta do portal)".

## [0.4.1] - 2026-12-06
### Alterado
- Regra "sem deduções" (nada de comarca tirada do número do processo, nem tendência não escrita nas ementas), também num lembrete no fim de cada busca.
- Termo exato pesquisado visível; o Claude não deve acrescentar palavras ao termo.

## [0.4.0] - 2026-12-06
### Adicionado
- Filtros do próprio portal: assunto, classe, competência, órgão julgador e relator/juiz.
- Contagens da busca inteira (por ano, competência, órgão, classe, assunto e relator).
- Modo resumo (cabeçalho e parte final da ementa).
- Tempo de cada consulta; aviso de que a busca por texto não entende negação.
- Linha "Filtros aplicados" ou "Sem filtros" no topo de cada resultado; filtros só a pedido.
### Corrigido
- Juiz(a) das Turmas Recursais aparece como relator.

## [0.3.0] - 2026-12-06 (não publicada; incorporada à 0.4.0)
### Adicionado
- Citação oficial extraída da própria página de resultados: uma consulta traz as citações de toda a página.
### Alterado
- Ementas longas mantêm começo e final, com aviso de que o corte é do conector.

## [0.2.1] - 2026-12-05
### Alterado
- Orçamento de 4 consultas a cada 2 minutos; pausa também em 403 e 429; tempo-limite de 20 s; máximo de 20 resultados por página; validação de datas.
### Removido
- Citação montada pelo conector: só a citação oficial publicada pelo portal.

## [0.2.0] - 2026-12-05
### Adicionado
- Fila com uma consulta por vez e pausa de 3 a 4 s; pausa de 10 minutos após bloqueio anti-robô; cache de 10 minutos ([issue #1](https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/issues/1)).
- Tabela "Onde funciona" no README.

## [0.1.0] - 2026-12-05
### Adicionado
- Primeira versão: `buscar_jurisprudencia_tjto`, `obter_ementa_tjto` e `obter_inteiro_teor_tjto`; instalador `.mcpb` gerado ao publicar uma Release; teste real semanal.

[0.5.0]: https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/compare/v0.4.2...v0.5.0
[0.4.2]: https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/compare/v0.2.1...v0.4.0
[0.2.1]: https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/releases/tag/v0.1.0
