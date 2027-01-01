# Autenticação e sessão

**Objetivo.** Identificar a conta pessoal e isolar seus dados em todos os dispositivos.

**Fluxo e código.** [app/(workspace)/supabase.ts](<../../app/(workspace)/supabase.ts>) cria o cliente compartilhado. [app/(workspace)/workspace.tsx](<../../app/(workspace)/workspace.tsx>) concentra `Login`, `Ritmo` e `Workspace.signOut`. `Login` alterna cadastro (`signUp`, retorno para a origem da página) e acesso (`signInWithPassword`). Se o cadastro não retornar sessão, pede confirmação por e-mail. `Ritmo` observa `onAuthStateChange` e monta `Workspace` com a chave do usuário. Sair usa escopo local e remove o cache de pontos da conta no navegador.

**Dados e regras.** Supabase Auth gerencia `auth.users.id` e o e-mail da sessão exibido na barra lateral. O formulário exige e-mail e senha e aplica mínimo de 6 caracteres no cadastro. A autorização dos dados está em RLS e RPCs. [Permissões](../DATABASE.md#permissões)

**Dependências e impactos.** O [layout do workspace](<../../app/(workspace)/layout.tsx>) protege `/`, `/marcos-e-feitos`, `/treinos` e `/biblioteca` na interface. Mudanças na sessão afetam navegação, importação via Bearer e cache por usuário. Para configurar provedor e redirecionamento, veja o [README](../../README.md#configuração).

**Teste.** Com Supabase de teste, cadastre, confirme o e-mail se exigido, entre, recarregue as rotas do workspace, saia e entre com outra conta. [test/tasks.test.mjs](../../test/tasks.test.mjs) verifica isolamento SQL. [test/task-route.test.mjs](../../test/task-route.test.mjs) verifica falhas de sessão na API simulada.
