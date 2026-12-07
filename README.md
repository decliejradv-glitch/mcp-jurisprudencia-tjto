# Jurisprudência TJTO para o Claude

> **Projeto independente e não oficial.** Não é mantido nem endossado pelo Tribunal de Justiça do Tocantins. Os dados vêm do portal público do tribunal (<https://jurisprudencia.tjto.jus.br/>); confira sempre o documento original antes de citar.

## O que faz

Conector (servidor MCP) que permite ao Claude pesquisar **acórdãos, decisões monocráticas e sentenças** no portal oficial de jurisprudência do TJTO, com a **citação oficial publicada pelo portal** em cada resultado. Depois de instalado, basta pedir em linguagem natural:

- "Pesquise no TJTO acórdãos sobre negativa de cobertura de plano de saúde julgados em 2025."
- "Traga a ementa completa do primeiro resultado."
- "Confira se este trecho está mesmo no acórdão antes de eu citar: '...'"
- "Leia o inteiro teor desse acórdão e mostre a fundamentação do relator."

Regras de precisão que o conector passa ao Claude, em toda resposta:

- Só o que o portal publicou. Citação, só a oficial, transcrita literalmente; o conector nunca monta, completa ou corrige citações.
- Sem deduções: nada de comarca tirada do número do processo, nem tendência ou "o tribunal entende" que não esteja escrito numa ementa.
- Filtros só quando você pede, e o termo pesquisado sem palavras acrescentadas. Cada resposta mostra no topo o termo e os filtros aplicados (ou "Sem filtros: busca em todo o portal").
- Conhecimento de fora do portal e análises do Claude só em seções separadas e rotuladas ("Fora do portal (conhecimento do Claude, conferir)" e "Análise do Claude (não consta do portal)").
- Antes de pôr um trecho entre aspas numa peça, conferir com `verificar_citacao_tjto`.

Este conector segue o mesmo padrão (nomes, layout de resposta, política de citação e regras) do conector irmão [Jurisprudência Unificada CJF](https://github.com/decliejradv-glitch/mcp-jurisprudencia-unificada-cjf), da Justiça Federal. Os dois podem ficar instalados ao mesmo tempo.

## Onde funciona

| Versão do Claude | Funciona? |
|---|---|
| Claude Desktop (Windows e Mac) | ✅ Sim, com o instalador |
| Claude Code (terminal, VS Code, JetBrains) | ✅ Sim, com a instalação manual |
| Outros programas compatíveis com MCP (ex.: Cursor) | ✅ Sim, com a instalação manual |
| claude.ai no navegador | ❌ Não |
| Aplicativo do Claude no celular (Android e iPhone) | ❌ Não |

Por quê: o conector roda **dentro do seu computador** e consulta o portal pela sua internet. O claude.ai e o aplicativo de celular só aceitam conectores remotos (hospedados num servidor), e o portal do TJTO recusa muitos acessos vindos de servidores na nuvem.

## Como instalar

### Instalador (Claude Desktop)

1. Instale o [Claude Desktop](https://claude.ai/download), se ainda não tiver.
2. Baixe **`mcp-jurisprudencia-tjto.mcpb`** na [última versão](https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/releases/latest).
3. No Claude Desktop: **Configurações → Extensões → Configurações avançadas → Instalar extensão…** e escolha o arquivo baixado. (No Mac, dois cliques no arquivo também funcionam. Arrastar o arquivo para a conversa não instala.)
4. Abra uma conversa nova e peça uma pesquisa no TJTO.

Para atualizar, instale o arquivo da versão nova por cima. Os ajustes avançados (pausa entre consultas, limite, prazos) ficam nas configurações da extensão; os padrões já são os medidos no portal.

### Manual (Claude Code e outros)

Requer Node.js 18 ou mais novo.

```bash
git clone https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto.git
cd mcp-jurisprudencia-tjto
npm install
npm run build
```

Claude Code: `claude mcp add jurisprudencia-tjto -- node /CAMINHO/COMPLETO/mcp-jurisprudencia-tjto/dist/index.js`

Claude Desktop (sem o instalador), em `claude_desktop_config.json`:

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

## Ferramentas

| Ferramenta | Para quê |
|---|---|
| `buscar_jurisprudencia_tjto` | Busca por termo, com filtros opcionais: tipo (acórdãos, decisões monocráticas, sentenças), instância, período de julgamento, número do processo, busca só na ementa, ordem, página e os filtros do próprio portal (assunto, classe, competência, órgão julgador, relator/juiz). Devolve, numa única consulta, a ficha de cada julgado (processo, tribunal, classe, tipo de julgamento, relator ou juiz, competência, assunto, datas), a **citação oficial**, a ementa e links. Opcional: `contagens` da busca inteira (por ano, órgão, classe, assunto e relator) e `modo: "resumo"` para varrer muitos resultados. |
| `obter_ementa_tjto` | Ementa completa e citação oficial de um julgado, para quando a ementa da busca vier cortada. |
| `obter_inteiro_teor_tjto` | Texto completo do julgado (relatório, voto, acórdão), em partes se for longo. |
| `verificar_citacao_tjto` | Confere se um trecho aparece literalmente no julgado: primeiro na ementa (a da busca recente, sem nova consulta, ou `ementa.php`), depois no inteiro teor. Ignora só acentos, maiúsculas, espaços, aspas e travessões; troca ou omissão de palavras reprova. Diz onde achou e quais textos foram de fato conferidos; se o limite de consultas impedir a leitura do inteiro teor, responde "não confirmado" e explica. |

Todas são somente leitura. Ementas longas vêm com o começo e o final (dispositivo, tese e valores) e um aviso de que o trecho do meio foi omitido **pelo conector**; o portal publica a ementa inteira.

## Dicas de busca

Sintaxe do próprio portal do TJTO (aparece também no topo de cada resposta):

- **Espaço entre palavras = OU.** `atraso voo` traz o que tem "atraso" ou "voo". (No portal do CJF é o contrário.)
- `E` exige todas: `dano E moral E bancário`.
- `NÃO` exclui: `voo NÃO internacional`.
- Aspas para frase exata: `"plano de saúde"`.
- A busca é por texto e não entende sentido nem negação: `"in re ipsa"` também traz julgados que dizem que o dano **não** é in re ipsa. Leia a ementa antes de classificar.
- O portal **não** oferece busca semântica nem "julgados similares". O conector não imita esses recursos (que existem no portal do CJF).

## Limites e cuidados

- **Bloqueio temporário (anti-robô).** O portal usa AWS WAF: depois de 4 a 7 consultas em poucos minutos, bloqueia o acesso por cerca de 10 minutos. O conector faz uma consulta por vez, com pausa de 3 a 4 s; limita as consultas a 4 a cada 2 minutos; e, se o portal bloquear, para de consultar por 10 minutos e informa o horário de retorno. Nunca tenta burlar a proteção. Detalhes na [issue #1](https://github.com/decliejradv-glitch/mcp-jurisprudencia-tjto/issues/1) e em [docs/ENGENHARIA_REVERSA.md](docs/ENGENHARIA_REVERSA.md).
- **Prazo.** Cada chamada tem prazo total de 45 s (o Claude desiste por volta de 60 s). Se o prazo acabar, o conector avisa o que ficou sem conferir.
- **Prefira uma busca bem formulada** a várias parecidas.
- **Citação oficial.** Sentenças e decisões monocráticas costumam vir sem citação oficial; nesses casos o conector diz isso e não monta uma.
- **Formato do portal.** Não há API pública; o conector lê as páginas do site. Se o tribunal mudar o layout, a busca pode parar até uma atualização (o teste semanal avisa).
- **Inteiro teor.** Vem da página HTML do portal e não substitui o documento oficial assinado.

## Para desenvolvedores

```bash
npm test            # testes offline (sem acessar o portal)
npm run teste-real  # 1 busca, 1 leitura e 1 verificação de citação no portal de verdade
npm run pacote      # gera o instalador mcp-jurisprudencia-tjto.mcpb
```

- Como o portal funciona, medições do bloqueio e decisões de projeto: [docs/ENGENHARIA_REVERSA.md](docs/ENGENHARIA_REVERSA.md). Histórico: [CHANGELOG.md](CHANGELOG.md).
- A versão fica só no `package.json`; um teste falha se o `manifest.json` divergir.
- Ajustes por variável de ambiente (padrões entre parênteses): `TJTO_INTERVALO_MS` (3000), `TJTO_ORCAMENTO` (4), `TJTO_JANELA_S` (120), `TJTO_PAUSA_BLOQUEIO_MIN` (10), `TJTO_TIMEOUT_S` (20), `TJTO_PRAZO_S` (45).
- GitHub Actions: testes a cada push e pull request; teste no portal real toda segunda às 9h (Brasília) e sob demanda, guardando as respostas brutas como artefato; ao publicar uma Release (tag `vX.Y.Z`), o instalador é gerado e anexado sozinho.

## Roteiro

- **Próxima atualização: limite de consultas atingido em sequência.** Em uso real (07/12/2026), duas chamadas seguidas com um `id` (leitura de ementa ou verificação de citação) receberam, com 1 segundo de diferença, o aviso do limite de 4 consultas a cada 2 minutos ("Tente de novo em 79 segundos" e depois "em 78 segundos"). O limite protegeu contra o bloqueio do portal, como previsto, mas o Claude chamou de novo logo após o primeiro aviso, contra a regra (h). A investigar: (1) reforçar a regra de não insistir após o aviso; (2) leitura ou verificação de vários julgados numa só chamada, para gastar menos consultas; (3) se a espera couber no prazo da chamada, esperar em vez de recusar.
- **Próxima atualização: conferência das citações antes de entregar.** Em testes reais (06 e 07/12/2026), o Claude copiou a data ou o horário de uma citação oficial do julgado vizinho na lista (ex.: "julgado em 24/07/2024" no lugar de "14/08/2024"). O conector entrega a citação certa; o erro é na cópia. Plano: o Claude confere cada citação da resposta contra a oficial antes de entregar (`verificar_citacao_tjto` aceitando vários itens de uma vez, sem nova consulta ao portal para julgados da busca recente) e, se achar erro, corrige no próprio lugar, sem deixar a versão errada.
- Fixtures offline com respostas reais salvas do portal, renovadas pelo teste semanal.
- Avaliar campos extras do JSON de `ementa.php` para a ficha.
- Acompanhar o bloqueio do portal e recalibrar o limite de consultas, se mudar.

## Licença

MIT. Veja [LICENSE](LICENSE).
