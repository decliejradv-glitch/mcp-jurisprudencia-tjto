# Jurisprudência TJTO para o Claude

Conector (servidor MCP) que permite ao Claude pesquisar **acórdãos, decisões monocráticas e sentenças** no portal oficial de jurisprudência do Tribunal de Justiça do Estado do Tocantins: <https://jurisprudencia.tjto.jus.br/>.

> Projeto independente e não oficial. Não é mantido nem endossado pelo TJTO. Os dados vêm do portal público do tribunal; confira sempre o documento original antes de citar.

## Onde funciona

| Versão do Claude | Funciona? |
|---|---|
| Claude Desktop (Windows e Mac) | ✅ Sim, com o instalador de dois cliques |
| Claude Code (terminal, VS Code, JetBrains) | ✅ Sim, com a instalação manual abaixo |
| Outros programas compatíveis com MCP (ex.: Cursor) | ✅ Sim, com a instalação manual abaixo |
| claude.ai no navegador | ❌ Não |
| Aplicativo do Claude no celular (Android e iPhone) | ❌ Não |

Por quê: este conector roda **dentro do seu computador**. O site claude.ai e o aplicativo de celular só aceitam conectores remotos (hospedados num servidor na internet), e esta versão não é remota.

## O que ele faz

Depois de instalado, basta pedir ao Claude em linguagem natural, por exemplo:

- "Pesquise no TJTO acórdãos sobre negativa de cobertura de plano de saúde julgados em 2025."
- "Traga a ementa completa e a citação do primeiro resultado."
- "Leia o inteiro teor desse acórdão e resuma a fundamentação do relator."

O Claude usa três ferramentas:

| Ferramenta | Para quê |
|---|---|
| `buscar_jurisprudencia_tjto` | Busca por termo, com filtros: tipo (acórdãos, decisões monocráticas, sentenças), instância, período de julgamento, número do processo, busca só na ementa, ordem, página e os **filtros do próprio portal** (assunto, classe, competência, órgão julgador, relator/juiz). Devolve, numa única consulta, processo, classe, relator ou juiz, competência, assunto, datas, a **citação oficial** publicada pelo portal, a ementa e links. Opcionalmente traz as **contagens** da busca inteira (por ano, órgão, classe, assunto e relator) e tem um **modo resumo** para varrer muitos resultados. Os filtros só são usados quando você pede; cada resposta mostra no topo quais filtros foram aplicados (ou "Sem filtros: busca em todo o portal") e o termo exato pesquisado. O conector instrui o Claude a não fazer deduções: nada de comarca tirada do número do processo, nem de tendências que não estejam escritas nas ementas. Conhecimento de fora do portal e análises do Claude só aparecem em seções separadas e rotuladas. |
| `obter_ementa_tjto` | Ementa completa e citação oficial de um julgado, para quando a ementa da busca vier cortada. O conector nunca monta citações: só repassa as publicadas pelo portal. |
| `obter_inteiro_teor_tjto` | Texto completo do julgado (relatório, voto, acórdão), em partes se for longo. |

**Dicas de busca** (regras do próprio portal). A busca é por texto e não entende negação: "in re ipsa" também traz julgados que dizem que o dano não é in re ipsa. espaço entre palavras significa "OU"; use `E` para exigir todas (`dano E moral E bancário`), `NÃO` para excluir e aspas para frase exata (`"plano de saúde"`).

## Como instalar (Claude Desktop) — o jeito mais fácil

1. Instale o [Claude Desktop](https://claude.ai/download) (Windows ou Mac), se ainda não tiver.
2. Baixe o arquivo **`mcp-jurisprudencia-tjto.mcpb`** na página de [Releases](../../releases) deste repositório.
3. Dê dois cliques no arquivo (ou, no Claude Desktop, vá em **Configurações → Extensões** e arraste o arquivo para lá) e clique em **Instalar**.
4. Abra uma conversa nova e peça uma pesquisa no TJTO.

Não é preciso instalar mais nada: o Claude Desktop já traz o que o conector precisa para rodar.

## Instalação manual (para quem já usa Node.js)

Requer Node.js 18 ou mais novo.

```bash
git clone https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto.git
cd mcp-jurisprudencia-tjto
npm install
npm run build
```

Depois, adicione ao arquivo de configuração do Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "jurisprudencia-tjto": {
      "command": "node",
      "args": ["/CAMINHO/COMPLETO/mcp-jurisprudencia-tjto/dist/index.js"]
    }
  }
}
```

No Claude Code: `claude mcp add jurisprudencia-tjto -- node /CAMINHO/COMPLETO/mcp-jurisprudencia-tjto/dist/index.js`

## Limites e cuidados

- **Roda no seu computador.** O conector acessa o portal a partir da sua internet. O portal do TJTO recusa acessos de muitos servidores na nuvem, por isso esta versão não é um conector remoto.
- **Bloqueio temporário (anti-robô).** O portal do TJTO tem uma proteção que, depois de várias consultas seguidas, bloqueia o acesso por cerca de 10 minutos. Na versão 0.1.0 isso acontecia depois de umas 4 consultas (uma busca e algumas ementas). Desde a versão 0.2.0 o conector: faz uma consulta por vez, com pausa de 3 a 4 segundos entre elas; limita as consultas a 4 a cada 2 minutos (nos testes, o portal bloqueou depois de 4 a 7 consultas em poucos minutos); e, se o portal bloquear, para de consultar por 10 minutos e informa o horário em que dá para tentar de novo (insistir só prolonga o bloqueio). O conector não tenta burlar a proteção. Detalhes: [issue #1](https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/issues/1).
- **Dica:** peça ao Claude uma busca bem específica (ex.: com "aspas", E, período e "só na ementa") em vez de várias buscas parecidas.
- **Formato do portal.** O portal não tem API pública; o conector lê as páginas do site. Se o tribunal mudar o layout, a busca pode parar de funcionar até uma atualização.
- **Inteiro teor.** O texto vem da página HTML do portal e não substitui o documento oficial assinado.

## Para desenvolvedores

```bash
npm test            # testes automáticos (sem acessar o portal)
npm run teste-real  # faz 1 busca, 1 ementa e 1 inteiro teor no portal de verdade
npm run pacote      # gera o instalador mcp-jurisprudencia-tjto.mcpb
```

Para publicar uma nova versão com instalador: no GitHub, crie uma Release ("Draft a new release", tag `vX.Y.Z`) e publique; o GitHub Actions gera o `.mcpb` e o anexa à Release sozinho.

Como o portal funciona (levantado a partir de projetos abertos como [juscraper](https://github.com/jtrecenti/juscraper)): a busca é `POST consulta.php` (campos `q`, `start`, `rows`, `type_minuta_selected`, `tip_criterio_inst`, `tip_criterio_data`, `numero_processo`, `tempo_julgados`, `dat_jul_ini`, `dat_jul_fim`, `soementa`); a ementa é `GET ementa.php?id=<id>` (JSON); o inteiro teor é `GET documento.php?uuid=<id>` (HTML).

## Licença

MIT. Veja [LICENSE](LICENSE).
