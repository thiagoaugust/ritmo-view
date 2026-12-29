# Design System do Ritmo

O Ritmo usa índigo para orientar a próxima ação, superfícies neutras para separar áreas e uma marca em forma de pulso. A página Hoje começa pela próxima tarefa e pelo andamento do dia. A fila de tarefas vem antes das consultas de apoio em telas estreitas. Estados de prioridade, conclusão, atraso e cancelamento têm rótulos além da cor.

## Cores

| Papel | Token | Dia | Noite |
| --- | --- | --- | --- |
| Fundo | `--color-background` | `#F8F9FB` | `#101114` |
| Superfície | `--color-surface` | `#FFFFFF` | `#191B20` |
| Superfície elevada | `--color-surface-elevated` | `#FFFFFF` | `#22252B` |
| Barra lateral | `--color-sidebar` | `#F1F3F6` | `#14161A` |
| Texto principal | `--color-text` | `#18181B` | `#F4F4F5` |
| Texto secundário | `--color-secondary` | `#52525B` | `#B4B8C2` |
| Texto auxiliar | `--color-muted` | `#596579` | `#969BA6` |
| Borda de separação | `--color-border` | `#E4E7EC` | `#30343C` |
| Borda de controle | `--color-control-border` | `#7C8494` | `#747C8D` |
| Ação principal e foco | `--color-primary` | `#4F46E5` | `#A5B4FC` |
| Ação principal sob o ponteiro | `--color-primary-hover` | `#4338CA` | `#C7D2FE` |
| Sucesso | `--color-success` | `#137637` | `#4ADE80` |
| Atenção | `--color-warning` | `#89530B` | `#FBBF24` |
| Erro | `--color-danger` | `#BC2537` | `#F87171` |
| Informação e série de gráfico | `--color-info` | `#225E84` | `#8FCBF5` |

Use `--color-on-primary` e `--color-on-danger` para texto e ícones sobre os respectivos fundos fortes. Combine estados com a variante `-soft` para rótulos e sinalização discreta. A borda de controle delimita os campos e a marcação de conclusão. A borda de separação divide superfícies e linhas.

Os tokens ficam em [app/design-tokens.css](app/design-tokens.css). `light-dark()` resolve as cores via `color-scheme`, que também informa controles nativos como seletores e calendários. O script do [layout raiz](app/layout.tsx) restaura as opções no HTML inicial, antes da hidratação e da pintura. Automático acompanha mudanças no tema do sistema. A interface guarda tema, densidade e fonte em chaves independentes no navegador e sincroniza abas abertas. Caso o navegador bloqueie a gravação, a seleção vale na página atual.

## Tipografia e dimensões

Geist Sans variável é servida localmente pelo Next.js, com Segoe UI e fontes do sistema como alternativas. [Licença SIL OFL](app/fonts/OFL.txt)

| Uso | Token | Padrão |
| --- | --- | --- |
| Título principal e indicador | `--font-title` | 1,75 rem · 28 px |
| Título de página | `--font-page` | 1,5 rem · 24 px |
| Seção e título no modo foco | `--font-section` | 1,25 rem · 20 px |
| Corpo, tarefa e subtítulo | `--font-body` | 1 rem · 16 px |
| Botões e navegação | `--font-control` | 0,9375 rem · 15 px |
| Texto secundário e rótulo | `--font-small` | 0,875 rem · 14 px |
| Metadados e valores auxiliares | `--font-caption` | 0,8125 rem · 13 px, com mínimo de 12 px |

O corpo tem entrelinha de 1,5. Títulos usam pesos de 600 a 700, texto corrente usa 400 e tarefas e rótulos usam 500. Indicadores e tabelas de pontuação usam números tabulares. Fonte pequena, padrão, grande e extra grande correspondem a 90%, 100%, 112,5% e 125%.

Espaçamentos usam `--space-1` a `--space-7` para 4, 8, 12, 16, 24, 32 e 48 px. Densidade ajusta alturas e espaçamento em pixels, independentemente da fonte. As medidas são mínimas e crescem com o conteúdo.

| Medida | Compacta | Confortável | Espaçosa |
| --- | --- | --- | --- |
| Linha de tarefa | 48 px | 54 px | 64 px |
| Item da navegação | 40 px | 44 px | 52 px |
| Botão padrão | 36 px | 40 px | 48 px |
| Espaçamento interno de painel | 16 px | 20 px | 24 px |

Campos têm 44 px, botões pequenos usam 32 px e os grandes 48 px. A marcação de conclusão tem 20 px dentro do alvo interativo. Ícones padrão têm 20 px e auxiliares, 16 px. Controles em dispositivos de toque usam alvos de até 44 px nos pontos mais compactos. A barra lateral mede 252 px aberta e 68 px recolhida. O cabeçalho tem 60 px no desktop. Raios de 8 e 12 px diferenciam controles de painéis. As sombras se concentram em superfícies elevadas e diálogos.

## Componentes

| Componente | Implementação e uso |
| --- | --- |
| Botão | `.primary` para a ação principal, `.secondary` para alternativas, `.text-button` para ações de menor ênfase, `.danger-button` para confirmação destrutiva e `.icon-button` com nome acessível. |
| Input, select e checkbox | Controles nativos, vinculados a `label`. Use `fieldset` e `legend` para grupos de escolhas. |
| Painel | Superfície, borda e `--panel-padding` em seções que se beneficiam de agrupamento. |
| Modal | [Modal](<app/(workspace)/modal.tsx>) com título acessível, Escape e restauração de foco. `busy` bloqueia fechamento durante gravações. |
| Menu de ações | `ActionMenu` em [ui.tsx](<app/(workspace)/ui.tsx>). Usa popover nativo com Escape, dispensa ao clicar fora e botões no fluxo de Tab. |
| Ícone e dica | [Icon](<app/(workspace)/ui-icon.tsx>) usa traço único. Controles só com ícone recebem nome acessível e, quando necessário, dica nativa via `title`. |
| Tarefa e rótulos | A lista compartilhada do [Workspace](<app/(workspace)/workspace.tsx>) combina título, ação de conclusão, metadados, prioridades e menu. |
| Progresso | `ProgressBar` usa `progress` com nome acessível. Inclua os valores em texto e as tabelas quando houver gráfico agregado. |
| Preferências | [AppearanceControls](<app/(workspace)/appearance-controls.tsx>) oferece diálogo de configuração e atalho Dia → Noite → Automático. |
| Estado vazio e carregamento | `.empty` para ausência de dados e `Loading` para a espera com `role="status"`. |

## Novas telas

1. Comece com um `h1` e organize as ações na ordem em que o usuário precisa delas. Use `section` e `h2` para delimitar blocos com propósito próprio.
2. Reaproveite controles e tokens. Use texto para distinguir estados e combine uma visualização de dados com valores legíveis ou uma tabela equivalente.
3. Use listas com largura contida e reserve a coluna adicional para consultas de apoio. A home passa a uma coluna até 1.100 px e o menu vira uma expansão até 720 px. Mantenha o scroll horizontal dentro de tabelas com rótulo acessível.
4. Preserve a ordem de leitura e navegação. Teste Tab, Shift+Tab, Enter e Escape, o retorno de foco após modais, a reordenação em telas estreitas e os quatro tamanhos de fonte.
5. Use `--transition` para interações curtas. Respeite `prefers-reduced-motion` e aproveite controles nativos para não atrasar cliques nem gravações.
6. Valide paleta, teclado, redimensionamento de texto, contraste de controles e alvos de toque com a seção aplicável das [WCAG 2.2](https://www.w3.org/TR/WCAG22/).
