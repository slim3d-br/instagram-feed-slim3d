// Busca os ultimos posts do Instagram (@slim.3d) pela API oficial e gera os arquivos do feed.
// Configuracao no GitHub (Settings > Secrets and variables > Actions):
//   Secret IG_TOKEN        token de longa duracao do Instagram (obrigatorio)
//   Secret GH_ADMIN_TOKEN  token do GitHub com permissao de escrever secrets neste repositorio (opcional):
//                          permite salvar o token do Instagram renovado, caso a Meta devolva um valor novo
//   Variable IG_LIMIT      quantidade de posts (opcional, padrao 12)
//   IG_USER_ID             ID numerico da conta do Instagram (usado com token do login unificado / graph.facebook.com)
import { mkdir, writeFile } from 'node:fs/promises';

const API = 'https://graph.instagram.com';
const OUT = 'public';
const LIMIT = Number(process.env.IG_LIMIT || 12);
let token = (process.env.IG_TOKEN || '').trim();
const IG_USER_ID = (process.env.IG_USER_ID || '').trim();
const FB_API = 'https://graph.facebook.com/v23.0';

if (!token) {
  console.error('Secret IG_TOKEN nao configurado em Settings > Secrets and variables > Actions.');
  process.exit(1);
}

async function getJSON(url) {
  const r = await fetch(url);
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.error) {
    const msg = body.error ? body.error.message : r.status;
    throw new Error(`Instagram API: ${msg}`);
  }
  return body;
}

// 1) Renova o token (vale 60 dias; renovando a cada execucao ele nunca vence)
async function renovarToken() {
  try {
    const r = await getJSON(`${API}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
    const dias = Math.round((r.expires_in || 0) / 86400);
    console.log(`Token renovado. Valido por mais ${dias} dias.`);
    if (r.access_token && r.access_token !== token) {
      token = r.access_token;
      await salvarTokenNoGitHub(token);
    }
  } catch (e) {
    // Token com menos de 24h nao pode ser renovado; segue com o atual
    console.warn(`Aviso: nao foi possivel renovar o token agora (${e.message}).`);
  }
}

async function salvarTokenNoGitHub(novo) {
  const pat = process.env.GH_ADMIN_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!pat || !repo) {
    console.warn('ATENCAO: a Meta devolveu um token novo, mas GH_ADMIN_TOKEN nao esta configurado. Atualize o secret IG_TOKEN manualmente.');
    return;
  }
  const api = `https://api.github.com/repos/${repo}/actions/secrets`;
  const headers = { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github+json' };
  const chave = await (await fetch(`${api}/public-key`, { headers })).json();
  const sodium = (await import('libsodium-wrappers')).default;
  await sodium.ready;
  const cifrado = sodium.to_base64(
    sodium.crypto_box_seal(sodium.from_string(novo), sodium.from_base64(chave.key, sodium.base64_variants.ORIGINAL)),
    sodium.base64_variants.ORIGINAL
  );
  const r = await fetch(`${api}/IG_TOKEN`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ encrypted_value: cifrado, key_id: chave.key_id })
  });
  console.log(r.ok ? 'Token novo salvo no secret IG_TOKEN.' : `Falha ao salvar o token novo (${r.status}).`);
}

// 2) Baixa uma imagem para dentro do site (as URLs do Instagram expiram em poucos dias)
async function baixar(url, destino) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`imagem ${r.status}`);
  await writeFile(destino, Buffer.from(await r.arrayBuffer()));
}

function limparLegenda(texto) {
  return String(texto || '')
    .replace(/(^|\s)#[^\s#]+/g, ' ')   // tira hashtags
    .replace(/\s+/g, ' ')
    .trim();
}

// Busca perfil e posts. Funciona com os dois tipos de token:
//  - token do Instagram (login do Instagram): graph.instagram.com/me
//  - token do login unificado (tipo Facebook): graph.facebook.com/{IG_USER_ID}
async function buscarDados() {
  const camposPerfil = 'username,profile_picture_url,followers_count';
  const camposMidia = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count';
  const t = encodeURIComponent(token);
  try {
    const perfil = await getJSON(`${API}/me?fields=${camposPerfil}&access_token=${t}`);
    await renovarToken();
    const midia = await getJSON(`${API}/me/media?fields=${camposMidia}&limit=${LIMIT}&access_token=${encodeURIComponent(token)}`);
    console.log('Usando a API do Instagram (graph.instagram.com).');
    return { perfil, midia };
  } catch (e) {
    if (!IG_USER_ID) throw e;
    console.log(`graph.instagram.com recusou o token (${e.message}). Tentando graph.facebook.com.`);
  }
  const perfil = await getJSON(`${FB_API}/${IG_USER_ID}?fields=${camposPerfil}&access_token=${t}`);
  const midia = await getJSON(`${FB_API}/${IG_USER_ID}/media?fields=${camposMidia}&limit=${LIMIT}&access_token=${t}`);
  console.log('Usando a API do Instagram via graph.facebook.com (login unificado).');
  return { perfil, midia };
}

async function main() {
  const { perfil, midia } = await buscarDados();

  await mkdir(`${OUT}/img`, { recursive: true });
  const base = (process.env.PAGES_URL || '').replace(/\/$/, '');
  const versao = Date.now();

  let avatar = '';
  if (perfil.profile_picture_url) {
    try {
      await baixar(perfil.profile_picture_url, `${OUT}/img/perfil.jpg`);
      avatar = `${base}/img/perfil.jpg?v=${versao}`;
    } catch (e) { console.warn(`Foto de perfil: ${e.message}`); }
  }

  const posts = [];
  for (const p of midia.data || []) {
    const origem = p.media_type === 'VIDEO' ? p.thumbnail_url : p.media_url;
    if (!origem) continue;
    try {
      await baixar(origem, `${OUT}/img/${p.id}.jpg`);
    } catch (e) {
      console.warn(`Post ${p.id}: ${e.message}`);
      continue;
    }
    posts.push({
      id: p.id,
      permalink: p.permalink,
      mediaType: p.media_type,
      timestamp: p.timestamp,
      caption: limparLegenda(p.caption),
      likeCount: p.like_count ?? null,
      commentsCount: p.comments_count ?? null,
      image: `${base}/img/${p.id}.jpg?v=${versao}`
    });
  }

  if (!posts.length) throw new Error('Nenhum post retornado pela API.');

  const feed = {
    username: perfil.username,
    followersCount: perfil.followers_count ?? null,
    profilePicture: avatar,
    updatedAt: new Date().toISOString(),
    posts
  };

  // feed.json (para conferencia) e feed.js (usado pelo site: carrega como script, sem problema de CORS)
  await writeFile(`${OUT}/feed.json`, JSON.stringify(feed, null, 2));
  await writeFile(`${OUT}/feed.js`, `window.slimInstaFeed&&window.slimInstaFeed(${JSON.stringify(feed)});`);
  await writeFile(`${OUT}/index.html`, '<!doctype html><meta charset="utf-8"><title>Feed Instagram Slim 3D</title><p>Feed do Instagram da Slim 3D. Arquivos: feed.json e feed.js.</p>');

  console.log(`Feed gerado com ${posts.length} posts de @${perfil.username}.`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
