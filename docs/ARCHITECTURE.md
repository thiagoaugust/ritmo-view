# Arquitetura

Ritmo é uma aplicação pessoal em Next.js App Router, React e TypeScript com CSS global. Supabase fornece Auth, Storage privado para capas e acesso ao PostgreSQL via PostgREST. A camada de dados combina RLS, restrições SQL e RPCs transacionais.

| Caminho | Responsabilidade |
| --- | --- |
| [app/layout.tsx](../app/layout.tsx) | Idioma `pt-BR`, metadados, Geist local, estilos globais e restauração da aparência antes da hidratação |
| [app/(workspace)/layout.tsx](<../app/(workspace)/layout.tsx>) | Layout compartilhado que monta `Ritmo` |
| [app/(workspace)/page.tsx](<../app/(workspace)/page.tsx>) | Rota `/`. `Home` retorna `null` e a interface vem do layout |
| [app/(workspace)/marcos-e-feitos/page.tsx](<../app/(workspace)/marcos-e-feitos/page.tsx>) | Rota `/marcos-e-feitos`, com metadados próprios e `Milestones` |
| [app/(workspace)/treinos/](<../app/(workspace)/treinos/>) | Rota `/treinos`, com visões esportivas, detalhe e registro da execução |
| [app/(workspace)/biblioteca/](<../app/(workspace)/biblioteca/>) | Rota `/biblioteca`, com estante, detalhes, sessões, metas e recortes de leitura |
| [app/(workspace)/workspace.tsx](<../app/(workspace)/workspace.tsx>) | Fronteira `"use client"`. Sessão, shell, navegação, estado e fluxos de tarefas, projetos, categorias, relatórios e registros |
| [app/(workspace)/supabase.ts](<../app/(workspace)/supabase.ts>) | Cliente Supabase compartilhado pela sessão do shell e pelas consultas de Treinos e Biblioteca |
| [app/(workspace)/](<../app/(workspace)/>) | Componentes de hábitos, progresso e modal usados pelo shell |
| [app/appearance-preferences.ts](../app/appearance-preferences.ts) | Opções de aparência locais ao navegador, inicialização antecipada e chaves do armazenamento |
| [app/](../app/) | Helpers puros `agenda.mjs`, `category-report.mjs` e `project-progress.ts` |
| [app/api/](../app/api/) | Route Handlers de importação e saúde |
| [supabase/migrations/](../supabase/migrations/) | Evolução ordenada do esquema, RLS, funções e triggers |
| [test/](../test/) e [.github/](../.github/) | Testes Node/PGlite, CI, deploy Vercel e verificação pós-deploy |

## Fluxos

- Tela autenticada → `Ritmo` observa a sessão → `Workspace` consulta `ritmo_snapshot` → cada visão renderiza o recorte ou consulta seus dados específicos. Hoje é a visão inicial em `/`. As visões nessa rota são estado React. Marcos e Feitos usa `Link`, `usePathname` e o contexto `MilestonePeriod`.
- `Workspace.refresh` carrega ao montar ou selecionar projeto. Em aba visível, foco, mudança de visibilidade ou timer disparam nova leitura após 60 s, fora de uma gravação. Um contador descarta respostas ultrapassadas.
- `Workspace.write` serializa gravações na interface, atualiza o snapshot e publica feedback. Hábitos e registros pessoais têm leitura e gravação próprias. Os relatórios consultam dados sob demanda e cancelam leituras obsoletas.
- Interface e clientes externos usam `POST /api/tasks` para importação. A rota encaminha as RPCs com a sessão do usuário. A interface usa o SDK diretamente para as demais operações. Veja [API](API.md), [banco](DATABASE.md) e [autenticação](features/autenticacao.md).
- [Treinos](features/treinos.md) usa a sessão do shell. A rota consulta as sessões por data, ID ou período via PostgREST e grava prescrições e execuções das três modalidades pela RPC transacional `ritmo_training`. Musculação e fortalecimento usam a mesma biblioteca e o mesmo histórico por exercício. Perfil e planejamento usam RPCs próprias e os dados ficam em memória na rota. O calendário cruza a prescrição com a disponibilidade vigente.
- Avaliações consulta as versões atuais de recuperação e entrevistas por data e carrega o detalhe selecionado. `ritmo_save_training_assessment` grava revisões e executa ajustes de treino junto com a decisão. `ritmo_training_context` reúne as leituras para um intervalo com paginação de treinos e recuperação.
- Evolução chama `ritmo_training_context` com `metrics_week` e `metrics_modality`. O banco agrega a semana em uma consulta somente de leitura sob RLS. O terminal instalado chama a mesma operação. O histórico completo por exercício reutiliza a consulta paginada da Biblioteca.
- Hoje e Consultar data usam a mesma consulta paginada de sessões da agenda esportiva, em uma leitura independente de `ritmo_snapshot`. O link por UUID abre `TrainingDetail`. O calendário lê as tarefas abertas da conta no período e compara os horários com as sessões do mesmo dia.
- [Biblioteca](features/biblioteca.md) usa a sessão do shell e chama [readAll](<../app/(workspace)/biblioteca/library-data.ts>) para carregar obras, ciclos, sessões e metadados de capas por ID e metas por ano, em páginas de 200 registros. A estante e os recortes estatísticos são derivados em memória a partir dos mesmos registros. Depois de gravar, o módulo consulta novamente as tabelas sob RLS. O shell consulta vínculos de tarefas e conquistas anuais na mesma sessão. A busca opcional por ISBN é feita pelo navegador na Open Library.
