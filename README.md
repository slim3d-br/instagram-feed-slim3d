# Feed do Instagram da Slim 3D

Busca os últimos posts do Instagram **@slim.3d** pela API oficial (Instagram API com login do Instagram) e publica no GitHub Pages.
O footer da loja [slim3d.com.br](https://www.slim3d.com.br) carrega o arquivo `feed.js` e monta o carrossel.

- Feed publicado: https://slim3d-br.github.io/instagram-feed-slim3d/feed.json
- App na Meta: **Slim 3D Feed Site** (portfólio Slim 3d)

## Como funciona
- O workflow **Atualizar feed do Instagram** (`.github/workflows/feed.yml`) roda a cada 6 horas e pode ser disparado manualmente em *Actions > Run workflow*.
- A cada execução: renova o token do Instagram, busca os posts, baixa as imagens e publica `feed.json` e `feed.js` na branch `gh-pages`.
- Sem mensalidade e sem limite de visualizações.

## Configuração (Settings > Secrets and variables > Actions)
| Nome | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `IG_TOKEN` | Secret | Sim | Token de longa duração do Instagram, gerado no app da Meta (Instagram > API setup with Instagram login > Generate token). |
| `GH_ADMIN_TOKEN` | Secret | Não | Token do GitHub com permissão de escrever *secrets* neste repositório. Só é usado se a Meta devolver um token novo na renovação. |
| `IG_LIMIT` | Variable | Não | Quantidade de posts (padrão 12). |

GitHub Pages: *Settings > Pages > Source: Deploy from a branch > gh-pages / (root)*.

## Se o feed parar
1. Veja a última execução em *Actions*. Falhas também chegam por e-mail para quem configurou o workflow.
2. Se o erro for de token, gere um novo token no app da Meta e atualize o secret `IG_TOKEN`.
3. O GitHub pausa workflows agendados de repositórios sem atividade por 60 dias. Se isso acontecer, entre em *Actions* e reative o workflow.
