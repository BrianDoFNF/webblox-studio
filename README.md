# 🧊 WebBlox Studio

**Teste seus jogos Roblox direto no navegador.** 🚀

O WebBlox Studio importa um projeto Roblox (`.rbxlx`), analisa o que ele contém
e executa o jogo num motor 3D próprio, no computador 💻 ou no celular 📱. Não precisa
do Roblox Studio nem de nenhum programa extra.

O objetivo não é ser um visualizador de modelos 3D. É executar a lógica do jogo:
os scripts rodam, o personagem anda, as peças colidem e a interface aparece. 🎯

> ⚠️ Projeto independente, não afiliado à Roblox Corporation. "Roblox" é marca da
> Roblox Corporation.

## ⚙️ Como funciona

**Importar → Carregar → Play → Testar.**

1. 📂 O arquivo é lido em streaming num Web Worker, sem limite artificial de tamanho.
2. 🧩 Os objetos são mapeados para o modelo de instâncias do Roblox e analisados.
3. 📊 Um relatório mostra o que é suportado e o que não é, antes de você rodar.
4. ▶️ O jogo executa com servidor e cliente em máquinas virtuais Luau separadas.

## ✨ Destaques

- 🧠 **Interpretador Luau próprio.** Lexer, parser e interpretador de AST escritos do
  zero. Os scripts nunca viram JavaScript e não têm acesso ao DOM nem à rede.
- 🖧 **Servidor e cliente isolados.** Duas VMs, com RemoteEvents e RemoteFunctions
  simulados localmente.
- 🔌 **Camada de API Roblox.** Instance, Vector3, CFrame, Color3, UDim2, Enum, Players,
  RunService, UserInputService, TweenService, CollectionService, ReplicatedStorage,
  StarterGui, StarterPlayer, Lighting e mais.
- 🏃 **Física e personagem.** Colisão SAT, gravidade, raycast, eventos Touched e um
  controlador de personagem R6 com Humanoid.
- 🎨 **Renderer WebGL2.** Instancing, culling por frustum e distância, céu e névoa
  procedurais, qualidade Baixa, Média, Alta ou Automática.
- 🎮 **Controles para qualquer tela.** Teclado e mouse com teclas configuráveis; no
  celular, joystick virtual, botão de pulo e câmera por toque.
- 🖼️ **Interface do jogo.** ScreenGui, Frame, TextLabel, TextButton e outros, em DOM.
- 📦 **Sem dependências.** JavaScript puro, sem bibliotecas externas, em um único
  arquivo HTML.

## 📊 Relatório de compatibilidade

Antes de executar, o projeto passa por uma análise estática. Os números mostrados
(objetos reconhecidos, scripts compatíveis, assets carregados, física, animações)
são calculados a partir do projeto real, nunca estimados. Scripts incompatíveis,
objetos desconhecidos, assets ausentes e recursos não implementados aparecem com a
causa específica.

## 🔒 Segurança

Projetos importados são tratados como código não confiável:

- 🧱 scripts executam apenas no interpretador, com limites de passos, tempo,
  profundidade de chamadas e tamanho de strings e tabelas;
- 🚫 `loadstring`, `getfenv`, `setfenv` e HTTP são bloqueados;
- 🌐 o jogo não faz requisições externas;
- 🧵 o arquivo é validado e lido num Worker, fora da thread principal.

## 🚧 Limitações conhecidas

O projeto é honesto sobre o que ainda não faz. Compatibilidade total com o Roblox
**não** é afirmada, e uma API ausente gera erro explícito em vez de falhar em silêncio.

- 🖼️ Assets do Roblox (`rbxassetid://`: meshes, texturas, sons, animações) não são baixados.
- 🏔️ Terrain (SmoothGrid) não é decodificado.
- 🌑 Sem sombras, sem Constraints e sem física angular.
- 🕺 Animações: apenas o balanço de membros do personagem R6 padrão.
- 🔁 Servidor e cliente compartilham a mesma árvore de objetos, sem filtragem de replicação.
- 🧪 `.rbxl` binário tem leitor experimental, ainda não testado com arquivos reais.

## 🏗️ Arquitetura

Módulos independentes, para facilitar novas APIs e novos tipos de objeto:

| Módulo | Função |
|---|---|
| 📥 `importer` | Leitura em streaming e parser de `.rbxlx` / `.rbxl` |
| 🗺️ `mapper` | Mapeia o XML para instâncias Roblox |
| 🧠 `luau`, `luaulib` | Interpretador e biblioteca padrão Luau |
| 🔌 `rbxtypes`, `rbxinstance`, `rbxservices` | Camada de compatibilidade da API Roblox |
| ⚽ `physics` | Colisão, personagem, raycast |
| 🎨 `renderer` | Renderização WebGL2 |
| 🎮 `input` | Teclado, mouse e controles de toque |
| 🕹️ `game` | Runtime: loop, câmera, personagem, scripts |
| 🖼️ `gui` | Interface do jogo em DOM |
| 🩺 `diag` | Análise e relatório de compatibilidade |

## 📄 Licença

MIT. Veja [LICENSE](LICENSE).
