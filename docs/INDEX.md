# Documentação técnica do Ritmo

Escolha a linha da tarefa. Cada ficha aponta para o código e os testes. Use o [README](../README.md) para instalação e exemplos de uso.

Para revisar ou retomar a implementação de Treinos em sessões separadas, use o [plano de Treinos](PLANO-TREINOS.md).
Para retomar a Biblioteca, consulte o [plano e o registro de passagem](PLANO-BIBLIOTECA.md#registro-de-passagem).

| Se a tarefa envolve | Leia |
| --- | --- |
| Login, cadastro, sessão ou acesso entre contas | [Autenticação](features/autenticacao.md) |
| Entrada, Hoje, consulta por data, criação, esforço, refinamento, reagendamento, conclusão ou cancelamento | [Tarefas](features/tarefas.md) |
| Importar JSON ou integrar criação em lote | [Importação](features/importacao.md), [API](API.md#post-apitasks) |
| Pontos, resumo do dia, Semana, Mês, Ano, filtros ou cache de período | [Agenda e pontuação](features/agenda-pontuacao.md) |
| Cadastro, exclusão ou atribuição de categoria | [Categorias](features/categorias.md) |
| Relatório por categoria ou exclusão de tarefa concluída | [Relatório por categoria](features/relatorio-categorias.md) |
| Lista de projetos, estado, conclusão, cancelamento, engavetamento ou exclusão | [Projetos](features/projetos.md) |
| Criar ou fechar marco de projeto, vincular ou mover tarefas | [Marcos de projeto](features/marcos-projeto.md) |
| Pista da tartaruga, contagem de tarefas ou tempo total estimado | [Progresso de projeto](features/progresso-projeto.md) |
| Básico que funciona, histórico, marcações ou notas diárias | [Hábitos](features/habitos.md) |
| Página anual de registros bons e ruins | [Marcos e feitos](features/marcos-e-feitos.md) |
| Estante pessoal, cadastro de obras, ciclos de leitura, histórico anual e releituras | [Biblioteca](features/biblioteca.md) |
| Prescrição e execução, biblioteca de exercícios, calendário esportivo, perfil, planejamento, avaliações, métricas de evolução e integração com agenda, projetos e hábitos | [Treinos](features/treinos.md) |
| GIFs, metadados, licenças e galeria de revisão de exercícios | [Galeria de exercícios](features/treinos.md#galeria-de-revisão-dos-exercícios) |
| Entrevistas esportivas, prescrição pelo Codex e decisões de ajuste de treino | [Skill treinador-pessoal](../.agents/skills/treinador-pessoal/SKILL.md), [Terminal do Codex](features/treinos.md#terminal-do-codex) |
| Health check, CI, migrações no deploy ou validação de produção | [Deploy e saúde](features/deploy-saude.md) |
| Renovar `SUPABASE_ACCESS_TOKEN` e verificar as migrações em produção | [Renovar o token do Supabase](features/deploy-saude.md#renovar-o-token-do-supabase) |

| Referência | Quando abrir |
| --- | --- |
| [Arquitetura](ARCHITECTURE.md) | Fronteira cliente/servidor, estrutura de pastas, layout e estado compartilhado |
| [Banco](DATABASE.md) | Tabelas, relacionamentos, permissões, migrações e cascatas |
| [Regras de negócio](BUSINESS_RULES.md) | Datas, pontuação, encerramento, deleção e indicadores |
| [API](API.md) | Rotas HTTP e mapa das RPCs vigentes |
| [Componentes](COMPONENTS.md) | Formulários, modais, listas, relatórios e estilos |
| [Design System](../DESIGN_SYSTEM.md) | Temas, tokens, acessibilidade e padrões para novas telas |
| [Relatório do redesign](REDESIGN.md) | Alterações e validações da nova interface |
| [Convenções](CONVENTIONS.md) | Padrões do código, comandos de verificação e manutenção dos documentos |
| [Dependências](DEPENDENCIES.md) | Bibliotecas, serviços e nomes de variáveis de ambiente |
| [Changelog](CHANGELOG.md) | Mudanças verificáveis no histórico Git |
